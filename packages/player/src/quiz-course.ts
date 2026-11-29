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

/**
 * Phase 5: an intro, a draw slide drawing 2 of a bank's 3 questions, and a result slide; then
 * the bank's questions (Q10, Q11, Q12, B right in each), after the course's slides.
 */
export function bankCourse(): Course {
  const quiz = quizCourse();
  const [intro, question, result] = quiz.slides as [Slide, Slide, Slide];
  const banked = [10, 11, 12].map((n): Slide => {
    const id = (name: string) => `${name}${n}`.padEnd(12, '0');
    const own = <T extends { id: string }>(item: T) => ({ ...item, id: id(item.id.slice(0, 8)) });
    const source = question.question as NonNullable<Slide['question']>;
    return {
      ...question,
      id: id('bankq'),
      title: { en: `Question ${n}`, ar: `سؤال ${n}` },
      bankId: 'bank00000001',
      base: { ...question.base, id: id('bbase') },
      layers: question.layers.map(own),
      question: {
        ...source,
        reportingId: `Q${n}`,
        choices: source.choices.map((choice) => ({
          ...own(choice),
          reportingId: choice.reportingId.replace('Q01', `Q${n}`),
        })),
        correctChoiceId: id('choiceB0'),
        feedback: {
          correctLayerId: id('correct0'),
          incorrectLayerId: id('incorrec'),
        },
      },
    };
  });
  const draw: Slide = {
    id: 'draw00000001',
    kind: 'content',
    title: { en: 'Draw', ar: 'سحب' },
    durationMs: 1000,
    base: { id: 'dbase0000001', name: '', objects: [], triggers: [] },
    layers: [],
    draw: { from: [{ bankId: 'bank00000001', count: 2 }], shuffle: false },
  };
  return {
    ...quiz,
    slides: [intro, draw, result, ...banked],
    banks: [{ id: 'bank00000001', title: { en: 'Basics', ar: 'الأساسيات' } }],
  };
}
