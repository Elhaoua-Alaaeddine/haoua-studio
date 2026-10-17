import {
  BUILT_IN_VARIABLES,
  type Inline,
  type Language,
  type Rect,
  type RichText,
} from '@haoua/course-format';
import type { CourseDoc, QuestionType, StyleInit } from './course-doc';

/**
 * Ready-made quiz slides (stage G), built the way the sample course builds its own: a question
 * slide with its correct and incorrect feedback layers, and a result slide with its passed and
 * failed layers. Text the author must write (the question, the choices) starts empty; text
 * most courses keep (feedback, buttons) starts in both languages.
 */

/** Template positions are for a 1280×720 slide and scale to the course's slide size. */
const DESIGN = { width: 1280, height: 720 };

// Neutral: the same panel frames correct and incorrect feedback (decision 28).
const PANEL: StyleInit = { fill: '#F8FAFC', stroke: '#1E40AF', strokeWidth: 2, cornerRadius: 12 };

function paragraphs(text: string, bold = false): RichText {
  return [
    {
      type: 'paragraph',
      content: [bold ? { type: 'text', text, marks: { bold: true } } : { type: 'text', text }],
    },
  ];
}

function bilingual(en: string, ar: string, bold = false): Record<Language, RichText> {
  return { en: paragraphs(en, bold), ar: paragraphs(ar, bold) };
}

/** Scales a 1280×720 rectangle to the course's slide. */
function scaler(course: CourseDoc) {
  const stage = course.stageSize();
  const x = stage.width / DESIGN.width;
  const y = stage.height / DESIGN.height;
  return (rect: Pick<Rect, 'x' | 'y' | 'width' | 'height'>) => ({
    x: Math.round(rect.x * x),
    y: Math.round(rect.y * y),
    width: Math.round(rect.width * x),
    height: Math.round(rect.height * y),
  });
}

function insertAt(course: CourseDoc, afterId: string | null): number {
  const ids = course.slideIds();
  const index = afterId === null ? -1 : ids.indexOf(afterId);
  return index === -1 ? ids.length : index + 1;
}

/**
 * A question slide after `afterId` (at the end when null): the question text box, the answer
 * choices (four empty ones, or True and False), and Correct and Incorrect feedback layers
 * whose Continue button goes to the next slide. Returns the slide's ID.
 */
export function addQuestionSlide(
  course: CourseDoc,
  afterId: string | null,
  type: QuestionType,
): string {
  return course.transact(() => {
    const at = scaler(course);
    const slideId = course.addSlide({
      kind: 'question',
      questionType: type,
      title: { en: 'Question', ar: 'سؤال' },
      index: insertAt(course, afterId),
    });
    const base = course.baseLayerId(slideId);
    const prompt = course.addObject(slideId, base, {
      type: 'text',
      name: 'Question',
      rect: at({ x: 80, y: 60, width: 1120, height: 130 }),
      style: { text: { size: 30 } },
    });
    course.addObject(slideId, base, {
      type: 'choiceList',
      name: 'Choices',
      rect: at({ x: 80, y: 210, width: 1120, height: 360 }),
    });
    if (type === 'multipleChoice') {
      for (let choice = 0; choice < 4; choice++) course.addChoice(slideId, {});
    }

    const feedback = (name: string, en: string, ar: string) => {
      const layer = course.addLayer(slideId, name);
      course.addObject(slideId, layer, {
        type: 'shape',
        name: 'Panel',
        rect: at({ x: 240, y: 190, width: 800, height: 340 }),
        decorative: true,
        style: PANEL,
      });
      course.addObject(slideId, layer, {
        type: 'text',
        name: 'Feedback',
        rect: at({ x: 280, y: 230, width: 720, height: 170 }),
        content: bilingual(en, ar),
      });
      const next = course.addObject(slideId, layer, {
        type: 'button',
        name: 'Continue button',
        rect: at({ x: 540, y: 440, width: 200, height: 56 }),
        content: bilingual('Continue', 'متابعة'),
      });
      course.addTrigger(slideId, layer, {
        event: { type: 'click', target: { kind: 'object', objectId: next } },
        actions: [{ type: 'jumpToSlide', target: { kind: 'next' } }],
      });
      return layer;
    };
    const correct = feedback('Correct', 'Correct.', 'إجابة صحيحة.');
    const incorrect = feedback('Incorrect', 'Incorrect.', 'إجابة غير صحيحة.');
    course.updateQuestion(slideId, {
      promptObjectId: prompt,
      feedback: { correctLayerId: correct, incorrectLayerId: incorrect },
    });
    return slideId;
  });
}

/**
 * The result slide after `afterId`: the score, a Passed layer and a Failed layer with a Try
 * again button. The player shows one of the layers when the results are in. Returns its ID.
 */
export function addResultSlide(course: CourseDoc, afterId: string | null): string {
  return course.transact(() => {
    const at = scaler(course);
    const slideId = course.addSlide({
      kind: 'result',
      title: { en: 'Your result', ar: 'نتيجتك' },
      index: insertAt(course, afterId),
    });
    const base = course.baseLayerId(slideId);
    course.addObject(slideId, base, {
      type: 'text',
      name: 'Title',
      rect: at({ x: 80, y: 60, width: 1120, height: 90 }),
      style: { text: { size: 40 } },
      content: bilingual('Your result', 'نتيجتك', true),
    });
    // The percent sign comes from the variable's format, so it sits on the right side of the
    // number in Arabic and becomes ٪ with Arabic-Indic digits.
    const score = (label: string): RichText => {
      const content: Inline[] = [
        { type: 'text', text: label },
        { type: 'variable', variableId: BUILT_IN_VARIABLES.score, format: 'percent' },
      ];
      return [{ type: 'paragraph', content }];
    };
    course.addObject(slideId, base, {
      type: 'text',
      name: 'Score',
      rect: at({ x: 80, y: 170, width: 1120, height: 80 }),
      style: { text: { size: 32 } },
      content: { en: score('Your score: '), ar: score('درجتك: ') },
    });
    const passed = course.addLayer(slideId, 'Passed');
    course.addObject(slideId, passed, {
      type: 'text',
      name: 'Message',
      rect: at({ x: 80, y: 300, width: 1120, height: 120 }),
      content: bilingual('Well done, you passed.', 'أحسنت، لقد نجحت.'),
    });
    const failed = course.addLayer(slideId, 'Failed');
    course.addObject(slideId, failed, {
      type: 'text',
      name: 'Message',
      rect: at({ x: 80, y: 300, width: 1120, height: 100 }),
      content: bilingual(
        'You did not pass this time. Review the course, then try again.',
        'لم تنجح هذه المرة. راجع الدورة ثم حاول مرة أخرى.',
      ),
    });
    // Centred, so the Arabic layout needs no change.
    const retry = course.addObject(slideId, failed, {
      type: 'button',
      name: 'Retry button',
      rect: at({ x: 520, y: 430, width: 240, height: 64 }),
      content: bilingual('Try again', 'إعادة المحاولة'),
    });
    course.addTrigger(slideId, failed, {
      event: { type: 'click', target: { kind: 'object', objectId: retry } },
      actions: [{ type: 'retryQuiz' }],
    });
    course.setResultLayers(slideId, { passedLayerId: passed, failedLayerId: failed });
    return slideId;
  });
}
