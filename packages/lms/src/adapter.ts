import type { Language } from '@haoua/course-format';

export type CompletionStatus = 'completed' | 'incomplete';
export type SuccessStatus = 'passed' | 'failed' | 'unknown';

export interface InitResult {
  /** False when no LMS was found or it refused to start; the course still plays. */
  connected: boolean;
  /** `resume` when the learner is coming back to an attempt. */
  entry: 'ab-initio' | 'resume' | 'unknown';
  /** The learner's language preference as the LMS reports it (e.g. "ar", "en-US"), if any. */
  learnerLanguage: string | null;
}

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
  type: 'choice' | 'true-false';
  /** ASCII choice reporting ID, e.g. Q01_C, or true/false. Display text is never sent. */
  learnerResponse: string;
  correctResponse: string;
  result: 'correct' | 'incorrect';
  /** The question text in the language the learner answered in. */
  description: string;
  language: Language;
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
  setCompletion(completion: CompletionStatus, success: SuccessStatus): void;
  recordInteraction(interaction: Interaction): void;
  commit(): void;
  /** Ends the session. Calls after the first do nothing. */
  terminate(): void;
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
