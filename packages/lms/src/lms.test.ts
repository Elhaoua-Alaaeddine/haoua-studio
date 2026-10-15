import { describe, expect, it } from 'vitest';
import type { Interaction } from './adapter';
import { matchLanguage } from './adapter';
import { MockAdapter } from './mock';
import { findScorm2004Api, Scorm2004Adapter, type Scorm2004Api } from './scorm2004';
import { isoDuration, isoTimestamp, scorm12Duration } from './time';

/** A minimal SCORM 2004 LMS that records what the course sends. */
function fakeLms(initial: Record<string, string> = {}) {
  const data: Record<string, string> = { 'cmi.interactions._count': '0', ...initial };
  const calls: string[] = [];
  let error = '0';
  const api: Scorm2004Api = {
    Initialize: () => {
      calls.push('Initialize');
      return 'true';
    },
    Terminate: () => {
      calls.push('Terminate');
      return 'true';
    },
    Commit: () => {
      calls.push('Commit');
      return 'true';
    },
    GetValue: (element) => data[element] ?? '',
    SetValue: (element, value) => {
      data[element] = value;
      const match = /^cmi\.interactions\.(\d+)\.id$/.exec(element);
      if (match) data['cmi.interactions._count'] = String(Number(match[1]) + 1);
      return 'true';
    },
    GetLastError: () => error,
    GetErrorString: () => 'Data Model Element Not Implemented',
  };
  return {
    api,
    data,
    calls,
    failNext: (code: string) => {
      error = code;
    },
  };
}

const ANSWER: Interaction = {
  id: 'Q01',
  type: 'choice',
  learnerResponse: 'Q01_C',
  correctResponse: 'Q01_C',
  result: 'correct',
  description: 'تصلك رسالة بريد إلكتروني من «الدعم الفني» ماذا يجب أن تفعل؟',
  language: 'ar',
  timestamp: new Date('2026-10-15T09:30:00.250Z'),
  latencyMs: 12_300,
  weighting: 1,
};

describe('matchLanguage', () => {
  it('maps LMS preferences to course languages', () => {
    expect(matchLanguage('ar-AE', ['en', 'ar'])).toBe('ar');
    expect(matchLanguage('en_US', ['en', 'ar'])).toBe('en');
    expect(matchLanguage('ara', ['en', 'ar'])).toBe('ar');
    expect(matchLanguage('fr', ['en', 'ar'])).toBeNull();
    expect(matchLanguage('', ['en', 'ar'])).toBeNull();
  });
});

describe('time formats', () => {
  it('writes SCORM 2004 durations and timestamps', () => {
    expect(isoDuration(3_723_500)).toBe('PT1H2M3.5S');
    expect(isoDuration(0)).toBe('PT0S');
    expect(isoTimestamp(new Date('2026-10-15T09:30:00.250Z'))).toBe('2026-10-15T09:30:00.2Z');
  });

  it('writes SCORM 1.2 durations', () => {
    expect(scorm12Duration(3_723_500)).toBe('0001:02:03.50');
  });
});

describe('Scorm2004Adapter', () => {
  it('starts the session, keeps the attempt resumable and reads the learner language', () => {
    const lms = fakeLms({ 'cmi.entry': 'resume', 'cmi.learner_preference.language': 'ar' });
    const result = new Scorm2004Adapter(lms.api).initialize();
    expect(result).toEqual({ connected: true, entry: 'resume', learnerLanguage: 'ar' });
    expect(lms.data['cmi.exit']).toBe('suspend');
  });

  it('records an interaction with ASCII IDs and a language-tagged description', () => {
    const lms = fakeLms();
    const adapter = new Scorm2004Adapter(lms.api);
    adapter.initialize();
    adapter.recordInteraction(ANSWER);
    adapter.recordInteraction({ ...ANSWER, id: 'Q02', language: 'en', description: 'Second' });
    expect(lms.data).toMatchObject({
      'cmi.interactions.0.id': 'Q01',
      'cmi.interactions.0.type': 'choice',
      'cmi.interactions.0.learner_response': 'Q01_C',
      'cmi.interactions.0.correct_responses.0.pattern': 'Q01_C',
      'cmi.interactions.0.result': 'correct',
      'cmi.interactions.0.latency': 'PT12.3S',
      'cmi.interactions.0.timestamp': '2026-10-15T09:30:00.2Z',
      'cmi.interactions.0.description': `{lang=ar}${ANSWER.description}`,
      'cmi.interactions.1.id': 'Q02',
      'cmi.interactions.1.description': '{lang=en}Second',
    });
  });

  it('keeps descriptions within 250 characters, tag included', () => {
    const lms = fakeLms();
    const adapter = new Scorm2004Adapter(lms.api);
    adapter.initialize();
    adapter.recordInteraction({ ...ANSWER, description: 'س'.repeat(400) });
    expect(lms.data['cmi.interactions.0.description']?.length).toBe(250);
  });

  it('reports score and Passed/Failed, and closes the attempt only after a pass', () => {
    const lms = fakeLms();
    let now = 1_000;
    const adapter = new Scorm2004Adapter(lms.api, () => now);
    adapter.initialize();
    adapter.setScore({ raw: 100, min: 0, max: 100, scaled: 1 });
    adapter.setCompletion('completed', 'passed');
    now += 90_000;
    adapter.terminate();
    expect(lms.data).toMatchObject({
      'cmi.score.raw': '100',
      'cmi.score.scaled': '1',
      'cmi.completion_status': 'completed',
      'cmi.success_status': 'passed',
      'cmi.exit': 'normal',
      'cmi.session_time': 'PT1M30S',
    });
  });

  it('keeps a failed attempt resumable', () => {
    const lms = fakeLms();
    const adapter = new Scorm2004Adapter(lms.api);
    adapter.initialize();
    adapter.setCompletion('completed', 'failed');
    adapter.terminate();
    expect(lms.data['cmi.exit']).toBe('suspend');
  });

  it('terminates exactly once and ignores calls afterwards', () => {
    const lms = fakeLms();
    const adapter = new Scorm2004Adapter(lms.api);
    adapter.initialize();
    adapter.terminate();
    adapter.terminate();
    adapter.commit();
    adapter.setResume('late');
    expect(lms.calls.filter((call) => call === 'Terminate')).toHaveLength(1);
    expect(lms.data['cmi.suspend_data']).toBeUndefined();
  });

  it('keeps going without an LMS and says why', () => {
    const adapter = new Scorm2004Adapter(null);
    expect(adapter.initialize()).toEqual({
      connected: false,
      entry: 'unknown',
      learnerLanguage: null,
    });
    adapter.setResume('x');
    adapter.terminate();
    expect(adapter.getResume()).toBeNull();
    expect(adapter.errors[0]).toMatch(/No SCORM 2004 LMS was found/);
  });

  it('records the error text the LMS gives when a call fails', () => {
    const lms = fakeLms();
    const adapter = new Scorm2004Adapter(lms.api);
    adapter.initialize();
    lms.failNext('401');
    adapter.setResume('data');
    expect(adapter.errors.at(-1)).toMatch(/LMS error 401 \(Data Model Element Not Implemented\)/);
  });
});

describe('findScorm2004Api', () => {
  it('finds the API on a parent frame or the opener', () => {
    const api = fakeLms().api;
    const top = { API_1484_11: api } as unknown as Window & { parent: Window };
    top.parent = top;
    const child = { parent: top } as unknown as Window;
    expect(findScorm2004Api(child)).toBe(api);
    const popup = { opener: child } as unknown as Window & { parent: Window };
    popup.parent = popup;
    expect(findScorm2004Api(popup)).toBe(api);
  });

  it('returns null when there is no LMS', () => {
    const alone = {} as Window & { parent: Window };
    alone.parent = alone;
    expect(findScorm2004Api(alone)).toBeNull();
  });
});

describe('MockAdapter', () => {
  it('logs every call and tracks the suspend data size', () => {
    const seen: string[] = [];
    const mock = new MockAdapter({ learnerLanguage: 'ar' }, (call) => seen.push(call.method));
    expect(mock.initialize().learnerLanguage).toBe('ar');
    mock.setResume('abc');
    mock.terminate();
    mock.terminate();
    expect(seen).toEqual(['initialize', 'setResume', 'terminate']);
    expect(mock.suspendDataSize).toBe(3);
  });
});
