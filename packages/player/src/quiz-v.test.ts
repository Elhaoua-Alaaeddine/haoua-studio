import type { Course, Question, Slide } from '@haoua/course-format';
import { type Interaction, MockAdapter } from '@haoua/lms';
import { compressToEncodedURIComponent } from 'lz-string';
import { afterEach, describe, expect, it } from 'vitest';
import { Player } from './player';
import { quizCourse } from './quiz-course';
import { decodeResume, encodeResume } from './runtime/resume';
import { variableValue } from './runtime/state';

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

/**
 * Two quizzes: the quiz course's question and result slide, then a copy of both. Each result
 * slide scores the question before it; the last reports to the LMS unless the course says.
 */
function twoQuizzes(reported?: string): Course {
  const course = quizCourse();
  const [intro, question, result] = course.slides as [Slide, Slide, Slide];
  const second = (slide: Slide, id: string): Slide =>
    JSON.parse(JSON.stringify(slide).replaceAll(slide.id, id).replaceAll('Q01', 'Q02'));
  course.slides = [
    intro,
    question,
    result,
    second(question, 'question0002'),
    second(result, 'result000002'),
  ];
  if (reported) course.settings.quiz.reportedResultId = reported;
  return course;
}

function answer(player: Player, root: HTMLElement, slide: number, choiceId: string) {
  player.goToSlide(slide);
  root.querySelector<HTMLInputElement>(`.haoua-choice input[value="${choiceId}"]`)?.click();
  root.querySelector<HTMLButtonElement>('.haoua-submit')?.click();
}

const scores = (lms: MockAdapter) =>
  lms.calls.filter((call) => call.method === 'setScore').map((call) => call.args[0]);

describe('several result slides', () => {
  it('each score their own questions; only the last reports to the LMS', () => {
    const lms = new MockAdapter();
    const { player, root } = mount(twoQuizzes(), lms);
    answer(player, root, 1, 'choiceB00001');
    player.goToSlide(2);
    expect(player.snapshot.quiz.results.result000001).toEqual({ score: 100, passed: true });
    expect(player.snapshot.visibleLayers).toEqual(['passed000001']);
    expect(scores(lms)).toEqual([]);

    answer(player, root, 3, 'choiceA00001');
    player.goToSlide(4);
    expect(player.snapshot.quiz.results.result000002).toEqual({ score: 0, passed: false });
    expect(scores(lms)).toEqual([{ raw: 0, min: 0, max: 100, scaled: 0 }]);
    expect(lms.calls.filter((c) => c.method === 'setCompletion').at(-1)?.args).toEqual([
      'completed',
      'failed',
    ]);
  });

  it('report the one the course chose', () => {
    const lms = new MockAdapter();
    const { player, root } = mount(twoQuizzes('result000001'), lms);
    answer(player, root, 1, 'choiceB00001');
    player.goToSlide(2);
    expect(scores(lms)).toEqual([{ raw: 100, min: 0, max: 100, scaled: 1 }]);
    player.goToSlide(4);
    expect(scores(lms)).toHaveLength(1);
  });

  it('show their own score in the Score variable', () => {
    const course = twoQuizzes();
    const { player, root } = mount(course);
    const score = () => variableValue(course, player.snapshot, 'builtin.score');
    answer(player, root, 1, 'choiceB00001');
    player.goToSlide(2);
    expect(score()).toBe(100);
    player.goToSlide(4);
    expect(score()).toBe(0);
  });

  it('retry only their own questions, keeping the other result', () => {
    const { player, root } = mount(twoQuizzes());
    answer(player, root, 1, 'choiceB00001');
    player.goToSlide(2);
    answer(player, root, 3, 'choiceA00001');
    player.goToSlide(4);
    player.dispatch({ type: 'click', target: { kind: 'object', objectId: 'retryButton' } });
    expect(player.currentSlideIndex).toBe(3);
    expect(Object.keys(player.snapshot.quiz.answers)).toEqual(['question0001']);
    expect(Object.keys(player.snapshot.quiz.results)).toEqual(['result000001']);
  });

  it('keep each result for resume, and read a result saved before stage V', () => {
    const course = twoQuizzes();
    const { player, root } = mount(course);
    answer(player, root, 1, 'choiceB00001');
    player.goToSlide(2);
    const back = decodeResume(course, encodeResume(course, player.snapshot));
    expect(back?.quiz.results).toEqual({ result000001: { score: 100, passed: true } });
    // Before stage V there was one result: it belongs to the result slide that reports.
    const old = `H1${compressToEncodedURIComponent(
      JSON.stringify({
        l: 'en',
        s: 'result000001',
        v: ['slide0000001', 'question0001', 'result000001'],
        ly: [],
        vars: {},
        q: {
          sel: { question0001: 'choiceB00001' },
          ans: { question0001: ['choiceB00001', 1] },
          sc: 80,
          ps: 1,
        },
      }),
    )}`;
    const read = decodeResume(course, old);
    expect(read?.quiz.results).toEqual({ result000002: { score: 80, passed: true } });
    expect(read?.quiz.answers.question0001).toEqual({ choiceIds: ['choiceB00001'], correct: true });
  });
});

/** The quiz course with a Review quiz button on its result slide. */
function reviewCourse(showAnswers?: boolean): Course {
  const course = quizCourse();
  const result = course.slides[2] as Slide;
  result.base.triggers.push({
    id: 'review',
    enabled: true,
    event: { type: 'click', target: { kind: 'object', objectId: 'reviewButton' } },
    conditions: [],
    actions: [{ type: 'reviewQuiz' }],
  });
  if (showAnswers !== undefined) course.settings.quiz.reviewShowsAnswers = showAnswers;
  return course;
}

const review = (player: Player) =>
  player.dispatch({ type: 'click', target: { kind: 'object', objectId: 'reviewButton' } });
const choiceResult = (root: HTMLElement, id: string) =>
  root.querySelector<HTMLElement>(`.haoua-choice:has(input[value="${id}"])`)?.dataset.result;

describe('quiz review', () => {
  it('goes through the questions with the answers locked, then back to the results', () => {
    const { player, root, box } = mount(reviewCourse());
    answer(player, root, 1, 'choiceB00001');
    player.goToSlide(2);
    review(player);
    expect(player.currentSlideIndex).toBe(1);
    const banner = root.querySelector<HTMLElement>('.haoua-review');
    expect(banner?.getAttribute('role')).toBe('status');
    expect(banner?.textContent).toBe('You answered this question correctly.');
    expect(box('choiceB00001')?.checked).toBe(true);
    expect(box('choiceA00001')?.disabled).toBe(true);
    expect(choiceResult(root, 'choiceB00001')).toBe('correct');
    // No feedback layer and no Submit: the slide's triggers don't run in review.
    expect(player.snapshot.visibleLayers).toEqual([]);
    expect(player.hasButton('submit')).toBe(false);
    expect(player.canPress('previous')).toBe(false);
    player.press('next');
    expect(player.currentSlideIndex).toBe(2);
    expect(player.snapshot.review).toBeNull();
    expect(root.querySelector('.haoua-review')).toBeNull();
  });

  it('marks the right answer the learner missed, unless the course says not to', () => {
    const shown = mount(reviewCourse());
    answer(shown.player, shown.root, 1, 'choiceA00001');
    shown.player.goToSlide(2);
    review(shown.player);
    expect(shown.root.querySelector('.haoua-review')?.textContent).toBe(
      'Your answer to this question was incorrect.',
    );
    expect(choiceResult(shown.root, 'choiceA00001')).toBe('incorrect');
    expect(choiceResult(shown.root, 'choiceB00001')).toBe('right');

    const hidden = mount(reviewCourse(false));
    answer(hidden.player, hidden.root, 1, 'choiceA00001');
    hidden.player.goToSlide(2);
    review(hidden.player);
    expect(choiceResult(hidden.root, 'choiceA00001')).toBe('incorrect');
    expect(choiceResult(hidden.root, 'choiceB00001')).toBeUndefined();
  });

  it('says so for a question the learner didn’t answer, and ends when they leave', () => {
    const { player, root } = mount(reviewCourse());
    player.goToSlide(2);
    review(player);
    expect(root.querySelector('.haoua-review')?.textContent).toBe(
      'You didn’t answer this question.',
    );
    player.goToSlide(0);
    expect(player.snapshot.review).toBeNull();
  });

  it('shows in the learner’s language', () => {
    const { player, root } = mount(reviewCourse());
    answer(player, root, 1, 'choiceB00001');
    player.goToSlide(2);
    review(player);
    player.setLanguage('ar');
    expect(root.querySelector('.haoua-review')?.textContent).toBe(
      'أجبت عن هذا السؤال إجابة صحيحة.',
    );
  });
});
