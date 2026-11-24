// Types for fake-cmi5-lms.mjs.

export const TOKEN: string;
export const AU: string;
export const CORS: Record<string, string>;

export interface FakeOptions {
  languagePreference?: string;
  returnURL?: string;
  saved?: unknown;
}

export interface Statement {
  id: string;
  verb: { id: string };
  object: { id: string };
  context?: { language?: string };
  result?: Record<string, unknown>;
}

export interface Answer {
  status: number;
  body?: string;
  contentType?: string;
}

export interface LmsState {
  answer(
    method: string,
    url: URL,
    authorization: string | undefined,
    body: string | undefined,
  ): Answer | null;
  statements: Statement[];
  state: Map<string, string>;
  verbs(): Array<string | undefined>;
  setOffline(value: boolean): void;
}

export function lmsState(options?: FakeOptions): LmsState;

export function lmsServer(
  options?: FakeOptions,
): Promise<LmsState & { url: string; close(): Promise<void> }>;
