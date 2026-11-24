/**
 * A cmi5 LMS and LRS in memory, as a `fetch` stand-in, for tests (ADR 0039): the one-time fetch
 * URL, the launch data, learner preferences, the State API and statements, and a switch that
 * drops the connection.
 */
export interface FakeLrsOptions {
  launchMode?: 'Normal' | 'Browse' | 'Review';
  masteryScore?: number;
  moveOn?: string;
  returnURL?: string;
  languagePreference?: string;
  audioPreference?: 'on' | 'off';
  /** A saved resume document from an earlier session. */
  saved?: unknown;
  /** How long each State API save takes before it is stored, in milliseconds, in turn. */
  putDelays?: number[];
  /** How long each statements request takes before it is stored, in milliseconds, in turn. */
  postDelays?: number[];
}

export const FAKE = {
  endpoint: 'https://lms.example/xapi/',
  fetch: 'https://lms.example/fetch/abc',
  token: 'dG9rZW46c2VjcmV0',
  registration: '6fa459ea-ee8a-3ca4-894e-db77e160355e',
  activityId: 'https://training.example/xapi/courses/course000001/au',
  sessionId: 'session-1',
  actor: { objectType: 'Agent', account: { homePage: 'https://lms.example', name: 'learner-42' } },
} as const;

export function launchSearch(): string {
  const query = new URLSearchParams({
    endpoint: FAKE.endpoint,
    fetch: FAKE.fetch,
    actor: JSON.stringify(FAKE.actor),
    registration: FAKE.registration,
    activityId: FAKE.activityId,
  });
  return `?${query}`;
}

export interface Request {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | undefined;
  keepalive: boolean;
}

export function fakeLrs(options: FakeLrsOptions = {}) {
  const statements: Array<Record<string, unknown>> = [];
  const state = new Map<string, string>();
  const requests: Request[] = [];
  /** What the LRS stored, in the order it stored it: "state", or a statement's verb. */
  const stored: string[] = [];
  let tokenGiven = false;
  let offline = false;
  if (options.saved !== undefined) state.set('haoua.resume', JSON.stringify(options.saved));
  const launchData = {
    contextTemplate: {
      contextActivities: { grouping: [{ id: FAKE.activityId }] },
      extensions: { 'https://w3id.org/xapi/cmi5/context/extensions/sessionid': FAKE.sessionId },
    },
    launchMode: options.launchMode ?? 'Normal',
    moveOn: options.moveOn ?? 'CompletedAndPassed',
    ...(options.masteryScore !== undefined ? { masteryScore: options.masteryScore } : {}),
    ...(options.returnURL ? { returnURL: options.returnURL } : {}),
  };
  const json = (value: unknown, status = 200) =>
    new Response(JSON.stringify(value), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });

  const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    const method = init.method ?? 'GET';
    const headers = Object.fromEntries(
      Object.entries((init.headers ?? {}) as Record<string, string>),
    );
    const body = typeof init.body === 'string' ? init.body : undefined;
    requests.push({ url, method, headers, body, keepalive: init.keepalive === true });
    if (offline) throw new TypeError('Failed to fetch');
    if (url === FAKE.fetch) {
      if (tokenGiven) return json({ 'error-code': '1', 'error-text': 'Already used.' });
      tokenGiven = true;
      return json({ 'auth-token': FAKE.token });
    }
    if (headers.Authorization !== `Basic ${FAKE.token}`) return new Response('', { status: 401 });
    const path = url.slice(FAKE.endpoint.length).split('?')[0];
    const query = new URLSearchParams(url.split('?')[1] ?? '');
    if (path === 'statements' && method === 'POST') {
      const delay = options.postDelays?.shift() ?? 0;
      if (delay) await new Promise((done) => setTimeout(done, delay));
      const batch = JSON.parse(body ?? '[]') as Array<Record<string, unknown>>;
      statements.push(...batch);
      for (const s of batch)
        stored.push(
          String((s.verb as { id: string }).id)
            .split('/')
            .pop() ?? '',
        );
      return json([]);
    }
    if (path === 'activities/state') {
      const id = query.get('stateId') ?? '';
      if (id === 'LMS.LaunchData') return json(launchData);
      if (method === 'PUT') {
        const delay = options.putDelays?.shift() ?? 0;
        if (delay) await new Promise((done) => setTimeout(done, delay));
        state.set(id, body ?? '');
        stored.push('state');
        return new Response(null, { status: 204 });
      }
      const value = state.get(id);
      return value === undefined ? new Response('', { status: 404 }) : new Response(value);
    }
    if (path === 'agents/profile') {
      if (!options.languagePreference && !options.audioPreference) {
        return new Response('', { status: 404 });
      }
      return json({
        languagePreference: options.languagePreference ?? '',
        audioPreference: options.audioPreference ?? 'on',
      });
    }
    return new Response('', { status: 404 });
  };

  return {
    fetch: fetcher as typeof fetch,
    statements,
    state,
    requests,
    stored,
    verbs: () =>
      statements.map((s) =>
        String((s.verb as { id: string }).id)
          .split('/')
          .pop(),
      ),
    setOffline(value: boolean) {
      offline = value;
    },
  };
}
