import type { CourseTracking } from '@haoua/course-format';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrackingEvent } from '../tracking';
import { basicAuthorization, KEPT_STATEMENTS, type KeptStore, LrsSink } from './lrs-sink';

// Stage 4E (ADR 0039): "Also send detailed tracking to an LRS", next to SCORM.

const TRACKING = {
  courseIri: 'https://training.example/xapi/courses/course000001',
  level: 'detailed',
  lrs: {
    endpoint: 'https://lrs.client.example/xapi/',
    authorization: basicAuthorization('write-only-key', 'its-secret'),
    homePage: 'https://lms.client.example',
  },
} satisfies CourseTracking;

const actor = {
  objectType: 'Agent' as const,
  account: { homePage: TRACKING.lrs.homePage, name: 'emp-1043' },
};

const slideLeft = (slideId: string): TrackingEvent => ({
  kind: 'slideLeft',
  slideId,
  title: { en: 'Signs', ar: 'العلامات' },
  durationMs: 4200,
  language: 'en',
  at: new Date(),
});

/** An LRS that stores what it gets, and can be down. */
function lrs() {
  const received: Array<Record<string, unknown>> = [];
  const requests: Array<{ url: string; headers: Record<string, string>; keepalive: boolean }> = [];
  let down = false;
  const fetcher = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    requests.push({
      url: String(input),
      headers: init.headers as Record<string, string>,
      keepalive: init.keepalive === true,
    });
    if (down) throw new TypeError('Failed to fetch');
    received.push(...(JSON.parse(String(init.body)) as Array<Record<string, unknown>>));
    return new Response('[]', { status: 200 });
  }) as typeof fetch;
  return {
    fetcher,
    received,
    requests,
    setDown(value: boolean) {
      down = value;
    },
  };
}

function memoryStore(): KeptStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-11-24T09:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('detailed tracking to an LRS', () => {
  it('sends each event as a statement, as the learner’s LMS account, with the write-only key', async () => {
    const server = lrs();
    const sink = new LrsSink(TRACKING, {
      actor: () => actor,
      fetcher: server.fetcher,
      store: null,
    });
    sink.track(slideLeft('slide0000002'));
    await vi.advanceTimersByTimeAsync(5000);
    expect(server.received).toHaveLength(1);
    expect(server.received[0]).toMatchObject({
      actor,
      verb: { id: 'http://adlnet.gov/expapi/verbs/experienced' },
      object: { id: `${TRACKING.courseIri}/slides/slide0000002` },
    });
    expect(server.requests[0]?.url).toBe('https://lrs.client.example/xapi/statements');
    expect(server.requests[0]?.headers.Authorization).toBe(
      `Basic ${btoa('write-only-key:its-secret')}`,
    );
    // No name, email or anything else about the learner.
    expect(JSON.stringify(server.received[0]?.actor)).not.toMatch(/mbox|name":"[^e]/);
  });

  it('sends nothing without a learner from the LMS', async () => {
    const server = lrs();
    const sink = new LrsSink(TRACKING, { actor: () => null, fetcher: server.fetcher, store: null });
    sink.track(slideLeft('slide0000002'));
    sink.flush(true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(server.requests).toHaveLength(0);
  });

  it('keeps unsent statements in the browser and sends them on the next visit, then forgets them', async () => {
    const server = lrs();
    const store = memoryStore();
    server.setDown(true);
    const first = new LrsSink(TRACKING, { actor: () => actor, fetcher: server.fetcher, store });
    first.track(slideLeft('slide0000001'));
    first.track(slideLeft('slide0000002'));
    first.flush(true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(server.received).toHaveLength(0);
    const key = [...store.data.keys()][0] ?? '';
    expect(key).toContain('emp-1043');
    expect(JSON.parse(store.data.get(key) ?? '[]')).toHaveLength(2);

    server.setDown(false);
    const next = new LrsSink(TRACKING, { actor: () => actor, fetcher: server.fetcher, store });
    next.track(slideLeft('slide0000003'));
    await vi.advanceTimersByTimeAsync(5000);
    expect(server.received.map((s) => (s.object as { id: string }).id.split('/').pop())).toEqual([
      'slide0000001',
      'slide0000002',
      'slide0000003',
    ]);
    expect(store.data.size).toBe(0);
  });

  it('sends what an earlier visit kept as soon as the course begins, with no new event', async () => {
    const server = lrs();
    const store = memoryStore();
    server.setDown(true);
    const first = new LrsSink(TRACKING, { actor: () => actor, fetcher: server.fetcher, store });
    first.track(slideLeft('slide0000001'));
    first.flush(true);
    await vi.advanceTimersByTimeAsync(1000);
    server.setDown(false);
    const next = new LrsSink(TRACKING, { actor: () => actor, fetcher: server.fetcher, store });
    next.flush(false);
    await vi.advanceTimersByTimeAsync(5000);
    expect(server.received).toHaveLength(1);
    expect(store.data.size).toBe(0);
  });

  it('keeps at most 500, and none older than 30 days', async () => {
    const server = lrs();
    const store = memoryStore();
    server.setDown(true);
    const sink = new LrsSink(TRACKING, { actor: () => actor, fetcher: server.fetcher, store });
    for (let index = 0; index < KEPT_STATEMENTS + 20; index++)
      sink.track(slideLeft(`slide${index}`));
    // The page goes away while the LRS is down.
    sink.flush(true);
    await vi.advanceTimersByTimeAsync(1000);
    const key = [...store.data.keys()][0] ?? '';
    const kept = JSON.parse(store.data.get(key) ?? '[]') as Array<{ object: { id: string } }>;
    expect(kept).toHaveLength(KEPT_STATEMENTS);
    expect(kept.at(-1)?.object.id).toMatch(/slide519$/);

    // 31 days on, they are too old to send.
    server.setDown(false);
    const later = new LrsSink(TRACKING, {
      actor: () => actor,
      fetcher: server.fetcher,
      store,
      now: () => new Date('2026-12-25T09:00:00Z'),
    });
    later.track(slideLeft('fresh'));
    await vi.advanceTimersByTimeAsync(5000);
    expect(server.received.map((s) => (s.object as { id: string }).id.split('/').pop())).toEqual([
      'fresh',
    ]);
  });

  it('carries on quietly where the browser refuses storage', async () => {
    const server = lrs();
    const refusing: KeptStore = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };
    const sink = new LrsSink(TRACKING, {
      actor: () => actor,
      fetcher: server.fetcher,
      store: refusing,
    });
    expect(() => sink.track(slideLeft('slide0000002'))).not.toThrow();
    await vi.advanceTimersByTimeAsync(5000);
    expect(server.received).toHaveLength(1);
  });
});

describe('who the learner is (24 Nov)', () => {
  it('sends a pseudonym instead of the learner ID when the client profile says so', async () => {
    const server = lrs();
    const tracking = {
      ...TRACKING,
      lrs: { ...TRACKING.lrs, pseudonymSecret: 'client-a-secret' },
    };
    const sink = new LrsSink(tracking, {
      actor: () => ({
        objectType: 'Agent',
        account: { homePage: TRACKING.lrs.homePage, name: 'sara.ali@client.example' },
      }),
      fetcher: server.fetcher,
      store: null,
    });
    sink.track(slideLeft('slide0000002'));
    await vi.advanceTimersByTimeAsync(5000);
    // HMAC-SHA-256 of the learner ID with the secret, as Node's crypto works it out.
    expect(server.received[0]?.actor).toEqual({
      objectType: 'Agent',
      account: { homePage: TRACKING.lrs.homePage, name: 'f81c9920d95fef831a57e0c8969638da' },
    });
    expect(JSON.stringify(server.received)).not.toContain('sara.ali');
  });

  it('passes on only the account, even when the LMS gave a name too', async () => {
    const server = lrs();
    const withName = { ...actor, name: 'Sara Ali', mbox: 'mailto:sara@client.example' };
    const sink = new LrsSink(TRACKING, {
      actor: () => withName,
      fetcher: server.fetcher,
      store: null,
    });
    sink.track(slideLeft('slide0000002'));
    await vi.advanceTimersByTimeAsync(5000);
    expect(server.received[0]?.actor).toEqual(actor);
  });
});

describe('copies of the result (24 Nov)', () => {
  const result = (passed: boolean | null, score: number | null): TrackingEvent => ({
    kind: 'result',
    passed,
    score,
    title: { en: 'Phishing basics', ar: 'أساسيات التصيد' },
    language: 'ar',
    at: new Date(),
  });
  const verb = (s: Record<string, unknown>) =>
    String((s.verb as { id: string }).id)
      .split('/')
      .pop();
  const categories = (s: Record<string, unknown>) =>
    (
      (s.context as { contextActivities?: { category?: Array<{ id: string }> } }).contextActivities
        ?.category ?? []
    ).map((c) => c.id);

  it('sends completed and passed or failed with the score, at once, each marked as a copy', async () => {
    const server = lrs();
    const sink = new LrsSink(TRACKING, {
      actor: () => actor,
      fetcher: server.fetcher,
      store: null,
    });
    sink.track(result(false, 40));
    await vi.advanceTimersByTimeAsync(10);
    expect(server.received.map(verb)).toEqual(['completed', 'failed']);
    const [completed, failed] = server.received;
    expect(completed).toMatchObject({
      actor,
      object: {
        id: TRACKING.courseIri,
        definition: {
          type: 'http://adlnet.gov/expapi/activities/course',
          name: { en: 'Phishing basics', ar: 'أساسيات التصيد' },
        },
      },
      result: { completion: true },
      context: { language: 'ar' },
    });
    expect(failed?.result).toEqual({
      success: false,
      completion: true,
      score: { scaled: 0.4, raw: 40, min: 0, max: 100 },
    });
    for (const copy of server.received) {
      expect(categories(copy)).toEqual(['https://training.example/xapi/categories/lms-copy']);
    }
    const context = completed?.context as
      | { contextActivities?: { category?: Array<Record<string, unknown>> } }
      | undefined;
    const category = context?.contextActivities?.category?.[0];
    expect(category?.definition).toMatchObject({
      name: { en: 'Copy of the LMS record', ar: expect.any(String) },
    });
  });

  it('sends only completed for a course completed with no result', async () => {
    const server = lrs();
    const sink = new LrsSink(TRACKING, {
      actor: () => actor,
      fetcher: server.fetcher,
      store: null,
    });
    sink.track(result(null, null));
    await vi.advanceTimersByTimeAsync(10);
    expect(server.received.map(verb)).toEqual(['completed']);
  });
});
