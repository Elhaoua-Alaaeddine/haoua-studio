import { plainText, type RichText } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { toCourseJson } from '../export';
import { addResultSlide } from '../templates';
import { newTestCourse } from '../test-utils';
import { createUndoManager } from '../undo';
import { applyOutline, type OutlineAssets } from './build';
import { exportOutline } from './export';
import { OUTLINE_FORMAT, OUTLINE_VERSION, type OutlineQuestion } from './format';
import { questionOutline } from './make-question';
import { changedSlides, planOutline } from './plan';

// Stage AD (ADR 0044): a question marked on a content slide, by an outline or the Script tab.
// Its words come only from the script; its right answer agrees with the script or the author
// confirms it. Synthetic script, shaped like ours.

const paragraph = (text: string): RichText => [
  { type: 'paragraph', content: [{ type: 'text', text }] },
];
const assets: OutlineAssets = { glyph: () => null, illustration: () => null };

function slideWith(script: Array<[string, string]>) {
  const { doc, course } = newTestCourse();
  const slideId = course.addSlide({ title: { en: 'Passwords', ar: 'كلمات المرور' } });
  for (const [en, ar] of script) {
    course.addSegment(slideId, { text: { en: paragraph(en), ar: paragraph(ar) } });
  }
  const context = { course, icons: new Set<string>(), illustrations: new Set<string>() };
  const codes = course.segments(slideId).map((segment) => segment.code);
  return { doc, course, slideId, context, codes };
}

const SCRIPT: Array<[string, string]> = [
  ['Who may ask for your password?', 'من يحق له أن يطلب كلمة مرورك؟'],
  ['A. IT support\nB. Nobody', 'أ- الدعم الفني\nب- لا أحد'],
  ['Right: nobody ever needs it.', 'صحيح: لا أحد يحتاجها أبداً.'],
  ['Not quite: not even IT.', 'ليس تماماً: ولا حتى الدعم الفني.'],
];

const outline = (slideId: string, question: Partial<OutlineQuestion>, extra = {}) => ({
  format: OUTLINE_FORMAT,
  version: OUTLINE_VERSION,
  slides: [{ id: slideId, layout: 'custom', question, ...extra }],
});

const MULTIPLE_CHOICE: Partial<OutlineQuestion> = {
  type: 'multipleChoice',
  prompt: { en: 'Who may ask for your password?', ar: 'من يحق له أن يطلب كلمة مرورك؟' },
  choices: [
    { en: 'IT support', ar: 'الدعم الفني' },
    { en: 'Nobody', ar: 'لا أحد', right: true },
  ],
  feedback: {
    correct: { en: 'Right: nobody ever needs it.', ar: 'صحيح: لا أحد يحتاجها أبداً.' },
    incorrect: { en: 'Not quite: not even IT.', ar: 'ليس تماماً: ولا حتى الدعم الفني.' },
  },
};

describe('a question marked on a content slide', () => {
  it('builds choices without the labels an outline copied from the script (Session 3)', () => {
    const { doc, course, slideId, context } = slideWith(SCRIPT);
    const labelled: Partial<OutlineQuestion> = {
      ...MULTIPLE_CHOICE,
      choices: [
        { en: 'A. IT support', ar: 'أ- الدعم الفني' },
        { en: 'B. Nobody', ar: 'ب- لا أحد', right: true },
      ],
    };
    const plan = planOutline(outline(slideId, labelled), context);
    expect(plan.problems).toEqual([]);
    expect(plan.misses).toEqual([]);
    applyOutline(course, plan, assets);
    const json = toCourseJson(doc).slides.find((slide) => slide.id === slideId);
    expect(json?.question?.choices.map((choice) => [choice.text.en, choice.text.ar])).toEqual([
      ['IT support', 'الدعم الفني'],
      ['Nobody', 'لا أحد'],
    ]);
  });

  it('makes the slide a question in place, in one undo step, with feedback heard on its layers', () => {
    const { doc, course, slideId, context, codes } = slideWith(SCRIPT);
    const undo = createUndoManager(doc, { captureTimeoutMs: 0 });
    const plan = planOutline(outline(slideId, MULTIPLE_CHOICE), context);
    expect(plan.problems).toEqual([]);
    expect(plan.misses).toEqual([]);
    expect(changedSlides(plan)).toHaveLength(1);
    // The script states no "Correct answer": the author approves the outline's (Session 3).
    expect(plan.slides[0]?.question).toMatchObject({
      usable: true,
      needsRight: false,
      stated: null,
      right: [1],
    });
    expect(plan.changes.map((change) => [change.title, change.text])).toEqual([
      [
        'Made into a question',
        'Slide 1, "Passwords": becomes a multiple choice question, in place.',
      ],
      [
        'Right answer the script doesn’t give',
        'Slide 1: "Nobody" is marked right; the script doesn\'t say which answer is right.',
      ],
    ]);

    applyOutline(course, plan, assets);
    const json = toCourseJson(doc).slides.find((slide) => slide.id === slideId);
    expect(json?.id).toBe(slideId);
    expect(json?.question?.type).toBe('multipleChoice');
    expect(json?.question?.choices.map((choice) => choice.text.en)).toEqual([
      'IT support',
      'Nobody',
    ]);
    expect(json?.question?.choices.map((choice) => choice.text.ar)).toEqual([
      'الدعم الفني',
      'لا أحد',
    ]);
    const choices = course.choiceIds(slideId);
    expect(course.question(slideId).get('correctChoiceId')).toBe(choices[1]);
    const prompt = json?.base.objects.find((object) => object.name === 'Question');
    expect(
      prompt && 'content' in prompt ? plainText((prompt.content as { en: RichText }).en) : '',
    ).toBe('Who may ask for your password?');
    // Feedback from the script on each layer, heard there; the script stays with its codes.
    const layers = course.layerIds(slideId);
    const feedbackText = (index: number) => {
      const box = json?.layers[index]?.objects.find((object) => object.name === 'Feedback');
      return box && 'content' in box ? plainText((box.content as { en: RichText }).en) : '';
    };
    expect([feedbackText(0), feedbackText(1)]).toEqual([
      'Right: nobody ever needs it.',
      'Not quite: not even IT.',
    ]);
    const segments = course.segments(slideId);
    expect(segments.map((segment) => segment.code)).toEqual(codes);
    expect(segments.map((segment) => segment.layerId)).toEqual([null, null, layers[0], layers[1]]);
    // Exported again, it is a question slide with its question in full (Session 3), and the
    // outline as exported changes nothing.
    const exported = exportOutline(course, toCourseJson(doc));
    const again = exported.slides.find((slide) => slide.id === slideId);
    expect(again?.kind).toBe('question');
    expect(again?.question).toEqual({
      type: 'multipleChoice',
      prompt: {
        en: 'Who may ask for your password?',
        ar: 'من يحق له أن يطلب كلمة مرورك؟',
        source: codes[0],
      },
      choices: [
        { en: 'IT support', ar: 'الدعم الفني', source: codes[1] },
        { en: 'Nobody', ar: 'لا أحد', source: codes[1], right: true },
      ],
      feedback: {
        correct: {
          en: 'Right: nobody ever needs it.',
          ar: 'صحيح: لا أحد يحتاجها أبداً.',
          source: codes[2],
        },
        incorrect: {
          en: 'Not quite: not even IT.',
          ar: 'ليس تماماً: ولا حتى الدعم الفني.',
          source: codes[3],
        },
      },
    });
    const unchanged = planOutline(exported, context);
    expect(unchanged.problems).toEqual([]);
    expect(unchanged.changes).toEqual([]);
    expect(changedSlides(unchanged)).toEqual([]);

    undo.undo();
    expect(course.slide(slideId).get('kind')).toBe('content');
    expect(course.layerIds(slideId)).toEqual([]);
  });

  it('agrees with the right answer the script states, or lists the change for the author', () => {
    const { slideId, context } = slideWith([
      ...SCRIPT.slice(0, 2),
      ['Correct answer: B', 'الإجابة الصحيحة: ب'],
    ]);
    const { feedback: _feedback, ...withoutFeedback } = MULTIPLE_CHOICE;
    const agreed = planOutline(outline(slideId, withoutFeedback), context);
    expect(agreed.problems).toEqual([]);
    expect(agreed.slides[0]?.question?.stated).toEqual([1]);
    expect(agreed.changes.map((change) => change.title)).toEqual(['Made into a question']);
    const wrong = planOutline(
      outline(slideId, {
        ...withoutFeedback,
        choices: [
          { en: 'IT support', ar: 'الدعم الفني', right: true },
          { en: 'Nobody', ar: 'لا أحد' },
        ],
      }),
      context,
    );
    // Session 3: the author may have asked for it; the review says what the script says.
    expect(wrong.problems).toEqual([]);
    expect(wrong.changes.at(-1)).toEqual({
      key: 'right:1',
      slide: 1,
      title: 'Right answer changed',
      text: 'Slide 1: the script says "Nobody"; the outline marks "IT support".',
    });
  });

  it('lists words not in the script as changes to approve, and builds them as written', () => {
    const { course, slideId, context } = slideWith(SCRIPT);
    const plan = planOutline(
      outline(slideId, {
        ...MULTIPLE_CHOICE,
        choices: [
          { en: 'IT support', ar: 'الدعم الفني' },
          { en: 'Your manager', ar: 'مديرك' },
          { en: 'Nobody', ar: 'لا أحد', right: true },
        ],
      }),
      context,
    );
    expect(plan.problems).toEqual([]);
    expect(plan.misses).toEqual([]);
    expect(plan.slides[0]?.question?.usable).toBe(true);
    expect(plan.changes.filter((change) => change.title === 'Words not from the script')).toEqual([
      expect.objectContaining({
        text: expect.stringMatching(/^Slide 1, question, choice 2 \(English\): "Your manager"\./),
      }),
      expect.objectContaining({
        text: expect.stringMatching(/^Slide 1, question, choice 2 \(Arabic\)/),
      }),
    ]);
    applyOutline(course, plan, assets);
    expect(course.slide(slideId).get('kind')).toBe('question');
    const json = toCourseJson(course.doc).slides.find((slide) => slide.id === slideId);
    expect(json?.question?.choices.map((choice) => choice.text.en)).toEqual([
      'IT support',
      'Your manager',
      'Nobody',
    ]);
  });

  it('checks its shape: one right answer, places for drag and drop, nothing else on the slide', () => {
    const { slideId, context } = slideWith(SCRIPT);
    const problems = (question: Partial<OutlineQuestion>, extra = {}) =>
      planOutline(outline(slideId, question, extra), context).problems.map(
        (problem) => problem.text,
      );
    expect(
      problems({
        ...MULTIPLE_CHOICE,
        choices: (MULTIPLE_CHOICE.choices ?? []).map((choice) => ({ ...choice, right: true })),
      }),
    ).toEqual([
      'Slide 1, question: mark only one choice "right": true, or use "multipleResponse" for several right answers.',
    ]);
    expect(problems({ ...MULTIPLE_CHOICE, type: 'dragDrop' })).toEqual([
      'Slide 1, question: "right" is for multiple choice, multiple response and true/false only.',
      'Slide 1, question: drag and drop and matching need 1 to 8 "places".',
      'Slide 1, question: give at least one choice the "place" it goes.',
    ]);
    expect(problems(MULTIPLE_CHOICE, { points: [{ en: 'x', ar: 'y' }] })).toEqual([
      'Slide 1, question: a slide with a question has only its question. Leave "points" out.',
    ]);
  });

  it('builds drag and drop with its places, and a numeric answer only from the script’s number', () => {
    const { doc, course, slideId, context } = slideWith([
      ['Put each email where it goes.', 'ضع كل رسالة في مكانها.'],
      ['A prize you never entered', 'جائزة لم تشارك فيها'],
      ['Your team’s meeting notes', 'ملاحظات اجتماع فريقك'],
      ['Report', 'أبلغ'],
      ['Keep', 'احتفظ'],
      ['How many characters at least? Twelve: 12.', 'كم حرفاً على الأقل؟ اثنا عشر: ١٢.'],
    ]);
    const plan = planOutline(
      outline(slideId, {
        type: 'dragDrop',
        prompt: { en: 'Put each email where it goes.', ar: 'ضع كل رسالة في مكانها.' },
        choices: [
          { en: 'A prize you never entered', ar: 'جائزة لم تشارك فيها', place: 1 },
          { en: 'Your team’s meeting notes', ar: 'ملاحظات اجتماع فريقك', place: 2 },
        ],
        places: [
          { en: 'Report', ar: 'أبلغ' },
          { en: 'Keep', ar: 'احتفظ' },
        ],
      }),
      context,
    );
    expect(plan.problems).toEqual([]);
    expect(plan.slides[0]?.question?.needsRight).toBe(false);
    applyOutline(course, plan, assets);
    const json = toCourseJson(doc).slides.find((slide) => slide.id === slideId);
    expect(json?.question?.type).toBe('dragDrop');
    expect(json?.question?.targets?.map((target) => target.text.en)).toEqual(['Report', 'Keep']);
    const [prize, notes] = course.choiceIds(slideId);
    const [report, keep] = course.targetIds(slideId);
    expect(course.question(slideId).get('pairs')).toEqual({
      [prize as string]: report,
      [notes as string]: keep,
    });

    // The slide is a question now; a fresh one for the numeric case.
    const fresh = slideWith([
      ['How many characters at least? Twelve: 12.', 'كم حرفاً على الأقل؟ اثنا عشر: ١٢.'],
    ]);
    const ok = planOutline(
      outline(fresh.slideId, {
        type: 'numeric',
        prompt: { en: 'How many characters at least?', ar: 'كم حرفاً على الأقل؟' },
        number: { from: 12, to: 12 },
      }),
      fresh.context,
    );
    expect(ok.slides[0]?.question?.usable).toBe(true);
    const invented = planOutline(
      outline(fresh.slideId, {
        type: 'numeric',
        prompt: { en: 'How many characters at least?', ar: 'كم حرفاً على الأقل؟' },
        number: { from: 10, to: 14 },
      }),
      fresh.context,
    );
    // Session 3: a number not in the script is a change the author approves.
    expect(invented.slides[0]?.question?.usable).toBe(true);
    expect(invented.changes).toContainEqual({
      key: 'number:1:10',
      slide: 1,
      title: 'Number not from the script',
      text: "Slide 1, question, number: 10 isn't in the slide's script.",
    });
  });
});

describe('a question slide changed by an outline, when the author asks (Session 3)', () => {
  function asked() {
    const setup = slideWith(SCRIPT);
    applyOutline(
      setup.course,
      planOutline(outline(setup.slideId, MULTIPLE_CHOICE), setup.context),
      assets,
    );
    const exported = () => {
      const all = exportOutline(setup.course, toCourseJson(setup.doc));
      const slide = all.slides.find((each) => each.id === setup.slideId);
      if (!slide?.question?.choices) throw new Error('no question');
      return { all, slide, choices: slide.question.choices };
    };
    return { ...setup, exported };
  }

  it('changes its right answer in place, keeping its design', () => {
    const { course, slideId, context, exported } = asked();
    const prompt = course.question(slideId).get('promptObjectId');
    const { all, choices } = exported();
    delete choices[1]?.right;
    Object.assign(choices[0] ?? {}, { right: true });
    const plan = planOutline(all, context);
    expect(plan.problems).toEqual([]);
    expect(plan.changes.map((change) => [change.title, change.text])).toEqual([
      ['Right answer changed', 'Slide 1: from "Nobody" to "IT support".'],
    ]);
    applyOutline(course, plan, assets);
    expect(course.question(slideId).get('promptObjectId')).toBe(prompt);
    expect(course.question(slideId).get('correctChoiceId')).toBe(course.choiceIds(slideId)[0]);
  });

  it('changes its type, and asks the author for a right answer no one named', () => {
    const { doc, course, slideId, context, exported } = asked();
    const { all, slide, choices } = exported();
    if (!slide.question) throw new Error('no question');
    slide.question.type = 'multipleResponse';
    for (const choice of choices) delete choice.right;
    const plan = planOutline(all, context);
    expect(plan.changes.map((change) => change.title)).toEqual(['Question type changed']);
    const question = plan.slides[0]?.question;
    expect(question?.needsRight).toBe(true);
    // The review sets what the author chose.
    if (question) question.right = [0, 1];
    applyOutline(course, plan, assets);
    const json = toCourseJson(doc).slides.find((each) => each.id === slideId);
    expect(json?.question?.type).toBe('multipleResponse');
    expect(json?.question?.correctChoiceIds).toEqual(course.choiceIds(slideId));
  });

  it('becomes a question of another kind, still scored by its result', () => {
    const { doc, course, slideId, context, exported } = asked();
    const result = addResultSlide(course, slideId);
    course.setResultQuestions(result, [slideId]);
    const { all, slide, choices } = exported();
    if (!slide.question) throw new Error('no question');
    slide.question.type = 'sequence';
    for (const choice of choices) delete choice.right;
    const plan = planOutline(all, context);
    expect(plan.changes.map((change) => change.title)).toEqual(['Question type changed']);
    applyOutline(course, plan, assets);
    const json = toCourseJson(doc);
    expect(json.slides.find((each) => each.id === slideId)?.question?.type).toBe('sequence');
    expect(json.slides.find((each) => each.id === result)?.result?.questions).toEqual([slideId]);
  });
});

describe('Make a question, from the roles marked in the Script tab', () => {
  it('writes the marked parts as a question, which builds in place with its feedback', () => {
    const { doc, course, slideId, context } = slideWith(SCRIPT);
    const [prompt, answers, right, wrong] = course.segments(slideId);
    course.setSegmentFields(prompt?.id as string, { kind: 'question' });
    course.setSegmentFields(answers?.id as string, { kind: 'choice' });
    course.setSegmentFields(right?.id as string, { kind: 'feedbackCorrect' });
    course.setSegmentFields(wrong?.id as string, { kind: 'feedbackIncorrect' });
    // Two answers in one part, none marked right: each is an item, and the preview asks which
    // is right; an outline without it is fine, and Haoua asks the author (Session 3).
    const unmarked = questionOutline(course, slideId);
    if (!('outline' in unmarked)) throw new Error(unmarked.problem);
    expect(unmarked.items).toEqual(['IT support', 'Nobody']);
    expect(unmarked.types).toEqual(['multipleChoice', 'multipleResponse', 'trueFalse', 'sequence']);
    const asked = planOutline(unmarked.outline, context);
    expect(asked.problems).toEqual([]);
    expect(asked.slides[0]?.question?.needsRight).toBe(true);
    const ticked = questionOutline(course, slideId, { right: [1] });
    if (!('outline' in ticked)) throw new Error(ticked.problem);
    expect(planOutline(ticked.outline, context).problems).toEqual([]);
    // The second answer in a part of its own, marked right.
    course.replaceSegments(slideId, [
      { code: prompt?.code as string, kind: 'question', text: prompt?.text ?? { en: [], ar: [] } },
      {
        code: answers?.code as string,
        kind: 'choice',
        text: { en: paragraph('A. IT support'), ar: paragraph('أ- الدعم الفني') },
      },
      { kind: 'rightChoice', text: { en: paragraph('B. Nobody'), ar: paragraph('ب- لا أحد') } },
      {
        code: right?.code as string,
        kind: 'feedbackCorrect',
        text: right?.text ?? { en: [], ar: [] },
      },
      {
        code: wrong?.code as string,
        kind: 'feedbackIncorrect',
        text: wrong?.text ?? { en: [], ar: [] },
      },
    ]);
    const made = questionOutline(course, slideId);
    if (!('outline' in made)) throw new Error(made.problem);
    expect(made.types).toEqual(['multipleChoice', 'multipleResponse', 'trueFalse']);
    const plan = planOutline(made.outline, context);
    expect(plan.problems).toEqual([]);
    expect(plan.misses).toEqual([]);
    // The letters are left off the answers; the words are still the script's.
    expect(plan.slides[0]?.question?.choices.map((choice) => choice.found.en?.exact)).toEqual([
      'IT support',
      'Nobody',
    ]);
    applyOutline(course, plan, assets);
    const json = toCourseJson(doc).slides.find((slide) => slide.id === slideId);
    expect(json?.question?.choices.map((choice) => choice.text.en)).toEqual([
      'IT support',
      'Nobody',
    ]);
    expect(course.question(slideId).get('correctChoiceId')).toBe(course.choiceIds(slideId)[1]);
    expect(course.segments(slideId).at(-1)?.layerId).toBe(course.layerIds(slideId)[1]);
  });

  it('says what is missing, and offers drag and drop or matching for items with places', () => {
    const { course, slideId } = slideWith([
      ['Put each email where it goes.', 'ضع كل رسالة في مكانها.'],
      ['A prize you never entered\nYour team’s notes', 'جائزة لم تشارك فيها\nملاحظات فريقك'],
      ['Report\nKeep', 'أبلغ\nاحتفظ'],
    ]);
    expect(questionOutline(course, slideId)).toEqual({ problem: 'noQuestion' });
    const [prompt, items, places] = course.segments(slideId);
    course.setSegmentFields(prompt?.id as string, { kind: 'question' });
    expect(questionOutline(course, slideId)).toEqual({ problem: 'noAnswers' });
    course.setSegmentFields(items?.id as string, { kind: 'choice' });
    course.setSegmentFields(places?.id as string, { kind: 'target' });
    const made = questionOutline(course, slideId, { type: 'dragDrop', pairs: [1, 0] });
    if (!('outline' in made)) throw new Error(made.problem);
    expect(made.types).toEqual(['dragDrop', 'matching']);
    expect(made.items).toEqual(['A prize you never entered', 'Your team’s notes']);
    expect(made.places).toEqual(['Report', 'Keep']);
    const question = (made.outline as { slides: Array<{ question: OutlineQuestion }> }).slides[0]
      ?.question;
    expect(question?.choices?.map((choice) => choice.place)).toEqual([2, 1]);
  });
});
