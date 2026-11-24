import { KEEPALIVE_EARLY_BYTES, type SendOutcome, type Statement } from './client';

/**
 * Statements waiting to be sent (ADR 0039): sent in order, in small batches every few seconds,
 * kept and retried with growing waits when sending fails, and sent all at once with `keepalive`
 * when the page goes away. Each statement has its own ID, so a retry is never recorded twice.
 */
export interface QueueOptions {
  /** Sends a batch; `closing` asks for a request that outlives the page. */
  send(batch: Statement[], closing: boolean): Promise<SendOutcome>;
  /** How often waiting statements go out, in milliseconds. */
  interval?: number;
  /** At most this many statements per request. */
  batchSize?: number;
  /** The longest wait between retries, in milliseconds. */
  maxBackoff?: number;
  /** A problem worth telling the preview panel and the log (never the learner). */
  onProblem?(message: string): void;
  /** Called whenever the waiting statements change, so a store can keep them (stage 4E). */
  onChange?(waiting: readonly Statement[]): void;
}

/**
 * A page may have about 64 KB of keepalive requests on their way; a batch sent on close stays
 * under this, leaving room for a small one sent just before (see XapiClient).
 */
const KEEPALIVE_BYTES = 30_000;

export class StatementQueue {
  private waiting: Statement[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private sending: Promise<void> | null = null;
  /** The IDs in the batch on its way now. */
  private inFlight = new Set<string>();
  private failures = 0;
  private closed = false;
  private readonly interval: number;
  private readonly batchSize: number;
  private readonly maxBackoff: number;

  constructor(private readonly options: QueueOptions) {
    this.interval = options.interval ?? 3000;
    this.batchSize = options.batchSize ?? 25;
    this.maxBackoff = options.maxBackoff ?? 60_000;
  }

  get size(): number {
    return this.waiting.length;
  }

  /** Statements kept from an earlier visit go first (stage 4E). */
  restore(statements: readonly Statement[]): void {
    const known = new Set(this.waiting.map((statement) => statement.id));
    this.waiting = [...statements.filter((s) => !known.has(s.id)), ...this.waiting];
    this.changed();
    this.schedule(0);
  }

  /** Adds a statement; `now` sends it straight away (completed, passed, failed). */
  add(statement: Statement, now = false): void {
    if (this.closed) return;
    this.waiting.push(statement);
    this.changed();
    this.schedule(now ? 0 : this.interval);
  }

  /** Resolves when no batch is on its way, so what is sent next lands after it. */
  idle(): Promise<void> {
    return this.sending ?? Promise.resolve();
  }

  /**
   * Sends what is waiting. With `closing`, everything not already on its way goes at once, in
   * keepalive requests, once: the page may be gone before anything could be awaited.
   */
  flush(closing = false): Promise<void> {
    if (closing) {
      this.closed = true;
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
      return this.sendAll();
    }
    this.schedule(0);
    return this.sending ?? Promise.resolve();
  }

  private changed(): void {
    this.options.onChange?.(this.waiting);
  }

  private schedule(delay: number): void {
    if (this.closed || this.waiting.length === 0) return;
    if (this.timer) {
      if (delay > 0) return;
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.sendNext();
    }, delay);
  }

  private async sendNext(): Promise<void> {
    if (this.sending) {
      await this.sending;
      if (this.waiting.length) this.schedule(this.interval);
      return;
    }
    const batch = this.nextBatch();
    if (!batch.length) return;
    this.inFlight = new Set(batch.map((statement) => statement.id));
    this.sending = (async () => {
      const result = await this.options.send(batch, false);
      this.settle(batch, result);
    })();
    await this.sending;
    this.sending = null;
    this.inFlight = new Set();
    if (this.waiting.length && !this.closed) {
      const backoff = this.failures
        ? Math.min(this.maxBackoff, this.interval * 2 ** (this.failures - 1))
        : 0;
      this.schedule(backoff);
    }
  }

  /** The next statements to send: small enough to outlive the page if it closes meanwhile. */
  private nextBatch(): Statement[] {
    const batch: Statement[] = [];
    let bytes = 2;
    for (const statement of this.waiting) {
      const size = JSON.stringify(statement).length + 1;
      if (batch.length && (batch.length >= this.batchSize || bytes + size > KEEPALIVE_EARLY_BYTES))
        break;
      batch.push(statement);
      bytes += size;
    }
    return batch;
  }

  private settle(batch: Statement[], result: SendOutcome): void {
    if (result === 'retry') {
      this.failures += 1;
      if (this.failures === 1) this.options.onProblem?.('The LRS could not be reached; retrying.');
      return;
    }
    if (result === 'drop') {
      this.options.onProblem?.(`The LRS refused ${batch.length} statements; they were not kept.`);
    }
    this.failures = 0;
    const sent = new Set(batch.map((statement) => statement.id));
    this.waiting = this.waiting.filter((statement) => !sent.has(statement.id));
    this.changed();
  }

  /**
   * Everything not already on its way, in order, in keepalive-sized requests, started before
   * anything is awaited: the page is going away. A batch already on its way was small enough to
   * outlive the page (XapiClient), so it isn't sent twice.
   */
  private async sendAll(): Promise<void> {
    const batches: Statement[][] = [];
    let current: Statement[] = [];
    let bytes = 2;
    for (const statement of this.waiting.filter((s) => !this.inFlight.has(s.id))) {
      const size = JSON.stringify(statement).length + 1;
      if (current.length && (bytes + size > KEEPALIVE_BYTES || current.length >= this.batchSize)) {
        batches.push(current);
        current = [];
        bytes = 2;
      }
      current.push(statement);
      bytes += size;
    }
    if (current.length) batches.push(current);
    // All at once, in order: the page can't wait for one answer before sending the next.
    const results = await Promise.all(batches.map((batch) => this.options.send(batch, true)));
    batches.forEach((batch, index) => {
      this.settle(batch, results[index] ?? 'retry');
    });
  }
}
