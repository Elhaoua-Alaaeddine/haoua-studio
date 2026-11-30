// @vitest-environment happy-dom
import type { CourseTracking } from '@haoua/course-format';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Interaction } from '../adapter';
import type { TrackingEvent } from '../tracking';
import { CMI5 } from '../xapi/statements';
import { Cmi5Adapter } from './adapter';
import { FAKE, type FakeLrsOptions, fakeLrs, launchSearch } from './fake-lrs';
import { type Cmi5Session, readLaunchParams, startCmi5 } from './launch';

// Stage 4B (ADR 0039): cmi5 launch and the AU's statements, against an LMS and LRS in memory.

const TRACKING: CourseTracking = {
  courseIri: 'https://training.example/xapi/courses/course000001',
  level: 'standard',
  cmi5: { moveOn: 'CompletedAndPassed', masteryScore: 0.8, launchMethod: 'AnyWindow' },
};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-11-23T09:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

async function launched(options: FakeLrsOptions = {}, tracking = TRACKING) {
  const lrs = fakeLrs(options);
  const session = (await startCmi5(launchSearch(), lrs.fetch)) as Cmi5Session;
  const adapter = new Cmi5Adapter(session, tracking);
  return { lrs, session, adapter };
}

interface Context {
  registration?: string;
  language?: string;
  extensions: Record<string, unknown>;
  contextActivities: Record<string, unknown>;
}

/** A statement's context, typed for the checks. */
function ctx(statement: Record<string, unknown> | undefined): Context {
  return (statement?.context ?? {}) as unknown as Context;
}

/** Lets the queue's timers and the fake's promises run. */
async function settle(ms = 5000) {
  await vi.advanceTimersByTimeAsync(ms);
}

const interaction: Interaction = {
  id: 'Q01',
  type: 'choice',
  learnerResponse: ['Q01_B'],
  correctResponses: [['Q01_B']],
  responseIndexes: [1],
  correctIndexes: [[1]],
  result: 'correct',
  description: 'Which one?',
  language: 'ar',
  timestamp: new Date('2026-11-23T09:00:05Z'),
  latencyMs: 4200,
  weighting: 1,
};

describe('cmi5 launch', () => {
  it('reads the five launch parameters, or nothing when one is missing', () => {
    expect(readLaunchParams(launchSearch())).toMatchObject({
      endpoint: FAKE.endpoint,
      registration: FAKE.registration,
      activityId: FAKE.activityId,
      actor: FAKE.actor,
    });
    expect(readLaunchParams(launchSearch().replace(/&registration=[^&]*/, ''))).toBeNull();
    expect(
      readLaunchParams('?endpoint=x&fetch=y&actor=%7B%7D&registration=r&activityId=a'),
    ).toBeNull();
  });

  it('gets the token once by POST, then the launch data, preferences and resume document', async () => {
    const lrs = fakeLrs({ languagePreference: 'fr-FR,ar-AE,en', audioPreference: 'off' });
    const session = (await startCmi5(launchSearch(), lrs.fetch)) as Cmi5Session;
    const tokenCalls = lrs.requests.filter((r) => r.url === FAKE.fetch);
    expect(tokenCalls.map((r) => r.method)).toEqual(['POST']);
    expect(
      lrs.requests.slice(1).every((r) => r.headers.Authorization === `Basic ${FAKE.token}`),
    ).toBe(true);
    expect(
      lrs.requests.slice(1).every((r) => r.headers['X-Experience-API-Version'] === '1.0.3'),
    ).toBe(true);
    expect(session.launchData.launchMode).toBe('Normal');
    expect(session.audioPreference).toBe('off');
    const adapter = new Cmi5Adapter(session, TRACKING);
    // The first preferred language the course has.
    expect(adapter.initialize().learnerLanguage).toBe('ar-AE');
  });

  it('says the session was used when the page is reloaded (the token is one-time)', async () => {
    const lrs = fakeLrs();
    await startCmi5(launchSearch(), lrs.fetch);
    expect(await startCmi5(launchSearch(), lrs.fetch)).toBe('sessionUsed');
    expect(await startCmi5('?nothing=here', lrs.fetch)).toBe('notCmi5');
  });

  it('never stores the token: not in browser storage, the resume document or an error', async () => {
    const { lrs, adapter } = await launched();
    adapter.initialize();
    adapter.setResume('H1resume');
    adapter.commit();
    lrs.setOffline(true);
    adapter.setScore({ raw: 90, min: 0, max: 100, scaled: 0.9 });
    adapter.setCompletion('completed', 'passed');
    await settle();
    const everything = [
      JSON.stringify([...lrs.state.values()]),
      JSON.stringify(adapter.errors),
      JSON.stringify({ ...localStorage }),
      JSON.stringify({ ...sessionStorage }),
    ].join(' ');
    expect(everything).not.toContain(FAKE.token);
    expect(adapter.errors.length).toBeGreaterThan(0);
  });
});

describe('cmi5 statements', () => {
  it('starts with initialized, ends with terminated, each with the context the LMS gave', async () => {
    const { lrs, adapter } = await launched();
    adapter.initialize();
    await settle();
    await adapter.terminate();
    expect(lrs.verbs()).toEqual(['initialized', 'terminated']);
    for (const statement of lrs.statements) {
      const context = ctx(statement);
      expect(statement.actor).toEqual(FAKE.actor);
      expect((statement.object as { id: string }).id).toBe(FAKE.activityId);
      expect(context.registration).toBe(FAKE.registration);
      expect(context.extensions[CMI5.sessionId]).toBe(FAKE.sessionId);
      expect(context.contextActivities.grouping).toEqual([{ id: FAKE.activityId }]);
      expect(context.contextActivities.category).toEqual([{ id: CMI5.category }]);
      expect(typeof statement.timestamp).toBe('string');
    }
    expect(lrs.statements[1]?.result).toMatchObject({ duration: expect.stringMatching(/^PT/) });
    // Sent on close in a request that outlives the page.
    expect(lrs.requests.at(-1)?.keepalive || lrs.requests.at(-2)?.keepalive).toBe(true);
  });

  it('reports a pass at once: completed then passed, with moveOn, the score and masteryScore', async () => {
    const { lrs, adapter } = await launched({ masteryScore: 0.8 });
    adapter.initialize();
    adapter.setScore({ raw: 90, min: 0, max: 100, scaled: 0.9 });
    adapter.setCompletion('completed', 'passed');
    await settle(100);
    expect(lrs.verbs()).toEqual(['initialized', 'completed', 'passed']);
    const [, completed, passed] = lrs.statements;
    expect(completed?.result).toMatchObject({ completion: true });
    expect(ctx(completed).contextActivities.category).toEqual([
      { id: CMI5.category },
      { id: CMI5.moveOn },
    ]);
    expect(passed?.result).toMatchObject({
      success: true,
      score: { scaled: 0.9, raw: 90, min: 0, max: 100 },
    });
    expect(ctx(passed).extensions[CMI5.masteryScore]).toBe(0.8);
  });

  it('holds a fail until the session ends, and drops it when the learner passes first', async () => {
    const failing = await launched();
    failing.adapter.initialize();
    failing.adapter.setScore({ raw: 40, min: 0, max: 100, scaled: 0.4 });
    failing.adapter.setCompletion('completed', 'failed');
    await settle();
    expect(failing.lrs.verbs()).toEqual(['initialized', 'completed']);
    await failing.adapter.terminate();
    expect(failing.lrs.verbs()).toEqual(['initialized', 'completed', 'failed', 'terminated']);

    const retried = await launched();
    retried.adapter.initialize();
    retried.adapter.setScore({ raw: 40, min: 0, max: 100, scaled: 0.4 });
    retried.adapter.setCompletion('completed', 'failed');
    retried.adapter.setScore({ raw: 100, min: 0, max: 100, scaled: 1 });
    retried.adapter.setCompletion('completed', 'passed');
    await retried.adapter.terminate();
    expect(retried.lrs.verbs()).toEqual(['initialized', 'completed', 'passed', 'terminated']);
  });

  it('sends a fail at once when no try is left (Phase 5), and never a second one', async () => {
    const { adapter, lrs } = await launched();
    adapter.initialize();
    adapter.setScore({ raw: 40, min: 0, max: 100, scaled: 0.4 });
    adapter.setCompletion('completed', 'failed', { final: true });
    await settle();
    expect(lrs.verbs()).toEqual(['initialized', 'completed', 'failed']);
    adapter.setCompletion('completed', 'failed', { final: true });
    await adapter.terminate();
    expect(lrs.verbs()).toEqual(['initialized', 'completed', 'failed', 'terminated']);
  });

  it('sends a held fail before terminated when the learner closes the window after failing', async () => {
    // The learner fails, then closes the tab at once, without passing or Exit course; the
    // completed is still on its way (a slow LMS). Nothing can be waited for: the fail and
    // terminated start in the same keepalive request, the fail first, before terminate()
    // returns, whether or not the browser has marked the page hidden yet.
    const { lrs, adapter } = await launched({ postDelays: [0, 3000] });
    adapter.initialize();
    await settle(100);
    adapter.setScore({ raw: 40, min: 0, max: 100, scaled: 0.4 });
    adapter.setCompletion('completed', 'failed');
    await settle(100);
    const before = lrs.requests.length;
    void adapter.terminate(true);
    const closing = lrs.requests.slice(before).filter((r) => r.url.endsWith('statements'));
    expect(closing).toHaveLength(1);
    expect(closing[0]?.keepalive).toBe(true);
    const sent = JSON.parse(closing[0]?.body ?? '[]') as Array<{ verb: { id: string } }>;
    expect(sent.map((s) => s.verb.id.split('/').pop())).toEqual(['failed', 'terminated']);
    expect(lrs.requests.slice(before).some((r) => r.method === 'PUT' && r.keepalive)).toBe(true);
    // The completed already on its way was small enough to outlive the page, and isn't sent twice.
    const completedRequest = lrs.requests.find((r) => r.body?.includes('/completed'));
    expect(completedRequest?.keepalive).toBe(true);
    await settle(5000);
    expect(lrs.verbs().filter((verb) => verb === 'completed')).toHaveLength(1);
    expect(lrs.verbs()).toContain('failed');
    expect(lrs.verbs().indexOf('failed')).toBeLessThan(lrs.verbs().indexOf('terminated'));
  });

  it('with Exit course, waits for statements on their way before terminated', async () => {
    const { lrs, adapter } = await launched({ postDelays: [0, 3000] });
    adapter.initialize();
    await settle(100);
    adapter.setScore({ raw: 40, min: 0, max: 100, scaled: 0.4 });
    adapter.setCompletion('completed', 'failed');
    await settle(100);
    const ending = adapter.terminate();
    await settle(5000);
    await ending;
    expect(lrs.stored.filter((entry) => entry !== 'state')).toEqual([
      'initialized',
      'completed',
      'failed',
      'terminated',
    ]);
  });

  it('never sends a second completed or passed in a registration, nor failed after passed', async () => {
    const { lrs, adapter } = await launched({
      saved: { resume: 'H1x', completed: true, passed: true, score: 90 },
    });
    expect(adapter.initialize()).toMatchObject({
      entry: 'resume',
      held: { completed: true, passed: true, score: 90 },
    });
    adapter.setScore({ raw: 30, min: 0, max: 100, scaled: 0.3 });
    adapter.setCompletion('completed', 'failed');
    adapter.setScore({ raw: 100, min: 0, max: 100, scaled: 1 });
    adapter.setCompletion('completed', 'passed');
    await adapter.terminate();
    expect(lrs.verbs()).toEqual(['initialized', 'terminated']);
  });

  it('sends no completed, passed or failed in Review or Browse; Browse leaves the resume data', async () => {
    for (const launchMode of ['Review', 'Browse'] as const) {
      const { lrs, adapter } = await launched({ launchMode });
      adapter.initialize();
      adapter.setResume('H1new');
      adapter.setScore({ raw: 100, min: 0, max: 100, scaled: 1 });
      adapter.setCompletion('completed', 'passed');
      await adapter.terminate();
      expect(lrs.verbs()).toEqual(['initialized', 'terminated']);
      const putState = lrs.requests.some((r) => r.method === 'PUT');
      expect(putState).toBe(launchMode === 'Review');
    }
  });

  it('saves resume data and what was reported in the State API', async () => {
    const { lrs, adapter } = await launched();
    adapter.initialize();
    adapter.setResume('H1abc');
    adapter.setScore({ raw: 85, min: 0, max: 100, scaled: 0.85 });
    adapter.setCompletion('completed', 'passed');
    await settle();
    expect(JSON.parse(lrs.state.get('haoua.resume') ?? '{}')).toEqual({
      resume: 'H1abc',
      completed: true,
      passed: true,
      score: 85,
    });
  });

  it('saves one document at a time, so a slow save never overwrites a newer one', async () => {
    // The first save takes 2 s; without waiting for it, the second would land first and the
    // first, without completed, would overwrite it, and the next session complete again.
    const { lrs, adapter } = await launched({ putDelays: [2000, 10, 10] });
    adapter.initialize();
    adapter.setResume('H1first');
    adapter.commit();
    adapter.setScore({ raw: 40, min: 0, max: 100, scaled: 0.4 });
    adapter.setCompletion('completed', 'failed');
    await settle(5000);
    expect(JSON.parse(lrs.state.get('haoua.resume') ?? '{}')).toMatchObject({
      resume: 'H1first',
      completed: true,
    });
  });

  it('saves the resume document before terminated, never after: the token ends with the session', async () => {
    // The last save is slow; terminated must wait for it (spec 8.1.2.0-2, ADL's test suite).
    const { lrs, adapter } = await launched({ putDelays: [10, 1500] });
    adapter.initialize();
    adapter.setResume('H1a');
    adapter.commit();
    adapter.setScore({ raw: 90, min: 0, max: 100, scaled: 0.9 });
    adapter.setCompletion('completed', 'passed');
    adapter.setResume('H1b');
    const ending = adapter.terminate();
    await settle(5000);
    await ending;
    expect(lrs.stored.at(-1)).toBe('terminated');
    expect(lrs.stored.lastIndexOf('state')).toBeLessThan(lrs.stored.indexOf('terminated'));
    expect(JSON.parse(lrs.state.get('haoua.resume') ?? '{}').resume).toBe('H1b');
    // Nothing after the end.
    adapter.setResume('H1c');
    adapter.commit();
    await settle(5000);
    expect(lrs.stored.at(-1)).toBe('terminated');
  });

  it('completes a course with no reported result at its last slide', async () => {
    const tracking: CourseTracking = {
      ...TRACKING,
      cmi5: { moveOn: 'Completed', masteryScore: null, launchMethod: 'AnyWindow' },
    };
    const { lrs, adapter } = await launched({ moveOn: 'Completed' }, tracking);
    adapter.initialize();
    adapter.track({ kind: 'reachedEnd' });
    adapter.track({ kind: 'reachedEnd' });
    // The copy for an LRS next to the LMS is not for the LMS: cmi5 sent its own.
    adapter.track({
      kind: 'result',
      passed: null,
      score: null,
      title: { en: 'Course', ar: 'دورة' },
      language: 'en',
      at: new Date(),
    });
    await adapter.terminate();
    expect(lrs.verbs()).toEqual(['initialized', 'completed', 'terminated']);
  });

  it('reports an answer in both languages, with the learner’s language', async () => {
    const { lrs, adapter } = await launched();
    adapter.initialize();
    adapter.track({
      kind: 'answered',
      slideId: 'question0001',
      interaction,
      prompt: { en: 'Which one?', ar: 'أيّها؟' },
      choices: [
        { id: 'Q01_A', name: { en: 'This', ar: 'هذا' } },
        { id: 'Q01_B', name: { en: 'That', ar: 'ذاك' } },
      ],
    });
    await adapter.terminate();
    const answered = lrs.statements.find((s) =>
      String((s.verb as { id: string }).id).endsWith('answered'),
    );
    expect(answered?.object).toEqual({
      id: `${TRACKING.courseIri}/questions/question0001`,
      objectType: 'Activity',
      definition: {
        type: 'http://adlnet.gov/expapi/activities/cmi.interaction',
        name: { en: 'Which one?', ar: 'أيّها؟' },
        interactionType: 'choice',
        choices: [
          { id: 'Q01_A', description: { en: 'This', ar: 'هذا' } },
          { id: 'Q01_B', description: { en: 'That', ar: 'ذاك' } },
        ],
        correctResponsesPattern: ['Q01_B'],
      },
    });
    expect(answered?.result).toEqual({ success: true, response: 'Q01_B', duration: 'PT4.2S' });
    const context = ctx(answered);
    expect(context.language).toBe('ar');
    expect(context.contextActivities.category).toBeUndefined();
    expect(context.contextActivities.parent).toEqual([
      { id: FAKE.activityId, objectType: 'Activity' },
    ]);
    expect(context.extensions[CMI5.sessionId]).toBe(FAKE.sessionId);
  });

  it('keeps statements while the connection is down and sends them, once each, when it is back', async () => {
    const { lrs, adapter } = await launched();
    lrs.setOffline(true);
    adapter.initialize();
    adapter.setScore({ raw: 90, min: 0, max: 100, scaled: 0.9 });
    adapter.setCompletion('completed', 'passed');
    await settle(20_000);
    expect(lrs.statements).toHaveLength(0);
    lrs.setOffline(false);
    await settle(70_000);
    expect(lrs.verbs()).toEqual(['initialized', 'completed', 'passed']);
    const ids = lrs.statements.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('reporting levels', () => {
  it('mark a result whose time ran out, with Detailed only (Phase 5)', async () => {
    for (const level of ['standard', 'detailed'] as const) {
      const { lrs, adapter } = await launched({}, { ...TRACKING, level });
      adapter.initialize();
      adapter.setScore({ raw: 40, min: 0, max: 100, scaled: 0.4 });
      adapter.setCompletion('completed', 'failed', { final: true, timedOut: true });
      await adapter.terminate();
      const failed = (lrs.statements as Array<{ verb: { id: string }; result?: unknown }>).find(
        (s) => s.verb.id.endsWith('/failed'),
      );
      const result = failed?.result as { extensions?: Record<string, unknown> } | undefined;
      const extensions = result?.extensions;
      if (level === 'standard') expect(extensions).toBeUndefined();
      else
        expect(Object.entries(extensions ?? {})).toEqual([
          [expect.stringMatching(/\/xapi\/extensions\/time-ran-out$/), true],
        ]);
    }
  });

  const at = new Date('2026-11-23T09:01:00Z');
  const detail: TrackingEvent[] = [
    {
      kind: 'slideLeft',
      slideId: 'slide0000002',
      title: { en: 'Signs', ar: 'العلامات' },
      durationMs: 12_340,
      language: 'en',
      at,
    },
    {
      kind: 'scenarioChoice',
      slideId: 'slide0000003',
      title: { en: 'What would you do?', ar: 'ماذا ستفعل؟' },
      choice: { id: 'optionB00001', name: { en: 'Ignore it', ar: 'تجاهله' } },
      choices: [
        { id: 'optionA00001', name: { en: 'Report it', ar: 'أبلغ عنه' } },
        { id: 'optionB00001', name: { en: 'Ignore it', ar: 'تجاهله' } },
      ],
      language: 'ar',
      at,
    },
    {
      kind: 'video',
      action: 'completed',
      objectId: 'video0000001',
      name: { en: 'Welcome', ar: 'مرحبًا' },
      positionMs: 60_000,
      lengthMs: 60_000,
      watched: [
        [0, 10_000],
        [40_000, 60_000],
      ],
      language: 'en',
      at,
    },
  ];

  it('Standard sends none of the detailed events', async () => {
    const { lrs, adapter } = await launched();
    adapter.initialize();
    for (const event of detail) adapter.track(event);
    await adapter.terminate();
    expect(lrs.verbs()).toEqual(['initialized', 'terminated']);
  });

  it('Detailed sends slides seen with time, scenario choices and video progress, in both languages', async () => {
    const { lrs, adapter } = await launched({}, { ...TRACKING, level: 'detailed' });
    adapter.initialize();
    for (const event of detail) adapter.track(event);
    await adapter.terminate();
    expect(lrs.verbs()).toEqual([
      'initialized',
      'experienced',
      'answered',
      'completed',
      'terminated',
    ]);
    const [, slide, choice, video] = lrs.statements;
    expect(slide?.object).toMatchObject({
      id: `${TRACKING.courseIri}/slides/slide0000002`,
      definition: {
        type: 'http://id.tincanapi.com/activitytype/slide',
        name: { en: 'Signs', ar: 'العلامات' },
      },
    });
    expect(slide?.result).toEqual({ duration: 'PT12.3S' });
    expect(choice?.object).toMatchObject({
      id: `${TRACKING.courseIri}/slides/slide0000003/choice`,
      definition: {
        interactionType: 'choice',
        name: { en: 'What would you do?', ar: 'ماذا ستفعل؟' },
      },
    });
    // No right or wrong in a scenario.
    expect(choice?.result).toEqual({ response: 'optionB00001' });
    expect(ctx(choice).language).toBe('ar');
    expect(video?.object).toMatchObject({
      id: `${TRACKING.courseIri}/videos/video0000001`,
      definition: {
        type: 'https://w3id.org/xapi/video/activity-type/video',
        name: { en: 'Welcome', ar: 'مرحبًا' },
      },
    });
    expect(video?.result).toEqual({
      completion: true,
      extensions: {
        'https://w3id.org/xapi/video/extensions/time': 60,
        'https://w3id.org/xapi/video/extensions/played-segments': '0[.]10[,]40[.]60',
        'https://w3id.org/xapi/video/extensions/progress': 0.5,
      },
    });
    expect(ctx(video).extensions['https://w3id.org/xapi/video/extensions/length']).toBe(60);
    // A video's "completed" isn't cmi5's: no cmi5 category, and the AU's completion is untouched.
    expect(ctx(video).contextActivities.category).toBeUndefined();
  });

  it('no statement carries anything about the learner beyond the LMS’s account', async () => {
    const { lrs, adapter } = await launched({}, { ...TRACKING, level: 'detailed' });
    adapter.initialize();
    for (const event of detail) adapter.track(event);
    await adapter.terminate();
    for (const statement of lrs.statements) {
      expect(statement.actor).toEqual(FAKE.actor);
      // No email, other identities, device, platform or location fields anywhere.
      const keys: string[] = [];
      const walk = (value: unknown) => {
        if (value && typeof value === 'object') {
          for (const [key, inner] of Object.entries(value)) {
            keys.push(key);
            walk(inner);
          }
        }
      };
      walk(statement);
      for (const forbidden of [
        'mbox',
        'mbox_sha1sum',
        'openid',
        'platform',
        'userAgent',
        'location',
        'ip',
      ]) {
        expect(keys).not.toContain(forbidden);
      }
    }
  });
});
