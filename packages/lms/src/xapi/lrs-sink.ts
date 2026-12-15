import type { CourseTracking } from '@haoua/course-format';
import type { TrackingEvent, TrackingSink } from '../tracking';
import { type Agent, type Statement, XapiClient } from './client';
import { pseudonym } from './pseudonym';
import { StatementQueue } from './queue';
import { copyStatements, eventStatement, type StatementContext } from './statements';

/**
 * "Also send detailed tracking to an LRS" (stage 4E, ADR 0039): next to SCORM (or cmi5), every
 * event the tracking layer reports goes to the client's LRS as a statement, with the client's
 * write-only key, and copies of what the LMS was told about the result, marked as copies. The
 * learner is an account on the LMS's address, named by the learner ID the LMS gives (in Moodle,
 * the username, which can be an email address), or by a pseudonym made from it when the client
 * profile says so. Haoua adds no name or email, and passes on only the account. It never
 * affects the course or SCORM: it is a separate path, and nothing here throws.
 *
 * Statements still unsent when the course closes are kept in the browser per learner and course
 * and sent on the next visit: at most 500, none older than 30 days, deleted once sent, and
 * skipped quietly where the browser doesn't allow storage.
 */
export const KEPT_STATEMENTS = 500;
export const KEPT_DAYS = 30;

/** Browser storage as the sink uses it; tests pass their own. */
export interface KeptStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** localStorage, or nothing when the browser doesn't allow it. */
function browserStore(): KeptStore | null {
  try {
    const store = globalThis.localStorage;
    const probe = 'haoua.lrs.probe';
    store.setItem(probe, '1');
    store.removeItem(probe);
    return store;
  } catch {
    return null;
  }
}

export interface LrsSinkOptions {
  /** Who the learner is, once the LMS session has started. */
  actor(): Agent | null;
  fetcher?: typeof fetch;
  store?: KeptStore | null;
  now?: () => Date;
  onProblem?(message: string): void;
}

export class LrsSink implements TrackingSink {
  private queue: StatementQueue | null = null;
  private base: StatementContext | null = null;
  private storeKey = '';
  private readonly store: KeptStore | null;
  private readonly now: () => Date;
  private started = false;

  constructor(
    private readonly tracking: CourseTracking & { lrs: NonNullable<CourseTracking['lrs']> },
    private readonly options: LrsSinkOptions,
  ) {
    this.store = options.store === undefined ? browserStore() : options.store;
    this.now = options.now ?? (() => new Date());
  }

  /** Starts as the course begins (or on the first event): the LMS session has given the learner. */
  private start(): boolean {
    if (this.started) return this.queue !== null;
    this.started = true;
    const given = this.options.actor();
    if (!given) return false;
    const { lrs, courseIri } = this.tracking;
    // Only the account, even if an LMS gave more (a cmi5 actor with a name).
    const actor: Agent = lrs.pseudonymSecret
      ? {
          objectType: 'Agent',
          account: {
            homePage: lrs.homePage,
            name: pseudonym(lrs.pseudonymSecret, given.account.name),
          },
        }
      : {
          objectType: 'Agent',
          account: { homePage: given.account.homePage, name: given.account.name },
        };
    this.base = {
      actor,
      activityId: courseIri,
      courseIri,
      ...(this.tracking.languageTags ? { languageTags: this.tracking.languageTags } : {}),
    };
    this.storeKey = `haoua.lrs.${courseIri}|${actor.account.homePage}|${actor.account.name}`;
    const client = new XapiClient(lrs.endpoint, lrs.authorization, this.options.fetcher);
    this.queue = new StatementQueue({
      send: (batch, closing) => client.postStatements(batch, closing),
      onProblem: (message) => this.options.onProblem?.(message),
      onChange: (waiting) => this.keep(waiting),
    });
    const kept = this.kept();
    if (kept.length) this.queue.restore(kept);
    return true;
  }

  track(event: TrackingEvent): void {
    try {
      if (!this.start() || !this.base || !this.queue) return;
      if (event.kind === 'result') {
        // Copies of the result go at once, as cmi5 sends its own.
        for (const copy of copyStatements(this.base, event)) this.queue.add(copy, true);
        return;
      }
      const statement = eventStatement(this.base, event);
      // Typed answers go to the LMS only (decision 64, Phase 5): the LRS hears right or wrong.
      if (
        statement &&
        event.kind === 'answered' &&
        (event.interaction.type === 'fill-in' || event.interaction.type === 'numeric')
      ) {
        delete (statement.result as { response?: string } | undefined)?.response;
      }
      if (statement) this.queue.add(statement);
    } catch (error) {
      this.options.onProblem?.(`LRS: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** Sends what is waiting; the first call, as the course begins, sends what earlier visits kept. */
  flush(closing: boolean): void {
    try {
      if (!this.start()) return;
      void this.queue?.flush(closing).catch(() => undefined);
    } catch (error) {
      this.options.onProblem?.(`LRS: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** Statements kept from earlier visits, without any too old to send. */
  private kept(): Statement[] {
    if (!this.store) return [];
    try {
      const text = this.store.getItem(this.storeKey);
      const list = text ? (JSON.parse(text) as Statement[]) : [];
      const oldest = this.now().getTime() - KEPT_DAYS * 24 * 3600 * 1000;
      return list.filter((statement) => Date.parse(String(statement.timestamp)) >= oldest);
    } catch {
      return [];
    }
  }

  /** Keeps what is waiting, the newest 500; nothing kept once all is sent. */
  private keep(waiting: readonly Statement[]): void {
    if (!this.store) return;
    try {
      if (waiting.length === 0) this.store.removeItem(this.storeKey);
      else this.store.setItem(this.storeKey, JSON.stringify(waiting.slice(-KEPT_STATEMENTS)));
    } catch {
      // Full or refused: the statements stay in memory for this visit only.
    }
  }
}

/** "Basic …" for a key and its secret, as the LRS's write-only credentials. */
export function basicAuthorization(key: string, secret: string): string {
  return `Basic ${btoa(`${key}:${secret}`)}`;
}
