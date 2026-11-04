import { type Interaction, MockAdapter, type MockCall } from '@haoua/lms';
import { describe, expect, it } from 'vitest';
import { describeCall, elapsed } from './describe-call';

const call = (method: string, ...args: unknown[]): MockCall => ({ method, args, at: 0 });

describe('the preview log', () => {
  it('says what each LMS call reports, in words', () => {
    expect(describeCall(call('initialize'))).toBe('Session started');
    expect(describeCall(call('setResume', 4120))).toBe('Resume data saved: 4,120 characters');
    expect(describeCall(call('setScore', { raw: 80, min: 0, max: 100, scaled: 0.8 }))).toBe(
      'Score: 80 of 100',
    );
    expect(describeCall(call('setCompletion', 'completed', 'passed'))).toBe(
      'Status: completed, passed',
    );
    expect(describeCall(call('commit'))).toBe('Saved to the LMS');
    expect(describeCall(call('terminate'))).toBe('Session ended');
    expect(describeCall(call('somethingNew'))).toBe('somethingNew');
  });

  it('shows answers by their reporting IDs, never the choice text', () => {
    const answer: Interaction = {
      id: 'Q01',
      type: 'choice',
      learnerResponse: ['Q01_A', 'Q01_C'],
      correctResponses: [['Q01_A', 'Q01_C']],
      responseIndexes: [0, 2],
      correctIndexes: [[0, 2]],
      result: 'correct',
      description: 'أي رسالة هي رسالة تصيّد؟',
      language: 'ar',
      timestamp: new Date(0),
      latencyMs: 4000,
      weighting: 1,
    };
    expect(describeCall(call('recordInteraction', answer))).toBe(
      'Answer to Q01: Q01_A, Q01_C, correct (in Arabic)',
    );
  });

  it('gets the resume data and any problem with it right after each save', () => {
    const seen: Array<{ resume: string | null; errors: number }> = [];
    const lms: MockAdapter = new MockAdapter({ limit: 10 }, () =>
      seen.push({ resume: lms.resume, errors: lms.errors.length }),
    );
    lms.setResume('H1short');
    lms.setResume('H1much-too-long');
    expect(seen).toEqual([
      { resume: 'H1short', errors: 0 },
      { resume: 'H1much-too-long', errors: 1 },
    ]);
  });

  it('times calls from the start of the run', () => {
    expect(elapsed(12_400, 0)).toBe('12.4 s');
    expect(elapsed(5, 10)).toBe('0.0 s');
  });
});
