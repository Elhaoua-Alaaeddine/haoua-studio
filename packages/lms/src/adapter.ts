import type { Language } from '@haoua/course-format';
import type { TrackingEvent } from './tracking';

export type CompletionStatus = 'completed' | 'incomplete';
export type SuccessStatus = 'passed' | 'failed' | 'unknown';

export interface InitResult {
  /** False when no LMS was found or it refused to start; the course still plays. */
  connected: boolean;
  /** `resume` when the learner is coming back to an attempt. */
  entry: 'ab-initio' | 'resume' | 'unknown';
  /** The learner's language preference as the LMS reports it (e.g. "ar", "en-US"), if any. */
  learnerLanguage: string | null;
  /** What the LMS already holds for this attempt, which the course must never lower. */
  held: HeldResult;
}

/** Results an LMS already holds when the course starts (ADR 0006: never lowered). */
export interface HeldResult {
  completed: boolean;
  passed: boolean;
  /** 0 to 100, or null when none was reported. */
  score: number | null;
}

export const NOTHING_HELD: HeldResult = { completed: false, passed: false, score: null };

export interface Score {
  /** 0 to 100. */
  raw: number;
  min: number;
  max: number;
  /** 0 to 1. */
  scaled: number;
}

export interface Interaction {
  /** ASCII question reporting ID, e.g. Q01. */
  id: string;
  /** Phase 5 adds matching (drag and drop too), sequencing, fill-in and numeric. */
  type: 'choice' | 'true-false' | 'matching' | 'sequencing' | 'fill-in' | 'numeric';
  /**
   * ASCII choice reporting IDs, e.g. Q01_C, or true/false. Display text is never sent. One,
   * or several for multiple response (stage V); a graded slide's are its conditions that held.
   * Phase 5: matching gives `item.target` pairs of reporting IDs; sequencing the items in the
   * learner's order; fill-in what was typed (to the LMS only, decision 64); numeric the number.
   */
  learnerResponse: string[];
  /**
   * The right answers, each a set of reporting IDs: usually one; a graded slide whose
   * conditions are "any of these" has one per condition. Empty when there is none.
   */
  correctResponses: string[][];
  /** Places of the given and the right answers in the authored list: SCORM 1.2 reports letters. */
  responseIndexes: number[];
  correctIndexes: number[][];
  /**
   * Phase 5, matching: the pairs as places, the item's in its list and the target's in its,
   * for SCORM 1.2's single characters (`a.1,b.2`).
   */
  responsePairs?: Array<[number, number]>;
  correctPairs?: Array<[number, number]>;
  /** Phase 5, fill-in: the language of the right answer reported, for its `{lang=}` tag. */
  patternLanguage?: string;
  result: 'correct' | 'incorrect';
  /** The question text in the language the learner answered in. */
  description: string;
  /** English, Arabic or an added language (ADR 0053). */
  language: string;
  timestamp: Date;
  latencyMs: number;
  weighting: number;
}

/**
 * One interface for every LMS standard. Adapters never throw: an LMS that misbehaves must not
 * stop the learner, so problems are kept in `errors` for the preview panel and logs.
 */
export interface LmsAdapter {
  readonly name: string;
  /** Longest suspend data the standard guarantees, in characters. */
  readonly suspendDataLimit: number;
  readonly errors: readonly string[];
  initialize(): InitResult;
  getResume(): string | null;
  setResume(data: string): void;
  setScore(score: Score): void;
  /**
   * Phase 5: `final`, a fail with no try left; `timedOut`, the quiz's time ran out. SCORM reports
   * a fail the same either way. cmi5 holds a fail for a retry (decision 64) but sends a final
   * one at once, and with Detailed reporting marks a result whose time ran out.
   */
  setCompletion(
    completion: CompletionStatus,
    success: SuccessStatus,
    outcome?: { final?: boolean; timedOut?: boolean },
  ): void;
  recordInteraction(interaction: Interaction): void;
  commit(): void;
  /**
   * Ends the session. Calls after the first do nothing. An adapter that sends over the network
   * (cmi5) resolves once what was left has gone out. `leaving` says the page is going away (the
   * window or tab closing, or another page opening): nothing can be waited for, so what is left
   * goes at once in requests that outlive the page.
   */
  terminate(leaving?: boolean): void | Promise<void>;
  /**
   * What happened beyond SCORM's data model (stage 4A): adapters that report more (cmi5) take
   * it; SCORM adapters leave it out, so what SCORM receives is unchanged.
   */
  track?(event: TrackingEvent): void;
  /**
   * The learner's ID in the LMS (SCORM's cmi.learner_id or cmi.core.student_id), for an LRS next
   * to SCORM (stage 4E). Read only when that option is on, so SCORM's calls are otherwise
   * unchanged. Null when there is no LMS session.
   */
  learnerId?(): string | null;
}

/** Maps an LMS language preference ("ar-AE", "en", "ara") to a course language, if it is one. */
export function matchLanguage(
  preference: string | null,
  languages: readonly Language[],
): Language | null {
  if (!preference) return null;
  const code = preference.trim().toLowerCase();
  const aliases: Record<string, Language> = { ara: 'ar', arabic: 'ar', eng: 'en', english: 'en' };
  const primary = aliases[code] ?? code.split(/[-_]/)[0];
  return languages.find((language) => language === primary) ?? null;
}
