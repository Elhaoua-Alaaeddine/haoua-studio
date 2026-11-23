import type { Course } from '@haoua/course-format';
import { MockAdapter, type MockCall } from '@haoua/lms';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import sample from '../../schema/src/__golden__/sample-course.json';
import { Player } from './player';
import { quizCourse } from './quiz-course';

// Stage 4A (ADR 0039): the tracking layer must leave SCORM exactly as it was. These snapshots
// were taken before the layer existed: every call the player makes to a SCORM adapter, with
// its arguments, for the sample course and the quiz course played through. A change here is a
// change to what SCORM LMSs receive.

const mounted: Player[] = [];
beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-11-23T09:00:00Z') });
});
afterEach(() => {
  for (const player of mounted.splice(0)) player.destroy();
  vi.useRealTimers();
});

function mount(course: Course, lms: MockAdapter) {
  const root = document.createElement('div');
  document.body.append(root);
  const player = new Player(root, structuredClone(course), { lms });
  mounted.push(player);
  return { root, player };
}

/** The calls, with times taken out: they depend on the clock, not on what was reported. */
function calls(lms: MockAdapter): Array<[string, ...unknown[]]> {
  return lms.calls.map((call: MockCall) => [
    call.method,
    ...call.args.map((arg) =>
      arg && typeof arg === 'object' && 'timestamp' in arg
        ? { ...(arg as object), timestamp: 'time', latencyMs: 'latency' }
        : arg,
    ),
  ]);
}

describe('SCORM calls, unchanged by the tracking layer', () => {
  it('the sample course, played to its result in English and Arabic', () => {
    const lms = new MockAdapter();
    const { root, player } = mount(sample as unknown as Course, lms);
    for (let index = 1; index < player.course.slides.length; index++) {
      player.goToSlide(index);
      vi.advanceTimersByTime(1500);
      if (player.course.slides[index]?.question) {
        const first = root.querySelector<HTMLInputElement>('.haoua-choice input');
        first?.click();
        root.querySelector<HTMLElement>('.haoua-submit')?.click();
        player.setLanguage('ar');
      }
    }
    player.destroy();
    expect(calls(lms)).toMatchSnapshot();
  });

  it('the quiz course: a wrong answer, a retry, then a pass', () => {
    const lms = new MockAdapter();
    const { root, player } = mount(quizCourse(), lms);
    const answer = (choiceId: string) => {
      root.querySelector<HTMLInputElement>(`.haoua-choice input[value="${choiceId}"]`)?.click();
      root.querySelector<HTMLElement>('.haoua-submit')?.click();
    };
    player.goToSlide(1);
    answer('choiceC00001');
    vi.advanceTimersByTime(2000);
    player.goToSlide(2);
    player.dispatch({ type: 'click', target: { kind: 'object', objectId: 'retryButton' } });
    answer('choiceB00001');
    vi.advanceTimersByTime(2000);
    player.goToSlide(2);
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pagehide'));
    expect(calls(lms)).toMatchSnapshot();
  });

  it('a returning learner whom the LMS holds as passed', () => {
    const first = new MockAdapter();
    const { player } = mount(quizCourse(), first);
    player.goToSlide(1);
    const saved = first.resume;
    player.destroy();
    const lms = new MockAdapter({
      resume: saved,
      held: { completed: true, passed: true, score: 100 },
    });
    const again = mount(quizCourse(), lms);
    again.player.goToSlide(2);
    again.player.destroy();
    expect(calls(lms)).toMatchSnapshot();
  });
});
