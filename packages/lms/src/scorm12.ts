import {
  type CompletionStatus,
  type InitResult,
  type Interaction,
  type LmsAdapter,
  NOTHING_HELD,
  type Score,
  type SuccessStatus,
} from './adapter';
import { scorm12Duration } from './time';

/** The SCORM 1.2 runtime API an LMS puts on a parent window as API. */
export interface Scorm12Api {
  LMSInitialize(parameter: ''): string;
  LMSFinish(parameter: ''): string;
  LMSGetValue(element: string): string;
  LMSSetValue(element: string, value: string): string;
  LMSCommit(parameter: ''): string;
  LMSGetLastError(): string;
  LMSGetErrorString(code: string): string;
}

type ApiWindow = Window & { API?: Scorm12Api };

/** The standard search: up the frame parents, then the opener's, at most 10 levels each. */
export function findScorm12Api(start: Window): Scorm12Api | null {
  const search = (from: Window | null): Scorm12Api | null => {
    let current: Window | null = from;
    for (let depth = 0; current && depth < 10; depth++) {
      try {
        const api = (current as ApiWindow).API;
        if (api && typeof api.LMSInitialize === 'function') return api;
      } catch {
        return null; // A cross-origin frame: stop here.
      }
      if (current.parent === current) break;
      current = current.parent;
    }
    return null;
  };
  return search(start) ?? search(start.opener as Window | null);
}

/** SCORM 1.2 guarantees 4096 characters of cmi.suspend_data. */
const SUSPEND_LIMIT = 4096;

/** SCORM 1.2 keeps 255 characters of a typed answer (CMIString255); Phase 5 cuts it there. */
const TEXT_LIMIT = 255;

/** A choice's single-character identifier, as SCORM 1.2 choice responses require: a, b, c, … */
function choiceLetter(index: number): string {
  return 'abcdefghijklmnopqrstuvwxyz'[index] ?? String(index);
}

/** HH:MM:SS of the time of day, as cmi.interactions.n.time wants (CMITime). */
function timeOfDay(at: Date): string {
  return [at.getHours(), at.getMinutes(), at.getSeconds()]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
}

/**
 * SCORM 1.2 (stage H). Status is one field, `cmi.core.lesson_status`: passed or failed once
 * the results are in, incomplete before. Interactions follow the 1.2 formats: choice answers
 * as letters by authored order, true/false as t and f, results correct or wrong. SCORM 1.2 has
 * no interaction description, so the question text and its language are not reported.
 */
export class Scorm12Adapter implements LmsAdapter {
  readonly name = 'SCORM 1.2';
  readonly suspendDataLimit = SUSPEND_LIMIT;
  readonly errors: string[] = [];
  private connected = false;
  private terminated = false;
  private readonly startedAt: number;

  constructor(
    private readonly api: Scorm12Api | null,
    private readonly now: () => number = Date.now,
  ) {
    this.startedAt = now();
  }

  initialize(): InitResult {
    const offline: InitResult = {
      connected: false,
      entry: 'unknown',
      learnerLanguage: null,
      held: NOTHING_HELD,
    };
    if (!this.api) {
      this.errors.push('No SCORM 1.2 LMS was found, so progress will not be saved.');
      return offline;
    }
    this.connected = this.call(() => this.api?.LMSInitialize(''), 'LMSInitialize') === 'true';
    if (!this.connected) return offline;
    const entry = this.get('cmi.core.entry');
    const status = this.get('cmi.core.lesson_status');
    const raw = Number.parseFloat(this.get('cmi.core.score.raw'));
    const held = {
      completed: status === 'completed' || status === 'passed' || status === 'failed',
      passed: status === 'passed',
      score: Number.isFinite(raw) ? raw : null,
    };
    // Always suspend, even after a pass, so the LMS hands the attempt back on relaunch (ADR 0006).
    this.set('cmi.core.exit', 'suspend');
    return {
      connected: true,
      entry: entry === 'resume' ? 'resume' : entry === 'ab-initio' ? 'ab-initio' : 'unknown',
      learnerLanguage: this.get('cmi.student_preference.language') || null,
      held,
    };
  }

  learnerId(): string | null {
    return this.connected ? this.get('cmi.core.student_id') || null : null;
  }

  getResume(): string | null {
    return this.get('cmi.suspend_data') || null;
  }

  setResume(data: string): void {
    if (data.length > SUSPEND_LIMIT) {
      this.errors.push(
        `Resume data is ${data.length} characters; SCORM 1.2 keeps ${SUSPEND_LIMIT}.`,
      );
    }
    this.set('cmi.suspend_data', data);
  }

  setScore(score: Score): void {
    this.set('cmi.core.score.min', String(score.min));
    this.set('cmi.core.score.max', String(score.max));
    this.set('cmi.core.score.raw', String(Math.round(score.raw * 100) / 100));
  }

  setCompletion(completion: CompletionStatus, success: SuccessStatus): void {
    const status =
      success === 'passed' || success === 'failed'
        ? success
        : completion === 'completed'
          ? 'completed'
          : 'incomplete';
    this.set('cmi.core.lesson_status', status);
  }

  recordInteraction(interaction: Interaction): void {
    const n = Number.parseInt(this.get('cmi.interactions._count') || '0', 10) || 0;
    const at = `cmi.interactions.${n}`;
    // Phase 5: matching pairs as single characters, `a.1,b.2`.
    const pairs = (list: ReadonlyArray<[number, number]> | undefined) =>
      (list ?? [])
        .map(([item, target]) => `${choiceLetter(item)}.${(target + 1).toString(36)}`)
        .join(',');
    // Letters separated by commas; true/false as t or f; typed answers cut to 255 characters.
    const response = (
      reportingIds: readonly string[],
      indexes: readonly number[],
      learner: boolean,
    ): string | null => {
      switch (interaction.type) {
        case 'true-false':
          return reportingIds[0] === 'true' ? 't' : 'f';
        case 'matching':
          return pairs(learner ? interaction.responsePairs : interaction.correctPairs);
        case 'fill-in':
          return (reportingIds[0] ?? '').slice(0, TEXT_LIMIT);
        case 'numeric':
          // SCORM 1.2 has one number as a pattern: a range has none.
          if (learner) return reportingIds[0] ?? '';
          return reportingIds[0] === reportingIds[1] ? (reportingIds[0] ?? '') : null;
        default:
          return indexes.map(choiceLetter).join(',');
      }
    };
    this.set(`${at}.id`, interaction.id);
    this.set(`${at}.type`, interaction.type);
    this.set(`${at}.time`, timeOfDay(interaction.timestamp));
    this.set(`${at}.weighting`, String(interaction.weighting));
    interaction.correctResponses.forEach((pattern, n) => {
      const value = response(pattern, interaction.correctIndexes[n] ?? [], false);
      if (value !== null) this.set(`${at}.correct_responses.${n}.pattern`, value);
    });
    if (interaction.learnerResponse.length) {
      this.set(
        `${at}.student_response`,
        response(interaction.learnerResponse, interaction.responseIndexes, true) ?? '',
      );
    }
    this.set(`${at}.result`, interaction.result === 'correct' ? 'correct' : 'wrong');
    this.set(`${at}.latency`, scorm12Duration(interaction.latencyMs));
  }

  commit(): void {
    if (!this.connected || this.terminated) return;
    this.set('cmi.core.session_time', scorm12Duration(this.now() - this.startedAt));
    this.call(() => this.api?.LMSCommit(''), 'LMSCommit');
  }

  terminate(): void {
    if (!this.connected || this.terminated) return;
    this.set('cmi.core.exit', 'suspend');
    this.set('cmi.core.session_time', scorm12Duration(this.now() - this.startedAt));
    this.call(() => this.api?.LMSCommit(''), 'LMSCommit');
    this.call(() => this.api?.LMSFinish(''), 'LMSFinish');
    this.terminated = true;
  }

  private get(element: string): string {
    if (!this.connected) return '';
    return this.call(() => this.api?.LMSGetValue(element), `LMSGetValue ${element}`) ?? '';
  }

  private set(element: string, value: string): void {
    if (!this.connected || this.terminated) return;
    this.call(() => this.api?.LMSSetValue(element, value), `LMSSetValue ${element}`);
  }

  /** Runs an API call; records the LMS's error code and text when it reports one. */
  private call(run: () => string | undefined, what: string): string | undefined {
    try {
      const result = run();
      const code = this.api?.LMSGetLastError() ?? '0';
      if (code !== '0' && code !== '') {
        this.errors.push(`${what}: LMS error ${code} (${this.api?.LMSGetErrorString(code) ?? ''})`);
      }
      return result;
    } catch (error) {
      this.errors.push(`${what}: ${error instanceof Error ? error.message : String(error)}`);
      return undefined;
    }
  }
}
