import type { Course, Slide } from '@haoua/course-format';
import { MockAdapter } from '@haoua/lms';
import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string';
import { afterEach, describe, expect, it } from 'vitest';
import { Player } from './player';
import { bankCourse, quizCourse } from './quiz-course';
import { fingerprints } from './runtime/fingerprint';
import { decodeResume, encodeResume } from './runtime/resume';
import { initialState, type PlayerState } from './runtime/state';

// Resume after republishing (30 Nov follow-up): answers are saved by their places in a
// question's lists, so a quiz whose structure changed starts again, without using a try.

function answered(course: Course): PlayerState {
  const state = initialState(course, { language: 'en' });
  return {
    ...state,
    slideIndex: 2,
    visited: ['slide0000001', 'question0001', 'result000001'],
    quiz: {
      ...state.quiz,
      selected: { question0001: ['choiceB00001'] },
      answers: { question0001: { choiceIds: ['choiceB00001'], correct: true } },
      results: { result000001: { score: 100, passed: true } },
      tries: { result000001: 1 },
    },
  };
}

/** The same course, its question's choices reordered: C, A, B. */
function reordered(): Course {
  const course = quizCourse();
  const question = (course.slides[1] as Slide).question;
  if (question) {
    const [a, b, c] = question.choices;
    if (a && b && c) question.choices = [c, a, b];
  }
  return course;
}

describe('a quiz fingerprint', () => {
  it('changes with the choices’ order or the right answer, not with the words', () => {
    const course = quizCourse();
    const before = fingerprints(course);
    expect(Object.keys(before)).toEqual(['result000001']);
    expect(fingerprints(reordered())).not.toEqual(before);
    const reworded = quizCourse();
    const choice = (reworded.slides[1] as Slide).question?.choices[0];
    if (choice) choice.text = { en: 'Click it now', ar: 'انقر الآن' };
    expect(fingerprints(reworded)).toEqual(before);
    const otherAnswer = quizCourse();
    const question = (otherAnswer.slides[1] as Slide).question;
    if (question) question.correctChoiceId = 'choiceC00001';
    expect(fingerprints(otherAnswer)).not.toEqual(before);
  });

  it('keeps a quiz that didn’t change, and restarts one that did, its tries kept', () => {
    const saved = encodeResume(quizCourse(), answered(quizCourse()));
    expect(decodeResume(quizCourse(), saved)?.quiz.answers.question0001?.correct).toBe(true);

    const restarted = decodeResume(reordered(), saved);
    // Left on the quiz's result slide: back to its first question. What was seen stays.
    expect(restarted?.slideIndex).toBe(1);
    expect(restarted?.visited).toContain('question0001');
    expect(restarted?.quiz.answers).toEqual({});
    expect(restarted?.quiz.selected).toEqual({});
    expect(restarted?.quiz.results).toEqual({});
    expect(restarted?.quiz.tries).toEqual({ result000001: 1 });
  });

  it('draws again from a bank that changed', () => {
    const course = bankCourse();
    const state = initialState(course, { language: 'en' });
    const saved = encodeResume(course, {
      ...state,
      quiz: {
        ...state.quiz,
        draws: { draw00000001: ['bankq1000000', 'bankq1100000'] },
        answers: { 'draw00000001-1': { choiceIds: ['choiceB01000'], correct: true } },
      },
    });
    expect(decodeResume(course, saved)?.quiz.answers['draw00000001-1']?.correct).toBe(true);
    const changed = bankCourse();
    changed.slides = changed.slides.filter((slide) => slide.id !== 'bankq1200000');
    const restarted = decodeResume(changed, saved);
    expect(restarted?.quiz.answers).toEqual({});
    expect(restarted?.quiz.draws).toEqual({});
  });

  it('keeps data saved before fingerprints existed', () => {
    const course = quizCourse();
    const saved = encodeResume(course, answered(course));
    const data = JSON.parse(decompressFromEncodedURIComponent(saved.slice(2)) ?? '{}');
    delete data.q.f;
    const old = `H1${compressToEncodedURIComponent(JSON.stringify(data))}`;
    expect(decodeResume(reordered(), old)?.quiz.answers.question0001).toBeDefined();
  });
});

const mounted: Player[] = [];
afterEach(() => {
  for (const player of mounted.splice(0)) player.destroy();
});

describe('a learner coming back to a republished course', () => {
  it('meets the changed quiz unanswered, and the LMS keeps the pass it was told', () => {
    const saved = encodeResume(quizCourse(), answered(quizCourse()));
    const course = reordered();
    course.settings.player.resumePrompt = false;
    const lms = new MockAdapter({
      resume: saved,
      held: { completed: true, passed: true, score: 100 },
    });
    const root = document.createElement('div');
    document.body.append(root);
    const player = new Player(root, course, { lms, language: 'en' });
    mounted.push(player);
    expect(player.currentSlideIndex).toBe(1);
    expect(player.snapshot.quiz.answers).toEqual({});
    expect(player.snapshot.quiz.tries).toEqual({ result000001: 1 });
    // Nothing reported is lowered: no failed, no new score.
    expect(lms.calls.some((call) => call.method === 'setScore')).toBe(false);
    expect(
      lms.calls
        .filter((call) => call.method === 'setCompletion')
        .every((call) => call.args[1] !== 'failed'),
    ).toBe(true);
  });
});
