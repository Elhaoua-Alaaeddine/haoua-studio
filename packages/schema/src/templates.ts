import {
  BUILT_IN_VARIABLES,
  type Inline,
  type Language,
  type LocalizedText,
  plainText,
  type Rect,
  type RichText,
  roleColour,
  type TriggerEvent,
} from '@haoua/course-format';
import { BACKGROUND_ID } from './background';
import type { CourseDoc, QuestionType, StyleInit } from './course-doc';
import { readLocalized } from './localized';
import { getEntity, type YEntity } from './roots';

/**
 * Ready-made quiz slides (stage G), built the way the sample course builds its own: a question
 * slide with its correct and incorrect feedback layers, and a result slide with its passed and
 * failed layers. Text the author must write (the question, the choices) starts empty; text
 * most courses keep (feedback, buttons) starts in both languages.
 */

/** Template positions are for a 1280×720 slide and scale to the course's slide size. */
const DESIGN = { width: 1280, height: 720 };

/**
 * Text in the templates that tells the author what to write. The pre-publish check refuses to
 * publish while any of it is left as it is, in either language (user, 21 Oct 2026).
 */
export const INSTRUCTIONS = {
  courseTitle: { en: 'Write the course title', ar: 'اكتب عنوان الدورة' },
  objective: { en: 'Write a learning objective.', ar: 'اكتب هدفاً تعليمياً.' },
  point: { en: 'Write what this point explains.', ar: 'اكتب ما توضّحه هذه النقطة.' },
  situation: {
    en: 'Describe a situation the learner might face at work.',
    ar: 'صِف موقفاً قد يواجهه المتعلّم في العمل.',
  },
  outcome: {
    en: 'Explain what happens if the learner chooses this.',
    ar: 'اشرح ما يحدث إذا اختار المتعلّم هذا الخيار.',
  },
  policy: {
    en: 'Paste the policy here. Make this box as tall as the policy: the panel scrolls it, and the button below works once the learner has reached the end.',
    ar: 'الصق نص السياسة هنا. اجعل هذا المربّع بطول السياسة: تُمرِّره اللوحة، ويعمل الزر في الأسفل بعد أن يصل المتعلّم إلى نهايته.',
  },
} as const satisfies Record<string, Record<Language, string>>;

/**
 * The templates' own labels, which say nothing until the author replaces them: the reveal's
 * "Point 1" buttons and the scenario's "Option A" buttons (stage AC: template text left on any
 * slide or layer is an error at Publish).
 */
export const TEMPLATE_LABELS: Record<Language, readonly string[]> = {
  en: [
    ...[1, 2, 3, 4, 5, 6].map((n) => `Point ${n}`),
    ...['A', 'B', 'C', 'D', 'E', 'F'].map((letter) => `Option ${letter}`),
  ],
  ar: [
    ...[1, 2, 3, 4, 5, 6].map((n) => `النقطة ${n}`),
    ...['أ', 'ب', 'ج', 'د', 'هـ', 'و'].map((letter) => `الخيار ${letter}`),
  ],
};

// Neutral: the same panel frames correct and incorrect feedback (decision 28).
const PANEL: StyleInit = {
  fill: roleColour('background'),
  stroke: roleColour('primary'),
  strokeWidth: 2,
  cornerRadius: 12,
};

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
 * choices (four empty ones, or True and False; multiple response has checkboxes, stage V), and Correct and Incorrect feedback layers
 * whose Continue button goes to the next slide. Returns the slide's ID.
 */
export function addQuestionSlide(
  course: CourseDoc,
  afterId: string | null,
  type: QuestionType,
  /** Phase 5: a question in this bank, after `afterId` when that is one of its questions. */
  bankId?: string,
): string {
  return course.transact(() => {
    const inBank = bankId ? course.bankSlideIds(bankId) : [];
    const slideId = course.addSlide({
      kind: 'question',
      questionType: type,
      title: { en: 'Question', ar: 'سؤال' },
      ...(bankId
        ? {
            bankId,
            index:
              afterId && inBank.includes(afterId) ? inBank.indexOf(afterId) + 1 : inBank.length,
          }
        : { index: insertAt(course, afterId) }),
    });
    addQuestionParts(course, slideId, type);
    return slideId;
  });
}

/** What a question slide is made of: its question box and its two feedback layers. */
export interface QuestionParts {
  prompt: string;
  choices: string;
  correct: string;
  incorrect: string;
}

/**
 * The question template's parts on a question slide (a new one, or one made in place, stage
 * AD): the question box, the choice list with its first empty choices (and places), and the
 * Correct and Incorrect feedback layers, whose Continue button goes to the next slide.
 */
export function addQuestionParts(
  course: CourseDoc,
  slideId: string,
  type: QuestionType,
): QuestionParts {
  return course.transact(() => {
    const at = scaler(course);
    const base = course.baseLayerId(slideId);
    const prompt = course.addObject(slideId, base, {
      type: 'text',
      name: 'Question',
      rect: at({ x: 80, y: 60, width: 1120, height: 130 }),
      style: { text: { size: 30 } },
    });
    const choices = course.addObject(slideId, base, {
      type: 'choiceList',
      name: 'Choices',
      rect: at({ x: 80, y: 210, width: 1120, height: 360 }),
    });
    if (type === 'multipleChoice' || type === 'multipleResponse') {
      for (let choice = 0; choice < 4; choice++) course.addChoice(slideId, {});
    }
    // Phase 5: three items; places or matches to put them in.
    if (type === 'dragDrop' || type === 'matching' || type === 'sequence') {
      for (let item = 0; item < 3; item++) course.addChoice(slideId, {});
    }
    if (type === 'dragDrop') for (let place = 0; place < 2; place++) course.addTarget(slideId, {});
    if (type === 'matching') for (let match = 0; match < 3; match++) course.addTarget(slideId, {});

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
    return { prompt, choices, correct, incorrect };
  });
}

/**
 * Stage AD: a content slide made a question in place. Its text boxes, buttons and what an
 * outline built give way to the question template's parts; its script, recordings, pictures,
 * icons and illustrations stay.
 */
export function makeQuestionOnSlide(
  course: CourseDoc,
  slideId: string,
  type: Exclude<QuestionType, 'graded'>,
): QuestionParts {
  return course.transact(() => {
    for (const layerId of course.layerIds(slideId)) {
      if (course.layer(slideId, layerId).get('outline')) course.removeLayer(slideId, layerId);
    }
    const base = course.baseLayerId(slideId);
    for (const objectId of course.objectIds(slideId, base)) {
      if (!course.objectIds(slideId, base).includes(objectId)) continue;
      const object = course.object(slideId, base, objectId);
      const kind = object.get('type');
      if (kind === 'text' || kind === 'button' || object.get('outline')) {
        course.removeObject({ slideId, layerId: base, objectId });
      }
    }
    course.convertToQuestion(slideId, type);
    return addQuestionParts(course, slideId, type);
  });
}

/**
 * The result template's Review quiz button (stage V), under either message, and what it does;
 * also for an outline that asks for it (Session 3, ADR 0048). Returns its ID.
 */
export function addReviewButton(course: CourseDoc, slideId: string): string {
  return course.transact(() => {
    const at = scaler(course);
    const base = course.baseLayerId(slideId);
    const review = course.addObject(slideId, base, {
      type: 'button',
      name: 'Review button',
      rect: at({ x: 520, y: 540, width: 240, height: 64 }),
      content: bilingual('Review quiz', 'مراجعة الاختبار'),
    });
    course.addTrigger(slideId, base, {
      event: { type: 'click', target: { kind: 'object', objectId: review } },
      actions: [{ type: 'reviewQuiz' }],
    });
    return review;
  });
}

/** Takes the result template's Review quiz button, and what it does, off a result slide. */
export function removeReviewButton(course: CourseDoc, slideId: string): void {
  course.transact(() => {
    const base = course.baseLayerId(slideId);
    for (const objectId of course.objectIds(slideId, base)) {
      if (course.object(slideId, base, objectId).get('name') !== 'Review button') continue;
      course.removeObject({ slideId, layerId: base, objectId });
      for (const triggerId of course.triggerIds(slideId, base)) {
        const trigger = getEntity(course.layer(slideId, base), 'triggers')?.get(triggerId) as
          | YEntity
          | undefined;
        const event = trigger?.get('event') as
          | { type?: string; target?: { objectId?: string } }
          | undefined;
        if (event?.type === 'click' && event.target?.objectId === objectId) {
          course.removeTrigger(slideId, base, triggerId);
        }
      }
    }
  });
}

/** A title box across the top of the slide. */
export function addTitle(course: CourseDoc, slideId: string, en: string, ar: string): void {
  const at = scaler(course);
  course.addObject(slideId, course.baseLayerId(slideId), {
    type: 'text',
    name: 'Title',
    rect: at({ x: 80, y: 60, width: 1120, height: 90 }),
    style: { text: { size: 40 } },
    content: bilingual(en, ar, true),
  });
}

/**
 * A layer that opens over the slide: a panel, its text and a button that closes it, or that
 * goes to the next slide when `next`. Centred, so the Arabic layout needs no change.
 */
function addPanelLayer(
  course: CourseDoc,
  slideId: string,
  name: string,
  text: { en: string; ar: string } | Record<Language, RichText>,
  button: { en: string; ar: string; next?: boolean },
  size: 'small' | 'large' = 'small',
): string {
  const at = scaler(course);
  const layer = course.addLayer(slideId, name);
  const large = size === 'large';
  course.addObject(slideId, layer, {
    type: 'shape',
    name: 'Panel',
    rect: at(
      large
        ? { x: 120, y: 110, width: 1040, height: 520 }
        : { x: 240, y: 300, width: 800, height: 320 },
    ),
    decorative: true,
    style: PANEL,
  });
  course.addObject(slideId, layer, {
    type: 'text',
    name: 'Text',
    rect: at(
      large
        ? { x: 160, y: 140, width: 960, height: 390 }
        : { x: 280, y: 330, width: 720, height: 190 },
    ),
    content:
      typeof text.en === 'string'
        ? bilingual(text.en as string, text.ar as string)
        : (text as Record<Language, RichText>),
  });
  const close = course.addObject(slideId, layer, {
    type: 'button',
    name: button.next ? 'Continue button' : 'Close button',
    rect: at({ x: 560, y: large ? 550 : 540, width: 160, height: 56 }),
    content: bilingual(button.en, button.ar),
  });
  course.addTrigger(slideId, layer, {
    event: { type: 'click', target: { kind: 'object', objectId: close } },
    actions: [
      button.next
        ? { type: 'jumpToSlide', target: { kind: 'next' } }
        : { type: 'hideLayer', layerId: layer },
    ],
  });
  return layer;
}

/**
 * Click to reveal (ADR 0014) after `afterId`: a title and three buttons in a row, each
 * showing its own layer with a panel, text and a Close button. Authors delete the buttons they
 * don't need, with their layers. Returns the slide's ID.
 */
export function addRevealSlide(
  course: CourseDoc,
  afterId: string | null,
  options: { nextAfterAll?: boolean } = {},
): string {
  return course.transact(() => {
    const at = scaler(course);
    const slideId = course.addSlide({
      title: { en: 'Key points', ar: 'نقاط أساسية' },
      index: insertAt(course, afterId),
    });
    const base = course.baseLayerId(slideId);
    addTitle(course, slideId, 'Key points', 'نقاط أساسية');
    const buttons: string[] = [];
    for (let point = 1; point <= 3; point++) {
      // In Arabic the first point is on the right.
      const rect = at({ x: 160 + (point - 1) * 360, y: 190, width: 240, height: 64 });
      const button = course.addObject(slideId, base, {
        type: 'button',
        name: `Point ${point} button`,
        rect,
        geometryOverrides: { ar: { x: course.stageSize().width - rect.x - rect.width } },
        content: bilingual(`Point ${point}`, `النقطة ${point}`),
      });
      const layer = addPanelLayer(course, slideId, `Point ${point}`, INSTRUCTIONS.point, {
        en: 'Close',
        ar: 'إغلاق',
      });
      course.addTrigger(slideId, base, {
        event: { type: 'click', target: { kind: 'object', objectId: button } },
        actions: [{ type: 'showLayer', layerId: layer }],
      });
      buttons.push(button);
    }
    if (options.nextAfterAll) waitForVisits(course, slideId, buttons);
    return slideId;
  });
}

/** The first free name of the form "Policy accepted", "Policy accepted 2", … */
export function newBooleanVariable(course: CourseDoc, name: string): string {
  for (let number = 1; ; number++) {
    try {
      return course.addVariable({
        name: number === 1 ? name : `${name} ${number}`,
        type: 'boolean',
        defaultValue: false,
      });
    } catch (problem) {
      if (number > 99) throw problem;
    }
  }
}

/**
 * A scrolling policy (stage S, ADR 0023) after `afterId`: a title, a scrolling panel holding
 * the policy's text, and "I have read the policy", which works only once the learner has
 * reached the end of the panel. It accepts the policy (a variable) and goes on; Next waits for
 * the same. Colours follow the course's roles. Returns the slide's ID.
 */
export function addPolicySlide(course: CourseDoc, afterId: string | null): string {
  return course.transact(() => {
    const at = scaler(course);
    const slideId = course.addSlide({
      title: { en: 'Acceptable use policy', ar: 'سياسة الاستخدام المقبول' },
      index: insertAt(course, afterId),
    });
    const base = course.baseLayerId(slideId);
    addTitle(course, slideId, 'Acceptable use policy', 'سياسة الاستخدام المقبول');
    const panel = course.addObject(slideId, base, {
      type: 'panel',
      name: 'Policy panel',
      rect: at({ x: 80, y: 170, width: 1120, height: 400 }),
      altText: { en: 'The policy', ar: 'نص السياسة' },
    });
    // Taller than the panel, so it scrolls from the start.
    course.addObject(slideId, base, {
      type: 'text',
      name: 'Policy text',
      rect: at({ x: 104, y: 186, width: 1056, height: 900 }),
      content: bilingual(INSTRUCTIONS.policy.en, INSTRUCTIONS.policy.ar),
      panelId: panel,
    });
    const read = course.addObject(slideId, base, {
      type: 'button',
      name: 'I have read button',
      rect: at({ x: 440, y: 600, width: 400, height: 64 }),
      content: bilingual('I have read the policy', 'قرأتُ السياسة'),
    });
    const accepted = newBooleanVariable(course, 'Policy accepted');
    course.addTrigger(slideId, base, {
      event: { type: 'timelineStart' },
      actions: [{ type: 'changeState', objectId: read, state: 'disabled' }],
    });
    course.addTrigger(slideId, base, {
      event: { type: 'panelEnd', objectId: panel },
      actions: [{ type: 'changeState', objectId: read, state: 'normal' }],
    });
    course.addTrigger(slideId, base, {
      event: { type: 'click', target: { kind: 'object', objectId: read } },
      actions: [
        { type: 'setVariable', variableId: accepted, operation: { kind: 'set', value: true } },
        { type: 'jumpToSlide', target: { kind: 'next' } },
      ],
    });
    // The slide's own Next waits too: until then it shows as disabled.
    const next = course.triggerIds(slideId, base)[0];
    if (next) {
      course.updateTrigger(slideId, base, next, {
        conditions: [{ variableId: accepted, operator: 'equals', value: true }],
      });
    }
    return slideId;
  });
}

/**
 * Next waits until every one of `objects` is Visited (stage T): the slide's Next triggers get
 * a state condition for each, all of which must hold. Until then Next shows as disabled.
 */
export function waitForVisits(
  course: CourseDoc,
  slideId: string,
  objects: readonly string[],
): void {
  course.transact(() => {
    const base = course.baseLayerId(slideId);
    for (const trigger of course.triggerIds(slideId, base)) {
      const entity = getEntity(course.layer(slideId, base), 'triggers')?.get(trigger) as
        | YEntity
        | undefined;
      const event = entity?.get('event') as TriggerEvent | undefined;
      if (
        event?.type !== 'click' ||
        event.target.kind !== 'player' ||
        event.target.button !== 'next'
      )
        continue;
      course.updateTrigger(slideId, base, trigger, {
        conditions: objects.map((objectId) => ({
          kind: 'state' as const,
          objectId,
          is: true,
          state: 'visited' as const,
        })),
        match: 'all',
      });
    }
  });
}

/** What a scenario says, when it comes from a script; the template's defaults otherwise. */
export interface ScenarioContent {
  title?: LocalizedText;
  situation?: LocalizedText;
  /** The buttons' labels, one per option. */
  options?: LocalizedText[];
  /**
   * Stage AC: what happens after each option, from the script, in its layer instead of the
   * template's note (a larger panel, as script outcomes run to several lines).
   */
  outcomes?: Array<Record<Language, RichText>>;
}

/**
 * A scenario after `afterId`: a situation and its options (two by default), each showing its
 * own feedback layer that closes again, so the learner can try them all. Not scored. Returns
 * its ID.
 */
export function addScenarioSlide(
  course: CourseDoc,
  afterId: string | null,
  content: ScenarioContent = {},
): string {
  return course.transact(() => {
    const title = content.title ?? { en: 'What would you do?', ar: 'ماذا ستفعل؟' };
    const slideId = course.addSlide({ title, index: insertAt(course, afterId) });
    addScenarioParts(course, slideId, { ...content, title });
    return slideId;
  });
}

/**
 * The scenario template's parts on a slide (a new one, or a scenario video made interactive,
 * stage AE): its title, the situation, a button per option and each option's layer. Returns
 * the layers, in the options' order.
 */
export function addScenarioParts(
  course: CourseDoc,
  slideId: string,
  content: ScenarioContent & { title: LocalizedText },
): string[] {
  return course.transact(() => {
    const at = scaler(course);
    const { title } = content;
    // Its choices go to Detailed reporting (ADR 0039).
    course.setSlideScenario(slideId, true);
    const base = course.baseLayerId(slideId);
    addTitle(course, slideId, title.en, title.ar);
    const situation = content.situation ?? INSTRUCTIONS.situation;
    course.addObject(slideId, base, {
      type: 'text',
      name: 'Situation',
      rect: at({ x: 80, y: 170, width: 1120, height: 120 }),
      content: bilingual(situation.en, situation.ar),
    });
    const options = content.options ?? [
      { en: 'Option A', ar: 'الخيار أ' },
      { en: 'Option B', ar: 'الخيار ب' },
    ];
    // Side by side and centred: two at 320 wide, more share the row.
    const gap = 80;
    const width = Math.min(320, Math.floor((1120 - gap * (options.length - 1)) / options.length));
    const left = (1280 - (width * options.length + gap * (options.length - 1))) / 2;
    const layers: string[] = [];
    options.forEach((option, index) => {
      const name = `Option ${String.fromCharCode(65 + index)}`;
      const rect = at({ x: left + index * (width + gap), y: 310, width, height: 64 });
      const button = course.addObject(slideId, base, {
        type: 'button',
        name: `${name} button`,
        rect,
        geometryOverrides: { ar: { x: course.stageSize().width - rect.x - rect.width } },
        content: bilingual(option.en, option.ar),
      });
      const outcome = content.outcomes?.[index];
      const layer = addPanelLayer(
        course,
        slideId,
        name,
        outcome ?? INSTRUCTIONS.outcome,
        { en: 'Close', ar: 'إغلاق' },
        outcome ? 'large' : 'small',
      );
      course.addTrigger(slideId, base, {
        event: { type: 'click', target: { kind: 'object', objectId: button } },
        actions: [{ type: 'showLayer', layerId: layer }],
      });
      layers.push(layer);
    });
    return layers;
  });
}

/**
 * Stage AE (ADR 0045): a scenario video after `afterId`, from a script's "Interactive
 * scenario" slide. An empty video place for the video team's file, playing with the slide, and
 * nothing else: no text, options or outcome layers. Returns its ID.
 */
export function addScenarioVideoSlide(
  course: CourseDoc,
  afterId: string | null,
  title: LocalizedText,
): string {
  return course.transact(() => {
    const at = scaler(course);
    const slideId = course.addSlide({ title, index: insertAt(course, afterId) });
    course.setScenarioVideo(slideId, true);
    course.addObject(slideId, course.baseLayerId(slideId), {
      type: 'video',
      name: 'Scenario video',
      // 16:9, centred, clear of the background's logo slots.
      rect: at({ x: 160, y: 90, width: 960, height: 540 }),
      media: { base: null },
      poster: { base: null },
      start: 'timeline',
    });
    return slideId;
  });
}

/** A part's paragraphs, without empty ones. */
function lines(rich: RichText): string[] {
  return plainText(rich)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

/**
 * Stage AE: a scenario video made an interactive scenario after all, on the same slide and from
 * its script: the situation's question, a button per option and each outcome on its layer,
 * heard there. Its empty video place goes; a video with a file stays.
 */
export function makeInteractiveScenario(course: CourseDoc, slideId: string): void {
  course.transact(() => {
    if (!course.isScenarioVideo(slideId)) throw new Error('This slide is not a scenario video.');
    const segments = course.segments(slideId);
    const localized = (pick: (language: Language) => string): LocalizedText => ({
      en: pick('en'),
      ar: pick('ar'),
    });
    const setup = segments.filter((segment) => segment.kind === 'text');
    // The question the learner answers: the last line of the situation that asks one.
    const asks = (language: Language) => {
      const all = setup.flatMap((segment) => lines(segment.text[language]));
      return [...all].reverse().find((line) => /[?؟]$/.test(line)) ?? all[0] ?? '';
    };
    const options = segments
      .filter((segment) => segment.kind === 'option')
      .map((segment) => localized((language) => lines(segment.text[language]).join(' ')));
    const outcomes = segments.filter((segment) => segment.kind === 'outcome');
    const base = course.baseLayerId(slideId);
    for (const objectId of course.objectIds(slideId, base)) {
      const object = course.object(slideId, base, objectId);
      const media = object.get('media') as
        | Partial<Record<'base' | Language, string | null>>
        | undefined;
      if (object.get('type') === 'video' && !media?.base && !media?.en && !media?.ar) {
        course.removeObject({ slideId, layerId: base, objectId });
      }
    }
    course.setScenarioVideo(slideId, false);
    const title = readLocalized(getEntity(course.slide(slideId), 'title'));
    const situation = localized(asks);
    const layers = addScenarioParts(course, slideId, {
      title,
      ...(situation.en || situation.ar ? { situation } : {}),
      ...(options.length ? { options } : {}),
      ...(outcomes.length ? { outcomes: outcomes.map((segment) => segment.text) } : {}),
    });
    outcomes.forEach((segment, index) => {
      const layer = layers[index];
      if (layer) course.setSegmentLayer(segment.id, layer);
    });
  });
}

/**
 * The language choice (ADR 0014), after `afterId` (at the end when null): both languages on
 * one slide, each button picking one and going on; its title has a line in each language, shown
 * in every language (ADR 0059). Every one of our courses starts with it;
 * since stage AC a course started from a Word script does too. Returns its ID.
 */
export function addLanguageChoiceSlide(course: CourseDoc, afterId: string | null): string {
  return course.transact(() => {
    const at = scaler(course);
    const choose = course.addSlide({
      title: { en: 'Choose your language', ar: 'اختر لغتك' },
      defaultTrigger: false,
      index: insertAt(course, afterId),
    });
    const chooseBase = course.baseLayerId(choose);
    const line = (text: string): RichText => [
      {
        type: 'paragraph',
        align: 'center',
        dir: 'auto',
        content: [{ type: 'text', text, marks: { bold: true } }],
      },
    ];
    // Learners read it before they choose: each language's line, in every language (ADR 0059).
    course.addObject(choose, chooseBase, {
      type: 'text',
      name: 'Title',
      rect: at({ x: 140, y: 180, width: 1000, height: 160 }),
      style: { text: { size: 44 } },
      content: { en: line('Choose your language'), ar: line('اختر لغتك') },
      everyLanguage: true,
    });
    for (const [label, language, x] of [
      ['English', 'en', 380],
      ['العربية', 'ar', 660],
    ] as const) {
      const button = course.addObject(choose, chooseBase, {
        type: 'button',
        name: language === 'en' ? 'English button' : 'Arabic button',
        rect: at({ x, y: 400, width: 240, height: 72 }),
        content: { en: paragraphs(label), ar: paragraphs(label) },
      });
      course.addTrigger(choose, chooseBase, {
        event: { type: 'click', target: { kind: 'object', objectId: button } },
        actions: [
          { type: 'changeLanguage', language },
          { type: 'jumpToSlide', target: { kind: 'next' } },
        ],
      });
    }
    return choose;
  });
}

/**
 * A click-to-reveal for text that doesn't fit its box (stage AC): a layer with a panel, the
 * text and Close, and a button on the slide that opens it, in the row along the bottom above
 * the logo slots (the first free place in it), mirrored in Arabic. Returns the layer's ID.
 */
export function addRevealLayer(
  course: CourseDoc,
  slideId: string,
  init: {
    name: string;
    button: { en: string; ar: string };
    content: Record<Language, RichText>;
  },
): string {
  return course.transact(() => {
    const at = scaler(course);
    const base = course.baseLayerId(slideId);
    const layer = addPanelLayer(
      course,
      slideId,
      init.name,
      init.content,
      { en: 'Close', ar: 'إغلاق' },
      'large',
    );
    // The first place in the bottom row not taken by another button.
    const taken = course
      .objectIds(slideId, base)
      .map((id) => course.object(slideId, base, id))
      .filter((object) => object.get('type') === 'button')
      .map((object) => {
        const rect = object.get('geometry') as { get(key: string): unknown } | undefined;
        const value = rect?.get('base') as { x?: number; y?: number } | undefined;
        return value ?? {};
      });
    const scale = course.stageSize().width / 1280;
    let index = 0;
    while (
      index < 3 &&
      taken.some(
        (rect) =>
          Math.abs((rect.x ?? -999) - Math.round((80 + index * 290) * scale)) < 10 &&
          Math.abs((rect.y ?? -999) - Math.round(584 * (course.stageSize().height / 720))) < 10,
      )
    ) {
      index += 1;
    }
    const rect = at({ x: 80 + index * 290, y: 584, width: 260, height: 56 });
    const button = course.addObject(slideId, base, {
      type: 'button',
      name: `${init.name} button`,
      rect,
      geometryOverrides: { ar: { x: course.stageSize().width - rect.x - rect.width } },
      content: bilingual(init.button.en, init.button.ar),
    });
    course.addTrigger(slideId, base, {
      event: { type: 'click', target: { kind: 'object', objectId: button } },
      actions: [{ type: 'showLayer', layerId: layer }],
    });
    return layer;
  });
}

/** Where the course background's logo slots go, in 1280×720: the bottom corners. */
export const LOGO_SLOT_RECTS = {
  ours: { x: 32, y: 656, width: 160, height: 50 },
  client: { x: 1088, y: 656, width: 160, height: 50 },
} as const;

/**
 * The course background new courses start with (stage AC: a course started from a Word script
 * had none, so applying a profile showed no logo): a thin brand bar in the primary colour along
 * the top, and the two logo slots in the bottom corners, below every layout's text, mirrored in
 * Arabic and decorative. Applying a client profile fills the slots. Nothing happens to a course
 * whose background already has something on it.
 */
export function addCourseBackground(course: CourseDoc): void {
  if (course.roots.backgroundOrder.length > 0) return;
  course.transact(() => {
    const at = scaler(course);
    const layer = course.baseLayerId(BACKGROUND_ID);
    course.addObject(BACKGROUND_ID, layer, {
      type: 'shape',
      name: 'Brand bar',
      rect: at({ x: 0, y: 0, width: 1280, height: 8 }),
      decorative: true,
      style: { fill: roleColour('primary') },
    });
    for (const slot of ['ours', 'client'] as const) {
      const rect = at(LOGO_SLOT_RECTS[slot]);
      course.addObject(BACKGROUND_ID, layer, {
        type: 'image',
        name: slot === 'client' ? 'Client logo' : 'Our logo',
        rect,
        geometryOverrides: { ar: { x: course.stageSize().width - rect.x - rect.width } },
        media: { base: null },
        fit: 'contain',
        logo: slot,
        decorative: true,
      });
    }
  });
}

/**
 * The security-awareness starter (ADR 0014): language choice, intro, key points, scenario,
 * question and result, in English and Arabic, added to an empty course. Text the author must
 * replace says so; the question starts empty, so the pre-publish check asks for it.
 */
export function addStarterSlides(course: CourseDoc): void {
  course.transact(() => {
    const at = scaler(course);
    // 1. Both languages on one slide; each button picks one and goes on.
    addLanguageChoiceSlide(course, null);

    // 2. What the course is about.
    const intro = course.addSlide({ title: { en: 'Introduction', ar: 'مقدمة' } });
    addTitle(course, intro, INSTRUCTIONS.courseTitle.en, INSTRUCTIONS.courseTitle.ar);
    const objectives = (lead: string, item: string): RichText => [
      { type: 'paragraph', content: [{ type: 'text', text: lead }] },
      {
        type: 'bulletList',
        items: [1, 2, 3].map(() => [
          { type: 'paragraph', content: [{ type: 'text', text: item }] },
        ]),
      },
    ];
    course.addObject(intro, course.baseLayerId(intro), {
      type: 'text',
      name: 'Objectives',
      rect: at({ x: 80, y: 170, width: 1120, height: 400 }),
      content: {
        en: objectives('In this course you will learn to:', INSTRUCTIONS.objective.en),
        ar: objectives('في هذه الدورة ستتعلّم:', INSTRUCTIONS.objective.ar),
      },
    });

    // 3 to 6. The templates the New slide menu offers.
    const points = addRevealSlide(course, intro);
    const scenario = addScenarioSlide(course, points);
    const question = addQuestionSlide(course, scenario, 'multipleChoice');
    addResultSlide(course, question);
  });
}

/**
 * The result slide after `afterId`: the score, a Review quiz button (stage V), a Passed layer
 * and a Failed layer with a Try again button. The player shows one of the layers when the results are in. Returns its ID.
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
    // Review quiz (stage V), under either message.
    addReviewButton(course, slideId);
    // Next goes on to whatever follows, such as a thank-you slide (stage AC: without it the
    // slide after the results could only be reached from the menu).
    course.addTrigger(slideId, base, {
      event: { type: 'click', target: { kind: 'player', button: 'next' } },
      actions: [{ type: 'jumpToSlide', target: { kind: 'next' } }],
    });
    course.setResultLayers(slideId, { passedLayerId: passed, failedLayerId: failed });
    return slideId;
  });
}

/**
 * Phase 5 (ADR 0041): a draw slide after `afterId`, which stands where questions drawn from a
 * bank go. It draws up to 5 from the first bank, shuffled. It has no content of its own.
 */
export function addDrawSlide(course: CourseDoc, afterId: string | null): string {
  return course.transact(() => {
    const slideId = course.addSlide({
      title: { en: 'Questions from a bank', ar: 'أسئلة من بنك' },
      index: insertAt(course, afterId),
      defaultTrigger: false,
    });
    const bankId = course.bankIds()[0];
    const has = bankId ? course.bankSlideIds(bankId).length : 0;
    course.setDraw(slideId, {
      from: bankId ? [{ bankId, count: Math.max(1, Math.min(5, has)) }] : [],
      shuffle: true,
    });
    return slideId;
  });
}
