// Builds of the golden sample with Phase 5's quizzes (ADR 0041), for the Moodle harness and
// ADL's cmi5 suite (30 Nov follow-up). Plain JavaScript: Node runs it, and the e2e specs
// import what they need to know about it.
//
// "phase5": after the sample's question, one of each new kind, then a draw of one question from
// a bank of two, all scored by the result slide, which allows two attempts and ten minutes.
// "limits": the sample with two attempts and a ten-minute limit, to fail twice.

/** Every ID in a slide (any `id` field), given a new one by `rename`. */
function cloneSlide(slide, rename) {
  const ids = new Set();
  const walk = (value) => {
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') {
      if (typeof value.id === 'string') ids.add(value.id);
      for (const child of Object.values(value)) walk(child);
    }
  };
  walk(slide);
  let text = JSON.stringify(slide);
  for (const id of ids) text = text.split(`"${id}"`).join(`"${rename(id)}"`);
  return JSON.parse(text);
}

/** The words learners see for each kind, in each language. */
export const PHASE5_WORDS = {
  doThis: { en: 'Do this', ar: 'افعل هذا' },
  never: { en: 'Never do this', ar: 'لا تفعل هذا أبداً' },
  typed: { en: 'phishing', ar: 'التصيد' },
  number: '24',
};

/**
 * The sample with one question of each new kind and a bank draw. Each question copies the
 * sample's (its prompt, choices and feedback layers), with its own IDs and reporting IDs.
 */
export function phase5Course(sample) {
  const course = structuredClone(sample);
  const at = course.slides.findIndex((slide) => slide.question);
  const original = course.slides[at];
  let made = 0;
  const kind = (code, patch) => {
    made += 1;
    const slide = cloneSlide(original, (id) => `${code.toLowerCase()}${id}`);
    const question = slide.question;
    question.reportingId = code;
    question.choices.forEach((choice, index) => {
      choice.reportingId = `${code}_${'ABCD'[index]}`;
    });
    slide.title = { en: `Question ${made + 1}`, ar: `السؤال ${made + 1}` };
    Object.assign(question, patch(question));
    return slide;
  };
  const targets = (code) => [
    { id: `${code.toLowerCase()}target1`, reportingId: `${code}_1`, text: PHASE5_WORDS.doThis },
    { id: `${code.toLowerCase()}target2`, reportingId: `${code}_2`, text: PHASE5_WORDS.never },
  ];
  // Report goes in "Do this"; the others in "Never do this".
  const pairs = (question) =>
    Object.fromEntries(
      question.choices.map((choice, index) => [
        choice.id,
        question.targets[index === 2 ? 0 : 1].id,
      ]),
    );
  const slides = [
    kind('Q04', (question) => {
      const placed = { ...question, targets: targets('Q04') };
      return {
        type: 'dragDrop',
        targets: placed.targets,
        pairs: pairs(placed),
        correctChoiceId: null,
      };
    }),
    kind('Q05', (question) => {
      const placed = { ...question, targets: targets('Q05') };
      return {
        type: 'matching',
        matchBy: 'dropdown',
        targets: placed.targets,
        pairs: pairs(placed),
        correctChoiceId: null,
      };
    }),
    // The sample's choices, in the right order as written.
    kind('Q06', () => ({ type: 'sequence', shuffle: true, correctChoiceId: null })),
    kind('Q07', () => ({
      type: 'textEntry',
      choices: [],
      correctChoiceId: null,
      answers: { en: [PHASE5_WORDS.typed.en], ar: [PHASE5_WORDS.typed.ar] },
      exact: false,
    })),
    kind('Q08', () => ({
      type: 'numeric',
      choices: [],
      correctChoiceId: null,
      numeric: { from: 24, to: 24 },
    })),
  ];
  // A bank of two copies of the sample's question, and a draw of one of them.
  const bank = { id: 'bankphase5x1', title: { en: 'Phishing basics', ar: 'أساسيات التصيّد' } };
  const banked = ['B01', 'B02'].map((code) => {
    const slide = cloneSlide(original, (id) => `${code.toLowerCase()}${id}`);
    slide.bankId = bank.id;
    slide.question.reportingId = code;
    slide.question.choices.forEach((choice, index) => {
      choice.reportingId = `${code}_${'ABCD'[index]}`;
    });
    return slide;
  });
  const draw = {
    id: 'drawphase5x1',
    kind: 'content',
    title: { en: 'Questions from a bank', ar: 'أسئلة من بنك' },
    durationMs: 1000,
    base: { id: 'drawbase0001', name: '', objects: [], triggers: [] },
    layers: [],
    draw: { from: [{ bankId: bank.id, count: 1 }], shuffle: false },
  };
  course.slides.splice(at + 1, 0, ...slides, draw);
  course.slides.push(...banked);
  course.banks = [bank];
  const result = course.slides.find((slide) => slide.result);
  result.result.attempts = 2;
  result.result.timeLimit = { minutes: 10, moreTime: true };
  return course;
}

/** The sample with two attempts and a ten-minute time limit. */
export function limitsCourse(sample) {
  const course = structuredClone(sample);
  const result = course.slides.find((slide) => slide.result);
  result.result.attempts = 2;
  result.result.timeLimit = { minutes: 10, moreTime: true };
  return course;
}
