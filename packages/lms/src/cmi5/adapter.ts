import { type CourseTracking, LANGUAGES } from '@haoua/course-format';
import {
  type CompletionStatus,
  type InitResult,
  type Interaction,
  type LmsAdapter,
  matchLanguage,
  NOTHING_HELD,
  type Score,
  type SuccessStatus,
} from '../adapter';
import { reports, type TrackingEvent } from '../tracking';
import { StatementQueue } from '../xapi/queue';
import { cmi5Statements, eventStatement, type StatementContext } from '../xapi/statements';
import { type Cmi5Session, RESUME_STATE_ID, type ResumeDocument, stateParams } from './launch';

/**
 * A cmi5 AU (ADR 0039): the same adapter interface as SCORM, reported as xAPI statements and
 * the State API. The rules of spec section 9.3, kept per registration in our resume document:
 * initialized first and terminated last; one completed; one passed, and no failed after it.
 * Only one of passed and failed may be sent in a session, so a fail is held until the session
 * ends and dropped if the learner passes first. Review and Browse send neither. Nothing here
 * throws: problems go to `errors`, never to the learner.
 */
export class Cmi5Adapter implements LmsAdapter {
  readonly name = 'cmi5';
  /** The State API has no SCORM-like limit; this keeps resume data a sensible size. */
  readonly suspendDataLimit = 1_000_000;
  readonly errors: string[] = [];
  private readonly queue: StatementQueue;
  private readonly base: StatementContext;
  private readonly document: ResumeDocument;
  private readonly startedAt = Date.now();
  private savedDocument = '';
  private initialized = false;
  private terminated = false;
  private score: number | null = null;
  /** A fail waiting for the end of the session; a pass in the meantime replaces it. */
  private heldFail: { score: number; at: number; timedOut: boolean } | null = null;
  private judgedThisSession = false;

  constructor(
    private readonly session: Cmi5Session,
    private readonly tracking: CourseTracking,
  ) {
    const { params, client, launchData } = session;
    this.base = {
      actor: params.actor,
      activityId: params.activityId,
      courseIri: tracking.courseIri,
      registration: params.registration,
      template: launchData.contextTemplate,
      masteryScore: launchData.masteryScore,
      ...(tracking.languageTags ? { languageTags: tracking.languageTags } : {}),
    };
    this.document = session.saved
      ? { ...session.saved }
      : { resume: null, completed: false, passed: false, score: null };
    this.queue = new StatementQueue({
      send: (batch, closing) => client.postStatements(batch, closing),
      onProblem: (message) => this.errors.push(message),
    });
  }

  /** Satisfaction-related statements are sent only in Normal mode (spec 10.2.2). */
  private get judging(): boolean {
    return this.session.launchData.launchMode === 'Normal';
  }

  /** The learner as the LMS named them at launch (stage 4E sends to an LRS as the same). */
  get actor() {
    return this.session.params.actor;
  }

  /** The return address from the LMS, if any: the player's "Exit course" goes there. */
  get returnUrl(): string | null {
    return this.session.launchData.returnURL;
  }

  initialize(): InitResult {
    if (!this.initialized) {
      this.initialized = true;
      this.queue.add(cmi5Statements.initialized(this.base), true);
    }
    const preferred = (this.session.languagePreference ?? '')
      .split(',')
      .map((tag) => tag.trim())
      .find((tag) => matchLanguage(tag, LANGUAGES));
    return {
      connected: true,
      entry: this.session.saved?.resume ? 'resume' : 'ab-initio',
      learnerLanguage: preferred ?? null,
      held: this.session.saved
        ? {
            completed: this.document.completed,
            passed: this.document.passed,
            score: this.document.score,
          }
        : NOTHING_HELD,
    };
  }

  getResume(): string | null {
    return this.document.resume;
  }

  setResume(data: string): void {
    this.document.resume = data;
  }

  setScore(score: Score): void {
    this.score = score.raw;
  }

  setCompletion(
    completion: CompletionStatus,
    success: SuccessStatus,
    outcome: { final?: boolean; timedOut?: boolean } = {},
  ): void {
    const final = outcome.final === true;
    // The time-ran-out mark is detail: Standard reporting leaves it out.
    const timedOut = outcome.timedOut === true && this.tracking.level === 'detailed';
    if (completion !== 'completed' || !this.judging || this.terminated) return;
    const elapsed = Date.now() - this.startedAt;
    this.complete(elapsed);
    const score = this.score ?? 0;
    this.document.score = Math.max(this.document.score ?? 0, score);
    if (success === 'passed' && !this.document.passed) {
      this.document.passed = true;
      this.heldFail = null;
      this.judgedThisSession = true;
      this.queue.add(cmi5Statements.judged(this.base, true, score, elapsed, timedOut), true);
    } else if (success === 'failed' && !this.document.passed && !this.judgedThisSession) {
      if (final) {
        // Phase 5: the last try failed. Nothing is left to hold the fail for.
        this.heldFail = null;
        this.judgedThisSession = true;
        this.queue.add(cmi5Statements.judged(this.base, false, score, elapsed, timedOut), true);
      } else this.heldFail = { score, at: elapsed, timedOut };
    }
    this.saveDocument();
  }

  private complete(elapsed: number): void {
    if (this.document.completed) return;
    this.document.completed = true;
    this.queue.add(cmi5Statements.completed(this.base, elapsed), true);
  }

  recordInteraction(_interaction: Interaction): void {
    // Sent from the tracking event, which carries the names in both languages.
  }

  track(event: TrackingEvent): void {
    if (this.terminated) return;
    if (event.kind === 'reachedEnd') {
      // A course with no reported result completes at its last slide (ADR 0039).
      if (this.tracking.cmi5?.moveOn === 'Completed' && this.judging) {
        this.complete(Date.now() - this.startedAt);
        this.saveDocument();
      }
      return;
    }
    if (!reports(this.tracking.level, event)) return;
    const statement = eventStatement(this.base, event);
    if (statement) this.queue.add(statement);
  }

  commit(): void {
    this.saveDocument();
    void this.queue.flush();
  }

  /** The end of the session, once it has begun. */
  private ending: Promise<void> | null = null;

  /**
   * Ends the session: what is left, the resume document, then terminated, last. The token is for
   * the session only (spec 8.1.2.0-2), so nothing uses it after terminated: when the learner
   * leaves with Exit course, the page waits for the document to be saved, and for statements on
   * their way, before terminated goes. When the page is going away (`leaving`: the window or tab
   * closes) it can't wait: the document, a held fail and terminated all start at once, in
   * keepalive requests, the fail in the same request as terminated and before it.
   */
  terminate(leaving = false): Promise<void> {
    if (this.ending) return this.ending;
    this.terminated = true;
    if (this.heldFail && !this.document.passed && this.judging) {
      this.queue.add(
        cmi5Statements.judged(
          this.base,
          false,
          this.heldFail.score,
          this.heldFail.at,
          this.heldFail.timedOut,
        ),
      );
      this.heldFail = null;
    }
    const finish = () => {
      this.queue.add(cmi5Statements.terminated(this.base, Date.now() - this.startedAt));
      return this.queue.flush(true);
    };
    const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    if (leaving || hidden) {
      void this.saveDocument(true);
      this.ending = finish();
    } else {
      this.ending = (this.saving ?? Promise.resolve())
        .then(() => this.saveDocument(true))
        .then(() => this.queue.idle())
        .then(finish);
    }
    return this.ending;
  }

  /** A save on its way to the LRS, and whether the document changed since it left. */
  private saving: Promise<void> | null = null;
  private saveAgain = false;

  /**
   * Writes our document to the State API when it changed. Browse leaves it as it was. One save
   * at a time, always the latest document: two saves in flight could land out of order and an
   * older document overwrite a newer one (ADL's test suite caught a second completed that way).
   * On close the latest goes at once, in a request that outlives the page.
   */
  private saveDocument(closing = false): Promise<void> {
    if (this.session.launchData.launchMode === 'Browse') return Promise.resolve();
    // After the session, only the closing save, which terminate() makes before terminated.
    if (this.terminated && !closing) return Promise.resolve();
    const text = JSON.stringify(this.document);
    if (text === this.savedDocument && !closing) return Promise.resolve();
    if (this.saving && !closing) {
      this.saveAgain = true;
      return this.saving;
    }
    this.savedDocument = text;
    const document = JSON.parse(text) as ResumeDocument;
    const sent = this.session.client
      .putDocument(
        'activities/state',
        stateParams(this.session.params, RESUME_STATE_ID),
        document,
        closing,
      )
      .then((saved) => {
        if (!saved) this.errors.push('The LRS did not save the resume data.');
      });
    if (closing) return sent;
    this.saving = sent.then(() => {
      this.saving = null;
      if (this.saveAgain && !this.terminated) {
        this.saveAgain = false;
        return this.saveDocument();
      }
      this.saveAgain = false;
    });
    return this.saving;
  }
}
