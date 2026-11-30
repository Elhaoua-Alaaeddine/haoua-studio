import { describe, expect, it } from 'vitest';
import type { Interaction } from './adapter';
import { matchLanguage } from './adapter';
import { MockAdapter } from './mock';
import { findScorm12Api, Scorm12Adapter, type Scorm12Api } from './scorm12';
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
  learnerResponse: ['Q01_C'],
  correctResponses: [['Q01_C']],
  responseIndexes: [2],
  correctIndexes: [[2]],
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
    expect(result).toEqual({
      connected: true,
      entry: 'resume',
      learnerLanguage: 'ar',
      held: { completed: false, passed: false, score: null },
    });
    expect(lms.data['cmi.exit']).toBe('suspend');
  });

  it('reads what the LMS already holds, and still exits with suspend (decision 30)', () => {
    const lms = fakeLms({
      'cmi.completion_status': 'completed',
      'cmi.success_status': 'passed',
      'cmi.score.raw': '80',
    });
    const adapter = new Scorm2004Adapter(lms.api);
    expect(adapter.initialize().held).toEqual({ completed: true, passed: true, score: 80 });
    adapter.terminate();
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

  it('records multiple response with the choices separated by [,] (stage V)', () => {
    const lms = fakeLms();
    const adapter = new Scorm2004Adapter(lms.api);
    adapter.initialize();
    adapter.recordInteraction({
      ...ANSWER,
      learnerResponse: ['Q01_A', 'Q01_C'],
      correctResponses: [['Q01_A', 'Q01_C', 'Q01_D']],
      responseIndexes: [0, 2],
      correctIndexes: [[0, 2, 3]],
      result: 'incorrect',
    });
    // A graded slide where nothing held, with "any of these" right answers.
    adapter.recordInteraction({
      ...ANSWER,
      id: 'Q02',
      learnerResponse: [],
      correctResponses: [['Q02_1'], ['Q02_2']],
      responseIndexes: [],
      correctIndexes: [[0], [1]],
      result: 'incorrect',
    });
    expect(lms.data).toMatchObject({
      'cmi.interactions.0.learner_response': 'Q01_A[,]Q01_C',
      'cmi.interactions.0.correct_responses.0.pattern': 'Q01_A[,]Q01_C[,]Q01_D',
      'cmi.interactions.1.correct_responses.0.pattern': 'Q02_1',
      'cmi.interactions.1.correct_responses.1.pattern': 'Q02_2',
    });
    expect(lms.data['cmi.interactions.1.learner_response']).toBeUndefined();
  });

  it('keeps descriptions within 250 characters, tag included', () => {
    const lms = fakeLms();
    const adapter = new Scorm2004Adapter(lms.api);
    adapter.initialize();
    adapter.recordInteraction({ ...ANSWER, description: 'س'.repeat(400) });
    expect(lms.data['cmi.interactions.0.description']?.length).toBe(250);
  });

  it('reports score and Passed/Failed, and exits with suspend even after a pass', () => {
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
      'cmi.exit': 'suspend',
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
      held: { completed: false, passed: false, score: null },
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

/** A minimal SCORM 1.2 LMS that records what the course sends. */
function fakeLms12(initial: Record<string, string> = {}) {
  const data: Record<string, string> = { 'cmi.interactions._count': '0', ...initial };
  const calls: string[] = [];
  const api: Scorm12Api = {
    LMSInitialize: () => {
      calls.push('LMSInitialize');
      return 'true';
    },
    LMSFinish: () => {
      calls.push('LMSFinish');
      return 'true';
    },
    LMSCommit: () => {
      calls.push('LMSCommit');
      return 'true';
    },
    LMSGetValue: (element) => data[element] ?? '',
    LMSSetValue: (element, value) => {
      data[element] = value;
      const match = /^cmi\.interactions\.(\d+)\.id$/.exec(element);
      if (match) data['cmi.interactions._count'] = String(Number(match[1]) + 1);
      return 'true';
    },
    LMSGetLastError: () => '0',
    LMSGetErrorString: () => '',
  };
  return { api, data, calls };
}

describe('Scorm12Adapter', () => {
  it('starts the session, reads the language and what the attempt holds', () => {
    const lms = fakeLms12({
      'cmi.core.entry': 'resume',
      'cmi.student_preference.language': 'ar',
      'cmi.core.lesson_status': 'failed',
      'cmi.core.score.raw': '40',
    });
    const result = new Scorm12Adapter(lms.api).initialize();
    expect(result).toEqual({
      connected: true,
      entry: 'resume',
      learnerLanguage: 'ar',
      held: { completed: true, passed: false, score: 40 },
    });
    expect(lms.data['cmi.core.exit']).toBe('suspend');
  });

  it('reports the status as one field, the score without scaled, and suspends after a pass too', () => {
    const lms = fakeLms12();
    const adapter = new Scorm12Adapter(lms.api, () => 0);
    adapter.initialize();
    adapter.setCompletion('incomplete', 'unknown');
    expect(lms.data['cmi.core.lesson_status']).toBe('incomplete');
    adapter.setScore({ raw: 80, min: 0, max: 100, scaled: 0.8 });
    adapter.setCompletion('completed', 'passed');
    adapter.terminate();
    expect(lms.data).toMatchObject({
      'cmi.core.lesson_status': 'passed',
      'cmi.core.score.raw': '80',
      'cmi.core.score.max': '100',
      'cmi.core.exit': 'suspend',
      'cmi.core.session_time': '0000:00:00.00',
    });
    expect(lms.calls).toEqual(['LMSInitialize', 'LMSCommit', 'LMSFinish']);
  });

  it('records answers in the 1.2 formats: letters, t and f, correct or wrong', () => {
    const lms = fakeLms12();
    const adapter = new Scorm12Adapter(lms.api);
    adapter.initialize();
    adapter.recordInteraction({
      ...ANSWER,
      result: 'incorrect',
      learnerResponse: ['Q01_B'],
      responseIndexes: [1],
    });
    adapter.recordInteraction({
      ...ANSWER,
      id: 'Q02',
      type: 'true-false',
      learnerResponse: ['false'],
      correctResponses: [['true']],
      result: 'incorrect',
    });
    // Multiple response (stage V): letters separated by commas.
    adapter.recordInteraction({
      ...ANSWER,
      id: 'Q03',
      learnerResponse: ['Q03_A', 'Q03_C'],
      correctResponses: [['Q03_A', 'Q03_C']],
      responseIndexes: [0, 2],
      correctIndexes: [[0, 2]],
    });
    expect(lms.data).toMatchObject({
      'cmi.interactions.0.id': 'Q01',
      'cmi.interactions.0.type': 'choice',
      'cmi.interactions.0.student_response': 'b',
      'cmi.interactions.0.correct_responses.0.pattern': 'c',
      'cmi.interactions.0.result': 'wrong',
      'cmi.interactions.0.latency': '0000:00:12.30',
      'cmi.interactions.1.student_response': 'f',
      'cmi.interactions.1.correct_responses.0.pattern': 't',
      'cmi.interactions.2.student_response': 'a,c',
      'cmi.interactions.2.correct_responses.0.pattern': 'a,c',
      'cmi.interactions.2.result': 'correct',
    });
    expect(lms.data['cmi.interactions.0.time']).toMatch(/^\d\d:\d\d:\d\d$/);
    // SCORM 1.2 has no description; nothing is invented for it.
    expect(Object.keys(lms.data).some((key) => key.endsWith('.description'))).toBe(false);
  });

  it('warns when resume data is over the 4096 characters SCORM 1.2 keeps', () => {
    const lms = fakeLms12();
    const adapter = new Scorm12Adapter(lms.api);
    adapter.initialize();
    adapter.setResume('H1'.padEnd(4097, 'x'));
    expect(adapter.errors[0]).toMatch(/4097 characters; SCORM 1.2 keeps 4096/);
  });

  it('finds the API named API, not the 2004 one', () => {
    const lms = fakeLms12();
    const top = { API: lms.api } as unknown as Window;
    const frame = { parent: top } as unknown as Window;
    Object.assign(top, { parent: top });
    expect(findScorm12Api(frame)).toBe(lms.api);
    expect(findScorm12Api({ parent: null } as unknown as Window)).toBeNull();
  });
});

describe('the new kinds of question (Phase 5)', () => {
  const MATCHING: Interaction = {
    ...ANSWER,
    id: 'Q05',
    type: 'matching',
    learnerResponse: ['Q05_A.Q05_2', 'Q05_B.Q05_1'],
    correctResponses: [['Q05_A.Q05_1', 'Q05_B.Q05_2']],
    responseIndexes: [],
    correctIndexes: [],
    responsePairs: [
      [0, 1],
      [1, 0],
    ],
    correctPairs: [
      [0, 0],
      [1, 1],
    ],
    result: 'incorrect',
  };
  const SEQUENCE: Interaction = {
    ...ANSWER,
    id: 'Q06',
    type: 'sequencing',
    learnerResponse: ['Q06_B', 'Q06_A', 'Q06_C'],
    correctResponses: [['Q06_A', 'Q06_B', 'Q06_C']],
    responseIndexes: [1, 0, 2],
    correctIndexes: [[0, 1, 2]],
    result: 'incorrect',
  };
  const TYPED: Interaction = {
    ...ANSWER,
    id: 'Q07',
    type: 'fill-in',
    learnerResponse: ['التصيد'.repeat(60)],
    correctResponses: [['التصيّد الاحتيالي']],
    responseIndexes: [],
    correctIndexes: [],
    patternLanguage: 'ar',
  };
  const NUMBER: Interaction = {
    ...ANSWER,
    id: 'Q08',
    type: 'numeric',
    learnerResponse: ['10'],
    correctResponses: [['9.5', '10.5']],
    responseIndexes: [],
    correctIndexes: [],
  };

  it('report in SCORM 2004: pairs with [.], orders with [,], typed words cut to 250, ranges with [:]', () => {
    const lms = fakeLms();
    const adapter = new Scorm2004Adapter(lms.api);
    adapter.initialize();
    for (const interaction of [MATCHING, SEQUENCE, TYPED, NUMBER]) {
      adapter.recordInteraction(interaction);
    }
    expect(lms.data).toMatchObject({
      'cmi.interactions.0.type': 'matching',
      'cmi.interactions.0.learner_response': 'Q05_A[.]Q05_2[,]Q05_B[.]Q05_1',
      'cmi.interactions.0.correct_responses.0.pattern': 'Q05_A[.]Q05_1[,]Q05_B[.]Q05_2',
      'cmi.interactions.1.type': 'sequencing',
      'cmi.interactions.1.learner_response': 'Q06_B[,]Q06_A[,]Q06_C',
      'cmi.interactions.2.type': 'fill-in',
      'cmi.interactions.2.correct_responses.0.pattern':
        '{case_matters=false}{lang=ar}التصيّد الاحتيالي',
      'cmi.interactions.3.type': 'numeric',
      'cmi.interactions.3.learner_response': '10',
      'cmi.interactions.3.correct_responses.0.pattern': '9.5[:]10.5',
    });
    const typed = lms.data['cmi.interactions.2.learner_response'] ?? '';
    expect(typed.startsWith('{lang=ar}التصيد')).toBe(true);
    expect(typed.length).toBe(250);
  });

  it('report in SCORM 1.2: single characters, typed words cut to 255, a range without a pattern', () => {
    const lms = fakeLms12();
    const adapter = new Scorm12Adapter(lms.api);
    adapter.initialize();
    for (const interaction of [MATCHING, SEQUENCE, TYPED, NUMBER]) {
      adapter.recordInteraction(interaction);
    }
    expect(lms.data).toMatchObject({
      'cmi.interactions.0.type': 'matching',
      'cmi.interactions.0.student_response': 'a.2,b.1',
      'cmi.interactions.0.correct_responses.0.pattern': 'a.1,b.2',
      'cmi.interactions.1.student_response': 'b,a,c',
      'cmi.interactions.1.correct_responses.0.pattern': 'a,b,c',
      'cmi.interactions.2.correct_responses.0.pattern': 'التصيّد الاحتيالي',
      'cmi.interactions.3.student_response': '10',
    });
    expect(lms.data['cmi.interactions.2.student_response']).toHaveLength(255);
    expect(lms.data['cmi.interactions.3.correct_responses.0.pattern']).toBeUndefined();
  });
});
