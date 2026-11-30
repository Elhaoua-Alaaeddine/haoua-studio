import {
  type CompletionStatus,
  type InitResult,
  type Interaction,
  type LmsAdapter,
  NOTHING_HELD,
  type Score,
  type SuccessStatus,
} from './adapter';
import { isoDuration, isoTimestamp } from './time';

/** The SCORM 2004 runtime API an LMS puts on a parent window as API_1484_11. */
export interface Scorm2004Api {
  Initialize(parameter: ''): string;
  Terminate(parameter: ''): string;
  GetValue(element: string): string;
  SetValue(element: string, value: string): string;
  Commit(parameter: ''): string;
  GetLastError(): string;
  GetErrorString(code: string): string;
}

type ApiWindow = Window & { API_1484_11?: Scorm2004Api };

/** The standard search: up the frame parents, then the opener's, at most 10 levels each. */
export function findScorm2004Api(start: Window): Scorm2004Api | null {
  const search = (from: Window | null): Scorm2004Api | null => {
    let current: Window | null = from;
    for (let depth = 0; current && depth < 10; depth++) {
      try {
        const api = (current as ApiWindow).API_1484_11;
        if (api) return api;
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

/** Longest description SCORM 2004 accepts (localized_string_type, SPM 250). */
const DESCRIPTION_LIMIT = 250;

/**
 * SCORM 2004 4th edition with Passed/Failed reporting (decision 1). Interaction
 * descriptions carry a {lang=…} tag, so LMS reports show Arabic answers as Arabic.
 */
export class Scorm2004Adapter implements LmsAdapter {
  readonly name = 'SCORM 2004';
  readonly suspendDataLimit = 64000;
  readonly errors: string[] = [];
  private connected = false;
  private terminated = false;
  private readonly startedAt: number;

  constructor(
    private readonly api: Scorm2004Api | null,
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
      this.errors.push('No SCORM 2004 LMS was found, so progress will not be saved.');
      return offline;
    }
    this.connected = this.call(() => this.api?.Initialize(''), 'Initialize') === 'true';
    if (!this.connected) return offline;
    const entry = this.get('cmi.entry');
    // What this attempt already holds, for example when an LMS reopens a passed attempt.
    const raw = Number.parseFloat(this.get('cmi.score.raw'));
    const held = {
      completed: this.get('cmi.completion_status') === 'completed',
      passed: this.get('cmi.success_status') === 'passed',
      score: Number.isFinite(raw) ? raw : null,
    };
    // Always suspend, even after a pass, so the LMS hands the attempt back on relaunch (ADR 0006).
    this.set('cmi.exit', 'suspend');
    return {
      connected: true,
      entry: entry === 'resume' ? 'resume' : entry === 'ab-initio' ? 'ab-initio' : 'unknown',
      learnerLanguage: this.get('cmi.learner_preference.language') || null,
      held,
    };
  }

  learnerId(): string | null {
    return this.connected ? this.get('cmi.learner_id') || null : null;
  }

  getResume(): string | null {
    return this.get('cmi.suspend_data') || null;
  }

  setResume(data: string): void {
    this.set('cmi.suspend_data', data);
  }

  setScore(score: Score): void {
    this.set('cmi.score.min', String(score.min));
    this.set('cmi.score.max', String(score.max));
    this.set('cmi.score.raw', String(round(score.raw)));
    this.set('cmi.score.scaled', String(round(score.scaled, 4)));
  }

  setCompletion(completion: CompletionStatus, success: SuccessStatus): void {
    this.set('cmi.completion_status', completion);
    this.set('cmi.success_status', success);
  }

  recordInteraction(interaction: Interaction): void {
    const n = Number.parseInt(this.get('cmi.interactions._count') || '0', 10) || 0;
    const at = `cmi.interactions.${n}`;
    this.set(`${at}.id`, interaction.id);
    this.set(`${at}.type`, interaction.type);
    this.set(`${at}.timestamp`, isoTimestamp(interaction.timestamp));
    this.set(`${at}.weighting`, String(interaction.weighting));
    // Several choices go in one response, separated by [,] (SCORM 2004's bracketed comma).
    interaction.correctResponses.forEach((pattern, n) => {
      this.set(`${at}.correct_responses.${n}.pattern`, scorm2004Pattern(interaction, pattern));
    });
    // No response at all (a graded slide where nothing held) is left unset, not set empty.
    if (interaction.learnerResponse.length) {
      this.set(`${at}.learner_response`, scorm2004Response(interaction));
    }
    this.set(`${at}.result`, interaction.result);
    this.set(`${at}.latency`, isoDuration(interaction.latencyMs));
    const tag = `{lang=${interaction.language}}`;
    this.set(
      `${at}.description`,
      tag + interaction.description.slice(0, DESCRIPTION_LIMIT - tag.length),
    );
  }

  commit(): void {
    if (!this.connected || this.terminated) return;
    this.set('cmi.session_time', isoDuration(this.now() - this.startedAt));
    this.call(() => this.api?.Commit(''), 'Commit');
  }

  terminate(): void {
    if (!this.connected || this.terminated) return;
    this.set('cmi.exit', 'suspend');
    this.set('cmi.session_time', isoDuration(this.now() - this.startedAt));
    this.call(() => this.api?.Commit(''), 'Commit');
    this.call(() => this.api?.Terminate(''), 'Terminate');
    this.terminated = true;
  }

  private get(element: string): string {
    if (!this.connected) return '';
    return this.call(() => this.api?.GetValue(element), `GetValue ${element}`) ?? '';
  }

  private set(element: string, value: string): void {
    if (!this.connected || this.terminated) return;
    this.call(() => this.api?.SetValue(element, value), `SetValue ${element}`);
  }

  /** Runs an API call; records the LMS's error code and text when it reports one. */
  private call(run: () => string | undefined, what: string): string | undefined {
    try {
      const result = run();
      const code = this.api?.GetLastError() ?? '0';
      if (code !== '0' && code !== '') {
        this.errors.push(`${what}: LMS error ${code} (${this.api?.GetErrorString(code) ?? ''})`);
      }
      return result;
    } catch (error) {
      this.errors.push(`${what}: ${error instanceof Error ? error.message : String(error)}`);
      return undefined;
    }
  }
}

function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** SCORM 2004 keeps 250 characters of a typed answer and of a pattern (Phase 5 cuts them). */
const TEXT_LIMIT = 250;

/** A tagged string cut so the whole, tag included, fits. */
function tagged(tag: string, text: string): string {
  return tag + text.slice(0, Math.max(0, TEXT_LIMIT - tag.length));
}

/** The learner's response in SCORM 2004's format for the interaction's type. */
export function scorm2004Response(interaction: Interaction): string {
  const given = interaction.learnerResponse;
  switch (interaction.type) {
    case 'matching':
      return given.map((pair) => pair.replace('.', '[.]')).join('[,]');
    case 'fill-in':
      return tagged(`{lang=${interaction.language}}`, given[0] ?? '');
    case 'numeric':
      return given[0] ?? '';
    default:
      return given.join('[,]');
  }
}

/** A right answer as a SCORM 2004 pattern for the interaction's type. */
export function scorm2004Pattern(interaction: Interaction, pattern: readonly string[]): string {
  switch (interaction.type) {
    case 'matching':
      return pattern.map((pair) => pair.replace('.', '[.]')).join('[,]');
    case 'fill-in':
      return tagged(
        `{case_matters=false}{lang=${interaction.patternLanguage ?? interaction.language}}`,
        pattern[0] ?? '',
      );
    case 'numeric':
      return `${pattern[0] ?? ''}[:]${pattern[1] ?? pattern[0] ?? ''}`;
    default:
      return pattern.join('[,]');
  }
}
