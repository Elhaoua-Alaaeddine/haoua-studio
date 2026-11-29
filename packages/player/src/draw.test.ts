import type { Course } from '@haoua/course-format';
import { type Interaction, MockAdapter } from '@haoua/lms';
import { afterEach, describe, expect, it } from 'vitest';
import { Player } from './player';
import { bankCourse } from './quiz-course';
import { keptDraws, makeDraws, playedCourse, startingSlide } from './runtime/draw';
import { decodeResume, encodeResume } from './runtime/resume';

// Question banks with a random draw (Phase 5, stage 5B1, ADR 0041).

/** A fixed sequence of "random" numbers, repeating. */
function sequence(...values: number[]) {
  let i = 0;
  return () => values[i++ % values.length] as number;
}

const BANK = ['bankq1000000', 'bankq1100000', 'bankq1200000'];

describe('drawing questions', () => {
  it('draws the count asked from the bank, in the bank’s order unless it shuffles', () => {
    const course = bankCourse();
    // 0.99 picks the last remaining question each time: Q12, then Q10, asked in bank order.
    const draws = makeDraws(course, {}, sequence(0.99));
    expect(draws).toEqual({ draw00000001: [BANK[0], BANK[2]] });
    const draw = course.slides[1]?.draw;
    if (draw) draw.shuffle = true;
    expect(makeDraws(course, {}, sequence(0.99))).toEqual({ draw00000001: [BANK[0], BANK[2]] });
    expect(makeDraws(course, {}, sequence(0.99, 0.99, 0))).toEqual({
      draw00000001: [BANK[2], BANK[0]],
    });
  });

  it('draws all of a bank when no count is given, and keeps a draw already made', () => {
    const course = bankCourse();
    const part = course.slides[1]?.draw?.from[0];
    if (part) part.count = null;
    expect(makeDraws(course, {}, sequence(0))).toEqual({ draw00000001: BANK });
    const made = { draw00000001: [BANK[0] as string] };
    expect(makeDraws(course, made, sequence(0))).toBe(made);
  });

  it('never asks a question twice, also from two draws on the same bank', () => {
    const course = bankCourse();
    const second = { ...(course.slides[1] as Course['slides'][number]), id: 'draw00000002' };
    course.slides.splice(2, 0, second);
    const draws = makeDraws(course, {}, sequence(0));
    expect(draws.draw00000001).toEqual([BANK[0], BANK[1]]);
    expect(draws.draw00000002).toEqual([BANK[2]]);
  });

  it('plays the drawn questions in the draw slide’s place, with no bank slides', () => {
    const course = bankCourse();
    const played = playedCourse(course, { draw00000001: [BANK[2] as string, BANK[0] as string] });
    expect(played.slides.map((slide) => slide.id)).toEqual([
      'slide0000001',
      'draw00000001-1',
      'draw00000001-2',
      'result000001',
    ]);
    expect(played.slides[1]?.question?.reportingId).toBe('Q12');
    expect(played.slides[1]?.bankId).toBeUndefined();
    // The same course and draws give the same played course.
    const draws = { draw00000001: [BANK[0] as string] };
    expect(playedCourse(course, draws)).toBe(playedCourse(course, draws));
  });

  it('scores the drawn questions for a result slide that lists the draw', () => {
    const course = bankCourse();
    const result = course.slides[2];
    if (result?.result) result.result.questions = ['draw00000001'];
    const played = playedCourse(course, { draw00000001: [BANK[0] as string, BANK[1] as string] });
    expect(played.slides.at(-1)?.result?.questions).toEqual(['draw00000001-1', 'draw00000001-2']);
  });

  it('keeps a saved draw only while it fits the republished course', () => {
    const course = bankCourse();
    expect(keptDraws(course, { draw00000001: [BANK[0] as string, BANK[2] as string] })).toEqual({
      draw00000001: [BANK[0], BANK[2]],
    });
    expect(keptDraws(course, { draw00000001: [BANK[0] as string, 'gone00000000'] })).toEqual({});
    expect(keptDraws(course, { draw00000001: BANK })).toEqual({});
    expect(keptDraws(course, { draw00000001: [BANK[0] as string, BANK[0] as string] })).toEqual({});
  });

  it('starts a preview from a draw slide at its first question, and from a drawn bank slide', () => {
    const course = bankCourse();
    const draws = { draw00000001: [BANK[1] as string, BANK[2] as string] };
    expect(startingSlide(course, draws, 'draw00000001')).toBe('draw00000001-1');
    expect(startingSlide(course, draws, BANK[2] as string)).toBe('draw00000001-2');
    expect(startingSlide(course, draws, 'result000001')).toBe('result000001');
  });
});

const mounted: Player[] = [];
afterEach(() => {
  for (const player of mounted.splice(0)) player.destroy();
});

function mount(course: Course, lms: MockAdapter, random = sequence(0)) {
  const root = document.createElement('div');
  document.body.append(root);
  const player = new Player(root, course, { lms, random });
  mounted.push(player);
  const answer = (choiceId: string) => {
    root.querySelector<HTMLInputElement>(`.haoua-choice input[value="${choiceId}"]`)?.click();
    root.querySelector<HTMLElement>('.haoua-submit')?.click();
  };
  return { root, player, answer };
}

function interactions(lms: MockAdapter): Interaction[] {
  return lms.calls
    .filter((call) => call.method === 'recordInteraction')
    .map((call) => call.args[0] as Interaction);
}

describe('a draw as the learner plays it', () => {
  it('asks the drawn questions only, reports them by their own IDs, and scores over them', () => {
    const lms = new MockAdapter();
    const { player, answer } = mount(bankCourse(), lms);
    expect(player.course.slides).toHaveLength(4);
    player.goToSlide(1);
    answer('choiceB01000');
    player.goToSlide(2);
    answer('choiceA01100');
    player.goToSlide(3);
    expect(interactions(lms).map((i) => [i.id, i.result])).toEqual([
      ['Q10', 'correct'],
      ['Q11', 'incorrect'],
    ]);
    expect(lms.calls.find((call) => call.method === 'setScore')?.args[0]).toMatchObject({
      raw: 50,
    });
  });

  it('keeps the draw through a language switch and a resume, and draws again for a retry', () => {
    const lms = new MockAdapter();
    const course = bankCourse();
    course.settings.player.resumePrompt = false;
    const { player, answer } = mount(course, lms);
    player.goToSlide(1);
    answer('choiceA01000');
    player.setLanguage('ar');
    expect(player.snapshot.quiz.draws).toEqual({ draw00000001: [BANK[0], BANK[1]] });

    const saved = encodeResume(course, player.snapshot);
    expect(decodeResume(course, saved)?.quiz.draws).toEqual({
      draw00000001: [BANK[0], BANK[1]],
    });
    const again = mount(course, new MockAdapter({ resume: saved }), sequence(0.99));
    expect(again.player.currentSlideIndex).toBe(1);
    expect(again.player.course.slides[1]?.question?.reportingId).toBe('Q10');
    expect(again.player.snapshot.quiz.answers['draw00000001-1']?.correct).toBe(false);

    // A retry draws again: 0.99 picks Q12 and Q10 this time.
    again.player.goToSlide(2);
    again.answer('choiceA01100');
    again.player.goToSlide(3);
    again.player.dispatch({ type: 'click', target: { kind: 'object', objectId: 'retryButton' } });
    expect(again.player.currentSlideIndex).toBe(1);
    expect(again.player.snapshot.quiz.answers).toEqual({});
    expect(again.player.snapshot.quiz.draws).toEqual({ draw00000001: [BANK[0], BANK[2]] });
    expect(again.player.course.slides[2]?.question?.reportingId).toBe('Q12');
  });
});
