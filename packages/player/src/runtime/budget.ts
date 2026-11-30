import { type Course, flowSlides } from '@haoua/course-format';
import { makeDraws, playedCourse } from './draw';
import { EMPTY_QUIZ, type QuizState } from './quiz';
import { encodeResume } from './resume';
import { initialState, type PlayerState } from './state';

// The check before publishing (30 Nov follow-up): how big a course's resume data can get, so
// Publish can warn before an LMS's limit (SCORM 1.2 keeps 4,096 characters) has to leave
// something out.

/** 250 characters of Arabic that hardly compress: a full-length typed answer. */
function longAnswer(seed: number): string {
  const letters = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي';
  let text = '';
  let state = seed;
  while (text.length < 250) {
    state = (state * 1103515245 + 12345) % 2 ** 31;
    text += state % 7 === 0 ? ' ' : letters[state % letters.length];
  }
  return text;
}

/**
 * The resume data of a learner who has done everything: every slide seen and played through,
 * every layer of the last slide open, every object visited, every question answered (typed
 * answers at full length, in Arabic), every result in, every try used, every clock started.
 */
export function fullestResume(authored: Course): PlayerState {
  const draws = makeDraws(authored, {}, () => 0);
  const course = playedCourse(authored, draws);
  const slides = flowSlides(course);
  const last = slides.at(-1);
  const state = initialState(course, { language: 'ar' });
  const quiz: QuizState = { ...EMPTY_QUIZ, draws };
  slides.forEach((slide, n) => {
    const question = slide.question;
    if (!question) return;
    const ids = question.choices.map((choice) => choice.id);
    const reversed = [...ids].reverse();
    switch (question.type) {
      case 'dragDrop':
      case 'matching': {
        const target = question.targets?.at(-1)?.id;
        const placed = Object.fromEntries(target ? ids.map((id) => [id, target]) : []);
        quiz.placed[slide.id] = placed;
        quiz.answers[slide.id] = { choiceIds: [], correct: false, placed };
        break;
      }
      case 'sequence':
        quiz.order[slide.id] = reversed;
        quiz.answers[slide.id] = { choiceIds: reversed, correct: false };
        break;
      case 'textEntry':
      case 'numeric': {
        const text = question.type === 'numeric' ? '-123456.789' : longAnswer(n + 1);
        quiz.typed[slide.id] = text;
        quiz.answers[slide.id] = { choiceIds: [], correct: false, text };
        break;
      }
      default:
        if (question.shuffle) quiz.order[slide.id] = reversed;
        quiz.selected[slide.id] = question.type === 'multipleResponse' ? ids : ids.slice(0, 1);
        quiz.answers[slide.id] = { choiceIds: quiz.selected[slide.id] ?? [], correct: false };
    }
  });
  for (const slide of slides) {
    const result = slide.result;
    if (!result) continue;
    quiz.results[slide.id] = { score: 100, passed: true };
    quiz.tries[slide.id] = result.attempts ?? 9;
    if (result.timeLimit) quiz.clocks[slide.id] = { usedMs: result.timeLimit.minutes * 60_000 };
  }
  return {
    ...state,
    slideIndex: Math.max(0, slides.length - 1),
    visited: slides.map((slide) => slide.id),
    played: slides.map((slide) => slide.id),
    visibleLayers: last?.layers.map((layer) => layer.id) ?? [],
    variables: Object.fromEntries(
      course.variables.map((variable) => [
        variable.id,
        variable.type === 'number' ? 123_456 : variable.type === 'boolean' ? true : 'نص قصير',
      ]),
    ),
    objectStates: Object.fromEntries(
      slides.flatMap((slide) =>
        [slide.base, ...slide.layers].flatMap((layer) =>
          layer.objects.map((object) => [object.id, 'visited' as const]),
        ),
      ),
    ),
    captions: true,
    musicMuted: true,
    quiz,
  };
}

/** How long the fullest resume data is, before anything would be left out. */
export function resumeBudget(authored: Course): number {
  return encodeResume(authored, fullestResume(authored)).length;
}
