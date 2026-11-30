import type { Course } from '@haoua/course-format';
import { MockAdapter } from '@haoua/lms';
import { afterEach, describe, expect, it } from 'vitest';
import { Player } from './player';
import { quizCourse } from './quiz-course';
import { decodeResume, encodeResume } from './runtime/resume';
import { textObject } from './test-course';

// Attempt limits on a result slide (Phase 5, stage 5B2, ADR 0041).

const mounted: Player[] = [];
afterEach(() => {
  for (const player of mounted.splice(0)) player.destroy();
});

/** The quiz course with two tries, and a Try again button on its failed layer. */
function twoTries(): Course {
  const course = quizCourse();
  const result = course.slides[2];
  if (result?.result) result.result.attempts = 2;
  const failed = result?.layers.find((layer) => layer.id === 'failed000001');
  failed?.objects.push(textObject('retryButton', 'Try again', 'حاول مجدداً'));
  return course;
}

function mount(course: Course, lms = new MockAdapter()) {
  const root = document.createElement('div');
  document.body.append(root);
  const player = new Player(root, course, { lms, language: 'en' });
  mounted.push(player);
  const fail = () => {
    player.goToSlide(1);
    root.querySelector<HTMLInputElement>('.haoua-choice input[value="choiceA00001"]')?.click();
    root.querySelector<HTMLElement>('.haoua-submit')?.click();
    player.goToSlide(2);
  };
  const retry = () =>
    player.dispatch({ type: 'click', target: { kind: 'object', objectId: 'retryButton' } });
  return { root, player, lms, fail, retry };
}

const completions = (lms: MockAdapter) =>
  lms.calls.filter((call) => call.method === 'setCompletion').map((call) => call.args);

describe('attempt limits', () => {
  it('let the learner try again until the last try, then say no attempts are left', () => {
    const { root, player, lms, fail, retry } = mount(twoTries());
    fail();
    expect(player.snapshot.quiz.tries).toEqual({ result000001: 1 });
    expect(root.querySelector('.haoua-no-attempts')).toBeNull();
    expect(completions(lms).at(-1)).toEqual(['completed', 'failed']);
    retry();
    expect(player.currentSlideIndex).toBe(1);

    fail();
    expect(player.snapshot.quiz.tries).toEqual({ result000001: 2 });
    // The last try: the fail is final, Try again is gone and a line says why.
    expect(completions(lms).at(-1)).toEqual([
      'completed',
      'failed',
      { final: true, timedOut: false },
    ]);
    const line = root.querySelector<HTMLElement>('.haoua-no-attempts');
    expect(line?.textContent).toBe('You have no attempts left.');
    expect(line?.getAttribute('role')).toBe('status');
    expect(root.querySelector<HTMLElement>('[data-object-id="retryButton"]')?.hidden).toBe(true);
    retry();
    expect(player.currentSlideIndex).toBe(2);

    player.setLanguage('ar');
    expect(root.querySelector('.haoua-no-attempts')?.textContent).toBe('لم تَعُد لديك محاولات.');
  });

  it('keep the tries used through a resume, and leave a course without a limit as it was', () => {
    const course = twoTries();
    const { player, fail, retry } = mount(course);
    fail();
    retry();
    const saved = encodeResume(course, player.snapshot);
    expect(decodeResume(course, saved)?.quiz.tries).toEqual({ result000001: 1 });

    const unlimited = quizCourse();
    const other = mount(unlimited);
    other.fail();
    other.retry();
    other.fail();
    other.retry();
    expect(other.player.currentSlideIndex).toBe(1);
    expect(completions(other.lms).every((args) => args.length === 2)).toBe(true);
  });
});
