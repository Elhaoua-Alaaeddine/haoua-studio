/**
 * The few xAPI calls a course makes (ADR 0039): statements, the State API and the Agent Profile,
 * with xAPI 1.0.3 headers. The credentials are a private field: never stored, never logged, never
 * in an error message.
 */

/** An xAPI agent identified by an account, as cmi5 and the LRS option use (never a name or email). */
export interface Agent {
  objectType?: 'Agent';
  account: { homePage: string; name: string };
}

export type Statement = Record<string, unknown> & { id: string };

/** What a failed request means for a statement queue. */
export type SendOutcome = 'sent' | 'retry' | 'drop';

export const XAPI_VERSION = '1.0.3';

/**
 * Browsers let a page have about 64 KB of keepalive requests on their way at once. Requests sent
 * as the page goes away need most of it, so a request sent before then is keepalive only when it
 * is small and leaves room: if the page closes while it is on its way, it still arrives.
 */
export const KEEPALIVE_EARLY_BYTES = 16_000;
const KEEPALIVE_EARLY_TOTAL = 32_000;
/** Bytes in keepalive requests on their way now, from every client on the page (cmi5 and an LRS). */
let keepaliveBytes = 0;

export class XapiClient {
  readonly #authorization: string;

  constructor(
    /** The LRS's xAPI address, ending in a slash. */
    readonly endpoint: string,
    /** The value of the Authorization header, e.g. "Basic …". */
    authorization: string,
    private readonly fetcher: typeof fetch = (...args) => fetch(...args),
  ) {
    this.endpoint = endpoint.endsWith('/') ? endpoint : `${endpoint}/`;
    this.#authorization = authorization;
  }

  private headers(json: boolean): Record<string, string> {
    return {
      Authorization: this.#authorization,
      'X-Experience-API-Version': XAPI_VERSION,
      ...(json ? { 'Content-Type': 'application/json' } : {}),
    };
  }

  /**
   * Posts statements. `closing` (the page is going away) always asks for a request that finishes
   * after the page has gone; a small batch sent earlier asks for one too. The request starts
   * before this returns: nothing is awaited first.
   */
  async postStatements(statements: Statement[], closing = false): Promise<SendOutcome> {
    const body = JSON.stringify(statements);
    const keepalive =
      closing ||
      (body.length <= KEEPALIVE_EARLY_BYTES &&
        keepaliveBytes + body.length <= KEEPALIVE_EARLY_TOTAL);
    if (keepalive) keepaliveBytes += body.length;
    try {
      const response = await this.fetcher(`${this.endpoint}statements`, {
        method: 'POST',
        headers: this.headers(true),
        body,
        keepalive,
      });
      return outcome(response.status);
    } catch {
      return 'retry';
    } finally {
      if (keepalive) keepaliveBytes -= body.length;
    }
  }

  private documentUrl(resource: string, params: Record<string, string | undefined>): string {
    const query = Object.entries(params)
      .filter((entry): entry is [string, string] => entry[1] !== undefined)
      .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
      .join('&');
    return `${this.endpoint}${resource}?${query}`;
  }

  /** A JSON document from the State API or Agent Profile; null when there is none (404). */
  async getDocument(
    resource: 'activities/state' | 'agents/profile',
    params: Record<string, string | undefined>,
  ): Promise<unknown> {
    const response = await this.fetcher(this.documentUrl(resource, params), {
      headers: this.headers(false),
      cache: 'no-store',
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`The LRS answered ${response.status} for ${resource}.`);
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }

  async putDocument(
    resource: 'activities/state',
    params: Record<string, string | undefined>,
    document: unknown,
    keepalive = false,
  ): Promise<boolean> {
    try {
      const response = await this.fetcher(this.documentUrl(resource, params), {
        method: 'PUT',
        headers: this.headers(true),
        body: JSON.stringify(document),
        keepalive,
      });
      return response.ok;
    } catch {
      return false;
    }
  }
}

/** Server errors, rate limits and lost sessions are worth a retry; a rejected statement isn't. */
function outcome(status: number): SendOutcome {
  if (status >= 200 && status < 300) return 'sent';
  if (status === 408 || status === 429 || status >= 500) return 'retry';
  return 'drop';
}

/** A random UUID for a statement's ID, so a retried statement is never recorded twice. */
export function statementId(): string {
  return crypto.randomUUID();
}
