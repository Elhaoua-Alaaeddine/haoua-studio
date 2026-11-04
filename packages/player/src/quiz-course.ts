import type { Course, Slide } from '@haoua/course-format';
import { objectCommon, testCourse, testStyle, text, textObject } from './test-course';

// The quiz the quiz tests play (quiz-flow.test.ts, quiz-v.test.ts).

/** Intro, a three-choice question (B is right) with feedback layers, and a result slide. */
export function quizCourse(): Course {
  const course = testCourse();
  const intro = course.slides[0] as Slide;
  const question: Slide = {
    id: 'question0001',
    kind: 'question',
    title: { en: 'Question', ar: 'سؤال' },
    durationMs: 60_000,
    base: {
      id: 'qbase0000001',
      name: '',
      objects: [
        {
          ...textObject('choices', '', ''),
          type: 'choiceList',
        } as unknown as Course['slides'][number]['base']['objects'][number],
      ],
      triggers: [
        {
          id: 'submit',
          enabled: true,
          event: { type: 'click', target: { kind: 'player', button: 'submit' } },
          conditions: [],
          actions: [{ type: 'submitAnswer' }],
        },
      ],
    },
    layers: [
      {
        id: 'correct00001',
        name: 'Correct',
        objects: [
          textObject('feedbackText', 'Correct.', 'إجابة صحيحة.'),
          {
            ...objectCommon('continue0001'),
            type: 'button',
            content: { en: text('Continue'), ar: text('متابعة') },
            textDirection: {},
            style: testStyle,
          },
        ],
        triggers: [
          {
            id: 'continue',
            enabled: true,
            event: { type: 'click', target: { kind: 'object', objectId: 'continue0001' } },
            conditions: [],
            actions: [{ type: 'jumpToSlide', target: { kind: 'next' } }],
          },
        ],
      },
      { id: 'incorrect001', name: 'Incorrect', objects: [], triggers: [] },
    ],
    question: {
      reportingId: 'Q01',
      type: 'multipleChoice',
      prompt: { en: 'What should you do?', ar: 'ماذا يجب أن تفعل؟' },
      choices: [
        { id: 'choiceA00001', reportingId: 'Q01_A', text: { en: 'Click', ar: 'النقر' } },
        { id: 'choiceB00001', reportingId: 'Q01_B', text: { en: 'Report', ar: 'الإبلاغ' } },
        { id: 'choiceC00001', reportingId: 'Q01_C', text: { en: 'Reply', ar: 'الرد' } },
      ],
      correctChoiceId: 'choiceB00001',
      shuffle: false,
      points: 1,
      showResultOnChoices: true,
      feedback: { correctLayerId: 'correct00001', incorrectLayerId: 'incorrect001' },
    },
  };
  const result: Slide = {
    id: 'result000001',
    kind: 'result',
    title: { en: 'Result', ar: 'النتيجة' },
    durationMs: 60_000,
    base: {
      id: 'rbase0000001',
      name: '',
      objects: [],
      triggers: [
        {
          id: 'results',
          enabled: true,
          event: { type: 'timelineStart' },
          conditions: [],
          actions: [{ type: 'submitResults' }],
        },
      ],
    },
    layers: [
      { id: 'passed000001', name: 'Passed', objects: [], triggers: [] },
      {
        id: 'failed000001',
        name: 'Failed',
        objects: [],
        triggers: [
          {
            id: 'retry',
            enabled: true,
            event: { type: 'click', target: { kind: 'object', objectId: 'retryButton' } },
            conditions: [],
            actions: [{ type: 'retryQuiz' }],
          },
        ],
      },
    ],
    result: { passedLayerId: 'passed000001', failedLayerId: 'failed000001' },
  };
  return { ...course, slides: [intro, question, result] };
}
