import type { Course, Question, Slide } from '@haoua/course-format';
import { type Interaction, MockAdapter } from '@haoua/lms';
import { afterEach, describe, expect, it } from 'vitest';
import { Player } from './player';
import { quizCourse } from './quiz-course';
import { decodeResume, encodeResume } from './runtime/resume';

// Stage V (ADR 0026): multiple response, several result slides, review and graded slides.

const mounted: Player[] = [];
afterEach(() => {
  for (const player of mounted.splice(0)) player.destroy();
});

function mount(course: Course, lms = new MockAdapter()) {
  const root = document.createElement('div');
  document.body.append(root);
  const player = new Player(root, course, { lms, language: 'en' });
  mounted.push(player);
  const box = (choiceId: string) =>
    root.querySelector<HTMLInputElement>(`.haoua-choice input[value="${choiceId}"]`);
  const submit = () => root.querySelector<HTMLButtonElement>('.haoua-submit');
  return { root, player, lms, box, submit };
}

function interactions(lms: MockAdapter): Interaction[] {
  return lms.calls
    .filter((call) => call.method === 'recordInteraction')
    .map((call) => call.args[0] as Interaction);
}

/** The quiz course with its question made multiple response: A and C are right. */
function multipleResponseCourse(): Course {
  const course = quizCourse();
  const slide = course.slides[1] as Slide;
  slide.question = {
    ...(slide.question as Question),
    type: 'multipleResponse',
    correctChoiceId: null,
    correctChoiceIds: ['choiceA00001', 'choiceC00001'],
  };
  return course;
}

describe('multiple response', () => {
  it('shows checkboxes that turn on and off, and Submit once one is ticked', () => {
    const { player, box, submit } = mount(multipleResponseCourse());
    player.goToSlide(1);
    expect(box('choiceA00001')?.type).toBe('checkbox');
    expect(submit()?.disabled).toBe(true);
    box('choiceC00001')?.click();
    box('choiceA00001')?.click();
    expect(submit()?.disabled).toBe(false);
    // Kept in the authored order, whatever order they were ticked in.
    expect(player.snapshot.quiz.selected.question0001).toEqual(['choiceA00001', 'choiceC00001']);
    box('choiceC00001')?.click();
    expect(player.snapshot.quiz.selected.question0001).toEqual(['choiceA00001']);
  });

  it('is right only with every right choice and no other, and reports them all', () => {
    const lms = new MockAdapter();
    const { player, box, submit } = mount(multipleResponseCourse(), lms);
    player.goToSlide(1);
    box('choiceA00001')?.click();
    box('choiceC00001')?.click();
    submit()?.click();
    expect(player.snapshot.visibleLayers).toEqual(['correct00001']);
    expect(box('choiceA00001')?.disabled).toBe(true);
    expect(interactions(lms)[0]).toMatchObject({
      id: 'Q01',
      type: 'choice',
      learnerResponse: ['Q01_A', 'Q01_C'],
      correctResponses: [['Q01_A', 'Q01_C']],
      responseIndexes: [0, 2],
      correctIndexes: [[0, 2]],
      result: 'correct',
    });
  });

  it('counts a partly right answer as wrong', () => {
    const lms = new MockAdapter();
    const { player, box, submit } = mount(multipleResponseCourse(), lms);
    player.goToSlide(1);
    box('choiceA00001')?.click();
    submit()?.click();
    expect(player.snapshot.visibleLayers).toEqual(['incorrect001']);
    expect(interactions(lms)[0]?.result).toBe('incorrect');
  });

  it('keeps the ticked choices and the answer for resume', () => {
    const course = multipleResponseCourse();
    const { player, box, submit } = mount(course);
    player.goToSlide(1);
    box('choiceA00001')?.click();
    box('choiceB00001')?.click();
    const ticked = decodeResume(course, encodeResume(course, player.snapshot));
    expect(ticked?.quiz.selected.question0001).toEqual(['choiceA00001', 'choiceB00001']);
    submit()?.click();
    const answered = decodeResume(course, encodeResume(course, player.snapshot));
    expect(answered?.quiz.answers.question0001).toEqual({
      choiceIds: ['choiceA00001', 'choiceB00001'],
      correct: false,
    });
  });
});
