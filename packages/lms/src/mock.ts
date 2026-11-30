import {
  type CompletionStatus,
  type HeldResult,
  type InitResult,
  type Interaction,
  type LmsAdapter,
  NOTHING_HELD,
  type Score,
  type SuccessStatus,
} from './adapter';

export interface MockCall {
  method: string;
  args: unknown[];
  at: number;
}

/**
 * The adapter the editor's preview uses: it records every call and the suspend data size,
 * so authors can see what an LMS would receive without publishing.
 */
export class MockAdapter implements LmsAdapter {
  readonly name = 'Preview';
  readonly suspendDataLimit: number;
  readonly calls: MockCall[] = [];
  readonly errors: string[] = [];
  resume: string | null;
  private readonly held: HeldResult;
  private readonly learnerLanguage: string | null;
  private terminated = false;

  constructor(
    options: {
      resume?: string | null;
      learnerLanguage?: string | null;
      limit?: number;
      /** What the pretend LMS already holds for the attempt. */
      held?: HeldResult;
    } = {},
    private readonly listener?: (call: MockCall) => void,
  ) {
    this.held = options.held ?? NOTHING_HELD;
    this.resume = options.resume ?? null;
    this.learnerLanguage = options.learnerLanguage ?? null;
    this.suspendDataLimit = options.limit ?? 64000;
  }

  /** Characters of suspend data saved so far. */
  get suspendDataSize(): number {
    return this.resume?.length ?? 0;
  }

  private record(method: string, ...args: unknown[]): void {
    const call = { method, args, at: Date.now() };
    this.calls.push(call);
    this.listener?.(call);
  }

  initialize(): InitResult {
    this.record('initialize');
    return {
      connected: true,
      entry: this.resume ? 'resume' : 'ab-initio',
      learnerLanguage: this.learnerLanguage,
      held: this.held,
    };
  }

  getResume(): string | null {
    this.record('getResume');
    return this.resume;
  }

  setResume(data: string): void {
    this.resume = data;
    if (data.length > this.suspendDataLimit) {
      this.errors.push(
        `Suspend data is ${data.length} characters; the limit is ${this.suspendDataLimit}.`,
      );
    }
    // Recorded last, so a listener already sees the new data and any problem with it.
    this.record('setResume', data.length);
  }

  setScore(score: Score): void {
    this.record('setScore', score);
  }

  setCompletion(
    completion: CompletionStatus,
    success: SuccessStatus,
    outcome?: { final?: boolean; timedOut?: boolean },
  ): void {
    // The outcome is recorded only when it says something, so earlier recordings stay as they were.
    if (outcome?.final || outcome?.timedOut) {
      this.record('setCompletion', completion, success, outcome);
    } else this.record('setCompletion', completion, success);
  }

  recordInteraction(interaction: Interaction): void {
    this.record('recordInteraction', interaction);
  }

  commit(): void {
    this.record('commit');
  }

  terminate(): void {
    if (this.terminated) return;
    this.terminated = true;
    this.record('terminate');
  }
}
