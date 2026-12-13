// A cmi5 LMS and its LRS in memory, for e2e/lms/cmi5.spec.ts (stage 4B, ADR 0039): the one-time
// fetch URL, the launch data, learner preferences, the State API and statements. The spec plays
// it through Playwright's routes, or as a real server on this computer for a tab that closes:
// Playwright's routes can't see requests from a page that has gone. Plain JavaScript, so it can
// use Node's http module without type packages.
import { createServer } from 'node:http';

export const TOKEN = 'dG9rZW46c2VjcmV0';
export const AU = 'https://training.example/xapi/courses/course000001/au';

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Experience-API-Version',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
};

/** The LMS's state, how it answers each request, and what it stored. */
export function lmsState(options = {}) {
  const statements = [];
  const state = new Map();
  if (options.saved) state.set('haoua.resume', JSON.stringify(options.saved));
  let tokenGiven = false;
  let offline = false;
  const json = (value, status = 200) => ({
    status,
    contentType: 'application/json',
    body: JSON.stringify(value),
  });
  /** How the LMS answers; null when the connection is down. */
  const answer = (method, url, authorization, body) => {
    if (method === 'OPTIONS') return { status: 204 };
    if (url.pathname === '/course/view') {
      return { status: 200, contentType: 'text/html', body: '<h1>Back in the LMS</h1>' };
    }
    if (offline && url.pathname.startsWith('/xapi/')) return null;
    if (url.pathname === '/fetch') {
      if (tokenGiven) return json({ 'error-code': '1', 'error-text': 'Already used.' });
      tokenGiven = true;
      return json({ 'auth-token': TOKEN });
    }
    if (authorization !== `Basic ${TOKEN}`) return { status: 401 };
    const path = url.pathname.slice('/xapi/'.length);
    if (path === 'statements' && method === 'POST') {
      statements.push(...JSON.parse(body ?? '[]'));
      return json([]);
    }
    if (path === 'activities/state') {
      const id = url.searchParams.get('stateId') ?? '';
      if (id === 'LMS.LaunchData') {
        return json({
          contextTemplate: {
            contextActivities: { grouping: [{ id: AU }] },
            extensions: { 'https://w3id.org/xapi/cmi5/context/extensions/sessionid': 'session-1' },
          },
          launchMode: 'Normal',
          moveOn: 'CompletedAndPassed',
          masteryScore: 0.8,
          ...(options.returnURL ? { returnURL: options.returnURL } : {}),
        });
      }
      if (method === 'PUT') {
        state.set(id, body ?? '');
        return { status: 204 };
      }
      const saved = state.get(id);
      return saved === undefined ? { status: 404 } : { status: 200, body: saved };
    }
    if (path === 'agents/profile') {
      return options.languagePreference
        ? json({ languagePreference: options.languagePreference, audioPreference: 'on' })
        : { status: 404 };
    }
    return { status: 404 };
  };
  return {
    answer,
    statements,
    state,
    verbs: () => statements.map((s) => s.verb.id.split('/').pop()),
    setOffline: (value) => {
      offline = value;
    },
  };
}

/** The same LMS as a server on 127.0.0.1, on a free port. */
export async function lmsServer(options = {}) {
  const lms = lmsState(options);
  const server = createServer((request, response) => {
    let body = '';
    request.setEncoding('utf8');
    request.on('data', (chunk) => {
      body += chunk;
    });
    request.on('end', () => {
      const reply = lms.answer(
        request.method ?? 'GET',
        new URL(request.url ?? '/', 'http://127.0.0.1'),
        request.headers.authorization,
        body || undefined,
      ) ?? { status: 503 };
      response.writeHead(reply.status, {
        ...CORS,
        ...(reply.contentType ? { 'Content-Type': reply.contentType } : {}),
      });
      response.end(reply.body);
    });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address();
  return {
    ...lms,
    url: `http://127.0.0.1:${port}`,
    // A tab that has gone can leave a keep-alive connection open, and close() waits for every
    // connection to end: on CI's Windows runner that took the test past its time (v0.8.5 tag).
    close: () =>
      new Promise((done) => {
        server.close(() => done());
        server.closeAllConnections();
      }),
  };
}
