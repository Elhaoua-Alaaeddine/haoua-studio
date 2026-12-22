import {
  type Action,
  type AnimationSpec,
  baseOf,
  type Condition,
  type IconGlyph,
  type IllustrationObject,
  type IllustrationPart,
  isBaseLanguage,
  LANGUAGES,
  type Language,
  type LocalizedText,
  plainText,
  type Rect,
  type ResultSettings,
  type RichText,
  roleColour,
  slotFor,
  type TriggerEvent,
} from '@haoua/course-format';
import type { CourseDoc } from '../course-doc';
import { defaultEmphasis } from '../emphasis';
import { LAYOUTS, type LayoutId } from '../layouts';
import { readLocalized } from '../localized';
import { addMotionPath } from '../paths';
import { readContent, readGeometry } from '../read';
import { getEntity, getString, type YEntity } from '../roots';
import { addReviewButton, newBooleanVariable, removeReviewButton } from '../templates';
import { ANIMATION_PRESETS, type AnimationPreset, withPreset } from '../timeline';
import { projectVideos } from '../video';
import { PATH_DISTANCE } from './format';
import { splitLinks, withLinks } from './links';
import type {
  OutlinePlan,
  PlannedOutlineSlide,
  PlannedOutlineText,
  PlannedResult,
  PlannedRules,
} from './plan';
import { buildQuestion } from './question';
import { findSpan } from './verbatim';

/**
 * Building from an outline (stage O, ADR 0016), one undo step. Each slide is laid out from its
 * layout's slots, the Arabic mirrored; what an earlier outline built is replaced, and what the
 * author added by hand stays. Only strings found in the script are built, with the script's
 * exact words.
 */
export interface OutlineAssets {
  glyph(name: string): IconGlyph | null;
  illustration(id: string): {
    illustration: IllustrationObject['illustration'];
    parts: IllustrationPart[];
    /** Its name as the editor shows it (stage AC: not its key). */
    name?: string;
    /** Session 3 on 0.8.3: its alt text, ready for when the author makes it meaningful. */
    altText?: LocalizedText;
  } | null;
  /**
   * Session 3 (ADR 0049): how tall each of these text objects must be to hold its text, as the
   * player draws it, in a language, at its width and text size now. The editor measures; without
   * it (the schema's tests, the check without the window), points keep the layout's even rows.
   */
  measure?(
    course: CourseDoc,
    slideId: string,
    objectIds: readonly string[],
    language: Language,
  ): Map<string, number>;
  /** Told of a part whose text still doesn't fit at the smallest size, in a language. */
  misfit?(slideId: string, part: string, language: Language): void;
}

/**
 * Session 3 (ADR 0049): the smallest sizes a layout shrinks its text to, so it fits; below them
 * the text is said not to fit.
 */
export const MIN_POINT_SIZE = 16;
export const MIN_TITLE_SIZE = 24;
const MIN_SUBTITLE_SIZE = 20;
/** The space between rows of points, in slide pixels. */
const ROW_GAP = 12;
/** Points' text size before any shrinking (the body text's). */
const POINT_SIZE = 24;

export interface BuiltText {
  text: PlannedOutlineText;
  slideId: string;
  layerId: string;
  objectId: string | null;
}

/**
 * Session 3 on 0.8.3: the built texts the author already approved before Build, by their place
 * in `built`: words not from the script, whose change the author ticked, and words that
 * differed from the script where the author chose the outline's. Checking them again against
 * the script after Build would ask twice.
 */
export function approvedBeforeBuild(
  plan: Pick<OutlinePlan, 'changes' | 'differences'>,
  built: readonly BuiltText[],
  approved: ReadonlySet<string>,
  ownWords: ReadonlySet<string>,
): Set<number> {
  const texts = new Set<PlannedOutlineText>();
  for (const change of plan.changes) {
    if (change.words && approved.has(change.key)) texts.add(change.words);
  }
  for (const difference of plan.differences) {
    if (ownWords.has(difference.key)) texts.add(difference.text);
  }
  const indexes = new Set<number>();
  built.forEach((item, index) => {
    if (texts.has(item.text)) indexes.add(index);
  });
  return indexes;
}

/** How the review names the second column, and how its boxes are marked (Session 3). */
const SECOND_COLUMN = 'second column';

/** The words of the reveal layers' Close buttons: the player's own kind of label, not content. */
const CLOSE = { en: 'Close', ar: 'إغلاق' };

const paragraph = (text: string): RichText => [
  { type: 'paragraph', content: [{ type: 'text', text }] },
];

/** The script's words, or the outline's own where the author approved them (Session 3). */
function richOf(text: PlannedOutlineText, language: Language): RichText {
  // Session 3 (ADR 0049): the outline's words where the author chose them over the script's.
  if (text.useOutline?.[language]) {
    const { text: words, links } = splitLinks(text.typed[language]);
    return (
      withLinks(words.trim(), links, text.found[language]?.rich ?? []) ?? paragraph(words.trim())
    );
  }
  const found = text.found[language];
  return found?.rich ?? paragraph(found?.exact ?? text.typed[language]);
}

/** Words in both languages: the script's, or approved words not from it; never empty. */
const usable = (text: PlannedOutlineText) =>
  LANGUAGES.every((language) => text.found[language] || text.typed[language].trim());

export function applyOutline(
  course: CourseDoc,
  plan: OutlinePlan,
  assets: OutlineAssets,
): BuiltText[] {
  return course.transact(() => {
    // Session 3 (ADR 0048): slides the outline left out go, new ones come, in its order.
    for (const slideId of plan.removed) course.removeSlide(slideId);
    for (const slide of plan.slides) {
      if (slide.isNew) {
        course.addSlide({
          id: slide.slideId,
          ...(slide.newTitle ? { title: slide.newTitle } : {}),
        });
      }
    }
    plan.order?.forEach((slideId, index) => {
      course.moveSlide(slideId, index);
    });
    const built = plan.slides.flatMap((slide) => buildSlide(course, slide, assets));
    applyDialectWords(course, built);
    return built;
  });
}

/** The layout a dialect or an added language is shown in (ADR 0053). */
function layoutOf(course: CourseDoc, id: string): Language {
  const language = course.variants().find((variant) => variant.id === id)?.parent ?? id;
  if (isBaseLanguage(language)) return language;
  const added = course.addedLanguages().find((each) => each.id === language);
  return added ? slotFor(added.direction) : baseOf(id);
}

/**
 * Dialects and added languages (ADR 0053): the outline's own words for one, put on the boxes
 * they were built into: a box of one text gets them whole; a box of points gets them point by point, the
 * points without any keeping their language's words.
 */
function applyDialectWords(course: CourseDoc, built: readonly BuiltText[]): void {
  const byObject = new Map<string, BuiltText[]>();
  for (const item of built) {
    if (!item.objectId) continue;
    const key = `${item.slideId}|${item.layerId}|${item.objectId}`;
    byObject.set(key, [...(byObject.get(key) ?? []), item]);
  }
  for (const all of byObject.values()) {
    const [first] = all;
    if (!first?.objectId || !all.some((item) => item.text.variants)) continue;
    const address = { slideId: first.slideId, layerId: first.layerId, objectId: first.objectId };
    // The box's texts in the order they were built: its points by their place.
    const ordered = [...all].sort((a, b) => a.text.index - b.text.index);
    const ids = new Set(all.flatMap((item) => Object.keys(item.text.variants ?? {})));
    for (const id of ids) {
      const parent = readContent(course.objectAt(address))[layoutOf(course, id)];
      const words = (index: number) => ordered[index]?.text.variants?.[id];
      // Its words in place of a paragraph's, keeping the first words' formatting.
      const reworded = (block: RichText[number], text: string): RichText[number] => {
        if (block.type !== 'paragraph') return block;
        const lead = block.content.find((inline) => inline.type === 'text');
        const marks = lead?.type === 'text' ? lead.marks : undefined;
        return { ...block, content: [{ type: 'text', text, ...(marks ? { marks } : {}) }] };
      };
      let rich: RichText | null = null;
      const list = parent.length === 1 && parent[0]?.type !== 'paragraph' ? parent[0] : null;
      if (list) {
        rich = [
          {
            ...list,
            items: list.items.map((item, index) => {
              const text = words(index);
              const [lead] = item;
              return text && lead ? [reworded(lead, text)] : item;
            }),
          },
        ];
      } else if (parent.every((block) => block.type === 'paragraph')) {
        if (ordered.length === 1) {
          const text = words(0);
          const [lead] = parent;
          if (text && lead) rich = [reworded(lead, text)];
        } else if (parent.length === ordered.length) {
          rich = parent.map((block, index) => {
            const text = words(index);
            return text ? reworded(block, text) : block;
          });
        }
      }
      if (rich) course.setRichText(address, id, rich);
    }
  }
}

/** Session 3: a result slide's pass mark, attempts, time limit and Review quiz button. */
function applyResult(course: CourseDoc, slideId: string, result: PlannedResult): void {
  if (result.passMark !== undefined) {
    course.updateSettings({ quiz: { passMarkPercent: result.passMark } });
  }
  const settings = course.slide(slideId).get('result') as ResultSettings | undefined;
  if (result.attempts !== undefined || result.timeLimit !== undefined) {
    course.setResultLimits(slideId, {
      ...(result.attempts !== undefined ? { attempts: result.attempts } : {}),
      ...(result.timeLimit !== undefined
        ? {
            timeLimit:
              result.timeLimit === null
                ? null
                : { moreTime: true, ...settings?.timeLimit, minutes: result.timeLimit },
          }
        : {}),
    });
  }
  if (result.review === true) addReviewButton(course, slideId);
  if (result.review === false) removeReviewButton(course, slideId);
}

function slotRect(course: CourseDoc, layout: LayoutId, slot: string): Rect | null {
  const found = LAYOUTS.find((candidate) => candidate.id === layout)?.slots.find(
    (s) => s.name === slot,
  );
  if (!found) return null;
  const stage = course.stageSize();
  const sx = stage.width / 1280;
  const sy = stage.height / 720;
  return {
    x: Math.round(found.rect.x * sx),
    y: Math.round(found.rect.y * sy),
    width: Math.round(found.rect.width * sx),
    height: Math.round(found.rect.height * sy),
    rotation: 0,
  };
}

/** The Arabic position: mirrored across the slide. */
function mirrored(course: CourseDoc, rect: Pick<Rect, 'x' | 'width'>) {
  return { ar: { x: course.stageSize().width - rect.x - rect.width } };
}

function mark(course: CourseDoc, slideId: string, layerId: string, objectId: string, role: string) {
  course.object(slideId, layerId, objectId).set('outline', role);
}

/** Takes away what an earlier outline built on the slide. */
function clearOutline(course: CourseDoc, slideId: string): void {
  for (const layerId of course.layerIds(slideId)) {
    if (course.layer(slideId, layerId).get('outline')) course.removeLayer(slideId, layerId);
  }
  const base = course.baseLayerId(slideId);
  for (const objectId of course.objectIds(slideId, base)) {
    // A scrolling panel took what was in it along (stage S).
    if (!course.objectIds(slideId, base).includes(objectId)) continue;
    if (course.object(slideId, base, objectId).get('outline')) {
      course.removeObject({ slideId, layerId: base, objectId });
    }
  }
  const triggers = getEntity(course.layer(slideId, base), 'triggers');
  // Conditions an earlier outline put on Next (stage T) come off.
  if (course.slide(slideId).get('outlineNext')) {
    for (const triggerId of nextTriggers(course, slideId, base)) {
      course.updateTrigger(slideId, base, triggerId, { conditions: [], match: 'all' });
    }
    course.slide(slideId).delete('outlineNext');
  }
  // What waited for the end of an earlier scrolling panel (stage S) waits no more.
  const read = course.slide(slideId).get('outlineVariable');
  for (const triggerId of course.triggerIds(slideId, base)) {
    const trigger = triggers?.get(triggerId) as YEntity | undefined;
    if (trigger?.get('outline')) {
      course.removeTrigger(slideId, base, triggerId);
      continue;
    }
    const conditions = (trigger?.get('conditions') as Condition[] | undefined) ?? [];
    const kept = conditions.filter(
      (condition) => condition.kind === 'state' || condition.variableId !== read,
    );
    if (kept.length !== conditions.length)
      course.updateTrigger(slideId, base, triggerId, { conditions: kept });
  }
}

/**
 * Session 3 (ADR 0049): the text boxes a layout replaces, so a slide never shows two titles:
 * the script import's title box and any other text box on the slide, not
 * built by an outline, whose every line is the slide's script or its title. They are removed,
 * but for the title box when the outline keeps the slide's title (`titleRect`): that one moves
 * into the layout's title place. Pictures, shapes, buttons and text not from the script stay.
 */
function replaceScriptBoxes(course: CourseDoc, slideId: string, titleRect: Rect | null): void {
  const base = course.baseLayerId(slideId);
  const segments = course.segments(slideId);
  const titles = readLocalized(getEntity(course.slide(slideId), 'title'));
  const fromScript = (text: string, language: Language) =>
    text
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .every(
        (line) =>
          segments.some((segment) => findSpan(line, plainText(segment.text[language]))) ||
          (!!titles[language] && !!findSpan(line, titles[language])),
      );
  let reused = false;
  for (const objectId of course.objectIds(slideId, base)) {
    const object = course.object(slideId, base, objectId);
    if (object.get('type') !== 'text' || object.get('outline') || object.get('panelId')) continue;
    const name = getString(object, 'name');
    const content = readContent(object);
    const words = Object.fromEntries(
      LANGUAGES.map((language) => [language, plainText(content[language]).trim()]),
    ) as Record<Language, string>;
    // The import's title box. A marked script's "Screen text" boxes hold words that aren't
    // parts of its script, which an outline can't copy, so they go only by the rule below.
    const imported = name === 'Title';
    const script =
      LANGUAGES.some((language) => words[language]) &&
      LANGUAGES.every((language) => !words[language] || fromScript(words[language], language));
    if (!imported && !script) continue;
    const title =
      name === 'Title' ||
      LANGUAGES.some((language) => words[language] && words[language] === titles[language].trim());
    if (titleRect && title && !reused) {
      // Kept as the slide's title, in the layout's place for it.
      const address = { slideId, layerId: base, objectId };
      course.setGeometry(address, titleRect);
      course.setGeometry(address, mirrored(course, titleRect).ar, 'ar');
      reused = true;
      continue;
    }
    course.removeObject({ slideId, layerId: base, objectId });
  }
}

/** A base-layer text box that is the slide's title: the import's, or an outline's. */
function isTitleBox(course: CourseDoc, slideId: string, base: string, objectId: string): boolean {
  const object = course.object(slideId, base, objectId);
  return (
    object.get('type') === 'text' &&
    (object.get('outline') === 'title' ||
      (!object.get('outline') && getString(object, 'name') === 'Title'))
  );
}

function boxWords(
  course: CourseDoc,
  slideId: string,
  base: string,
  objectId: string,
): Record<Language, string> {
  const content = readContent(course.object(slideId, base, objectId));
  return Object.fromEntries(
    LANGUAGES.map((language) => [language, plainText(content[language]).trim()]),
  ) as Record<Language, string>;
}

/** The words of the slide's title box, or null when it has none. */
function titleOnSlide(course: CourseDoc, slideId: string): Record<Language, string> | null {
  const base = course.baseLayerId(slideId);
  const objectId = course
    .objectIds(slideId, base)
    .find((id) => isTitleBox(course, slideId, base, id));
  return objectId ? boxWords(course, slideId, base, objectId) : null;
}

/**
 * Session 3 on 0.8.3: when an outline changes the words of the title on the slide, the slide's
 * own title (Properties, the course menu) follows, in each language where the two matched
 * before. A title the author set apart from the words on the slide stays theirs.
 */
function followTitle(
  course: CourseDoc,
  slideId: string,
  shown: Record<Language, string> | null,
  next: Record<Language, RichText>,
): void {
  if (!shown) return;
  const titles = readLocalized(getEntity(course.slide(slideId), 'title'));
  for (const language of LANGUAGES) {
    const words = plainText(next[language]).replace(/\s+/g, ' ').trim();
    const before = titles[language].trim();
    if (!words || !before || shown[language] !== before || words === before) continue;
    course.setSlideTitle(slideId, language, words);
  }
}

function markTrigger(course: CourseDoc, slideId: string, layerId: string, triggerId: string) {
  (
    getEntity(course.layer(slideId, layerId), 'triggers')?.get(triggerId) as YEntity | undefined
  )?.set('outline', true);
}

/**
 * Scrolling points (stage S, ADR 0023): the paragraphs in a text box inside a scrolling panel,
 * as tall as they need. The learner reaches the end before going on: the confirm button works
 * from then, and accepts and goes on; without one, reaching the end is enough. Next waits for
 * the same, through a variable the slide keeps for the next build.
 */
function placeScrolling(
  course: CourseDoc,
  slideId: string,
  base: string,
  rect: Rect,
  texts: readonly PlannedOutlineText[],
  confirm: PlannedOutlineText | undefined,
): { text: string; confirm: string | null } {
  const stage = course.stageSize();
  const down = stage.height / 720;
  const across = stage.width / 1280;
  const withButton = !!confirm && usable(confirm);
  const frame: Rect = { ...rect, height: Math.round(rect.height - (withButton ? 90 * down : 0)) };
  const panel = course.addObject(slideId, base, {
    type: 'panel',
    name: 'Scrolling panel',
    rect: frame,
    geometryOverrides: mirrored(course, frame),
  });
  mark(course, slideId, base, panel, 'scrolling');
  // About 70 characters a line at the body size: enough height for every paragraph.
  const longest = (text: PlannedOutlineText) =>
    Math.max(...LANGUAGES.map((language) => plainText(richOf(text, language)).length));
  const lines = texts.reduce((sum, text) => sum + Math.max(1, Math.ceil(longest(text) / 70)), 0);
  const inner: Rect = {
    x: Math.round(frame.x + 16 * across),
    y: Math.round(frame.y + 16 * down),
    width: Math.round(frame.width - 32 * across),
    height: Math.round(Math.max(frame.height - 32 * down, (lines * 34 + texts.length * 12) * down)),
    rotation: 0,
  };
  const content = Object.fromEntries(
    LANGUAGES.map((language) => [language, texts.flatMap((text) => richOf(text, language))]),
  ) as Record<Language, RichText>;
  const text = course.addObject(slideId, base, {
    type: 'text',
    name: 'Points',
    rect: inner,
    geometryOverrides: mirrored(course, inner),
    content,
    panelId: panel,
  });
  mark(course, slideId, base, text, 'points');

  const kept = course.slide(slideId).get('outlineVariable');
  const read =
    typeof kept === 'string' && course.variableIds().includes(kept)
      ? kept
      : newBooleanVariable(course, 'Read to the end');
  course.slide(slideId).set('outlineVariable', read);
  const accept = {
    type: 'setVariable',
    variableId: read,
    operation: { kind: 'set', value: true },
  } as const;
  let button: string | null = null;
  if (withButton && confirm) {
    const place: Rect = {
      x: Math.round(frame.x + frame.width / 2 - 200 * across),
      y: Math.round(frame.y + frame.height + 20 * down),
      width: Math.round(400 * across),
      height: Math.round(56 * down),
      rotation: 0,
    };
    button = course.addObject(slideId, base, {
      type: 'button',
      name: 'Confirm button',
      rect: place,
      content: Object.fromEntries(
        LANGUAGES.map((language) => [language, richOf(confirm, language)]),
      ) as Record<Language, RichText>,
    });
    mark(course, slideId, base, button, 'confirm');
    for (const trigger of [
      {
        event: { type: 'timelineStart' },
        actions: [{ type: 'changeState', objectId: button, state: 'disabled' }],
      },
      {
        event: { type: 'panelEnd', objectId: panel },
        actions: [{ type: 'changeState', objectId: button, state: 'normal' }],
      },
      {
        event: { type: 'click', target: { kind: 'object', objectId: button } },
        actions: [accept, { type: 'jumpToSlide', target: { kind: 'next' } }],
      },
    ] as const) {
      markTrigger(course, slideId, base, course.addTrigger(slideId, base, trigger as never));
    }
  } else {
    markTrigger(
      course,
      slideId,
      base,
      course.addTrigger(slideId, base, {
        event: { type: 'panelEnd', objectId: panel },
        actions: [accept],
      }),
    );
  }
  // The slide's own Next waits too.
  const triggers = getEntity(course.layer(slideId, base), 'triggers');
  for (const triggerId of course.triggerIds(slideId, base)) {
    const trigger = triggers?.get(triggerId) as YEntity | undefined;
    const event = trigger?.get('event') as {
      type?: string;
      target?: { kind?: string; button?: string };
    };
    if (
      event?.type !== 'click' ||
      event.target?.kind !== 'player' ||
      event.target.button !== 'next'
    )
      continue;
    const conditions = (trigger?.get('conditions') as Condition[] | undefined) ?? [];
    course.updateTrigger(slideId, base, triggerId, {
      conditions: [...conditions, { variableId: read, operator: 'equals', value: true }],
    });
  }
  return { text, confirm: button };
}

function buildSlide(
  course: CourseDoc,
  planned: PlannedOutlineSlide,
  assets: OutlineAssets,
): BuiltText[] {
  const { slideId, outline } = planned;
  const base = course.baseLayerId(slideId);
  const built: BuiltText[] = [];
  if (planned.hideBackground !== undefined)
    course.setHideBackground(slideId, planned.hideBackground);
  if (planned.navigation) course.setSlideNavigation(slideId, planned.navigation);
  if (planned.transition !== undefined)
    course.setSlideTransition(
      slideId,
      planned.transition === 'fade' ? { effect: 'fade', durationMs: 500 } : null,
    );
  const record = (text: PlannedOutlineText, layerId: string, objectId: string | null) =>
    built.push({ text, slideId, layerId, objectId });

  if (planned.result) applyResult(course, slideId, planned.result);
  // Stage AD: a question marked on a content slide makes it a question slide in place; since
  // Session 3, a question slide's question changes in place too.
  if (planned.question) {
    for (const made of buildQuestion(course, slideId, planned.question, planned.questionMode)) {
      record(made.text, made.layerId, made.objectId);
    }
    return built;
  }
  // Session 3: a question slide becomes a content slide before the outline designs it.
  if (planned.makeContent) course.convertToContent(slideId);

  if (planned.layout === 'custom') {
    applyGraded(course, slideId, planned.rules?.graded);
    // The words of a custom slide's boxes can change; its arrangement stays.
    for (const text of planned.texts) {
      if (!text.object || !usable(text)) {
        record(text, base, null);
        continue;
      }
      const layerId = [base, ...course.layerIds(slideId)].find((id) =>
        course.objectIds(slideId, id).includes(text.object as string),
      );
      if (!layerId) {
        record(text, base, null);
        continue;
      }
      const before = layerId === base && isTitleBox(course, slideId, base, text.object);
      const shown = before ? boxWords(course, slideId, base, text.object) : null;
      for (const language of LANGUAGES) {
        course.setRichText(
          { slideId, layerId, objectId: text.object },
          language,
          richOf(text, language),
        );
      }
      if (shown) {
        followTitle(course, slideId, shown, {
          en: richOf(text, 'en'),
          ar: richOf(text, 'ar'),
        });
      }
      record(text, layerId, text.object);
    }
    return built;
  }

  const layout = planned.layout;
  // Session 3 on 0.8.3: the words of the slide's title on it before this build.
  const shownTitle = titleOnSlide(course, slideId);
  clearOutline(course, slideId);
  const at = (slot: string) => slotRect(course, layout, slot);
  // Session 3 (ADR 0049): the layout replaces the script import's boxes, never a second title.
  replaceScriptBoxes(
    course,
    slideId,
    planned.texts.some((text) => text.role === 'title') ? null : at('title'),
  );
  const animate = (layerId: string, objectId: string, preset: AnimationPreset | undefined) => {
    if (preset) course.setAnimations({ slideId, layerId, objectId }, withPreset([], preset));
  };
  const heard = (text: PlannedOutlineText) => text.found.en?.code ?? text.found.ar?.code ?? null;
  const tie = (layerId: string, objectId: string, text: PlannedOutlineText | undefined) => {
    const code = text ? heard(text) : null;
    if (outline.narration && code)
      course.setStartsWith({ slideId, layerId, objectId }, { segment: code, offsetMs: 0 });
  };
  const slots: Record<string, string> = {};

  const box = (
    layerId: string,
    name: string,
    role: string,
    rect: Rect,
    content: Record<Language, RichText>,
    size?: number,
  ) => {
    const id = course.addObject(slideId, layerId, {
      type: 'text',
      name,
      rect,
      geometryOverrides: mirrored(course, rect),
      content,
      ...(size ? { style: { text: { size } } } : {}),
    });
    mark(course, slideId, layerId, id, role);
    return id;
  };
  const bilingual = (text: PlannedOutlineText) =>
    Object.fromEntries(LANGUAGES.map((language) => [language, richOf(text, language)])) as Record<
      Language,
      RichText
    >;

  // Title and subtitle.
  for (const [role, slot, size] of [
    ['title', 'title', 40],
    ['subtitle', 'subtitle', 28],
  ] as const) {
    const text = planned.texts.find((candidate) => candidate.role === role);
    const rect = at(slot);
    if (!text) continue;
    if (!usable(text) || !rect) {
      record(text, base, null);
      continue;
    }
    const id = box(
      base,
      role === 'title' ? 'Title' : 'Subtitle',
      role,
      rect,
      bilingual(text),
      size,
    );
    slots[slot] = id;
    // Session 3 (ADR 0049): a long title shrinks to fit its place, to a smallest size.
    const min = role === 'title' ? MIN_TITLE_SIZE : MIN_SUBTITLE_SIZE;
    for (const language of shrinkToFit(course, slideId, base, id, rect.height, min, assets)) {
      assets.misfit?.(slideId, role, language);
    }
    if (role === 'title') {
      animate(base, id, outline.animation?.title);
      followTitle(course, slideId, shownTitle, bilingual(text));
    }
    tie(base, id, text);
    claimSegments(course, slideId, [text], null);
    record(text, base, id);
  }

  // Points, in a box of bullets, or in rows with an icon each.
  const pointSlot =
    layout === 'titleTwoColumns'
      ? 'first'
      : layout === 'titleAndBody' || layout === 'pictureAndText'
        ? 'body'
        : 'points';
  const pointGroups: FitGroup[] = [];
  for (const [role, slot] of [
    ['point', pointSlot],
    ['secondColumn', 'second'],
  ] as const) {
    const texts = planned.texts.filter((text) => text.role === role);
    const rect = at(slot);
    if (!texts.length || !rect) continue;
    const ready = texts.filter(usable);
    for (const text of texts.filter((t) => !usable(t))) record(text, base, null);
    if (!ready.length) continue;
    claimSegments(course, slideId, ready, null);
    if (role === 'point' && outline.scrolling) {
      // Stage S: the points scroll in a panel, and the learner reaches the end to go on.
      const confirm = planned.texts.find((text) => text.role === 'confirm');
      const built = placeScrolling(course, slideId, base, rect, ready, confirm);
      for (const text of ready) record(text, base, built.text);
      if (confirm) record(confirm, base, built.confirm);
      continue;
    }
    const ids = placePoints(
      course,
      slideId,
      base,
      rect,
      ready,
      assets,
      outline.animation?.points,
      !!outline.narration,
      role === 'point' ? 'points' : SECOND_COLUMN,
      pointGroups,
    );
    ready.forEach((text, i) => {
      record(text, base, ids[i] ?? ids[0] ?? null);
    });
    if (ids.length === 1 && ids[0]) slots[slot] = ids[0];
  }
  fitGroups(course, slideId, base, pointGroups, assets);

  // Phase 5: a table in the place for points, its cells from the script.
  const cells = planned.texts.filter((text) => text.role === 'cell' && text.cell);
  const tableRect = at(pointSlot);
  if (cells.length && tableRect) {
    const rows = Math.max(...cells.map((text) => (text.cell?.[0] ?? 0) + 1));
    const columns = Math.max(...cells.map((text) => (text.cell?.[1] ?? 0) + 1));
    const id = course.addObject(slideId, base, {
      type: 'table',
      name: 'Table',
      rect: tableRect,
      geometryOverrides: mirrored(course, tableRect),
      rows,
      columns,
    });
    mark(course, slideId, base, id, 'table');
    const address = { slideId, layerId: base, objectId: id };
    if (outline.table?.header === false) course.setTableHeader(address, { row: false });
    const json = course.objectAt(address);
    const rowIds = (json.get('rowOrder') as { toArray(): string[] }).toArray();
    const columnIds = (json.get('columnOrder') as { toArray(): string[] }).toArray();
    const ready = cells.filter(usable);
    claimSegments(course, slideId, ready, null);
    for (const text of cells) {
      const [r, c] = text.cell ?? [0, 0];
      const cellId = `${rowIds[r]}:${columnIds[c]}`;
      if (!usable(text)) {
        record(text, base, null);
        continue;
      }
      for (const language of LANGUAGES) {
        course.setCellText(address, cellId, language, richOf(text, language));
      }
      record(text, base, id);
    }
    slots[pointSlot] = id;
  }

  // The illustration.
  const pictureSlot = layout === 'pictureAndText' ? 'picture' : 'illustration';
  const pictureRect = at(pictureSlot);
  if (outline.illustration && pictureRect) {
    const found = assets.illustration(outline.illustration);
    if (found) {
      const { name, ...content } = found;
      const id = course.addObject(slideId, base, {
        type: 'illustration',
        name: name ?? outline.illustration,
        rect: pictureRect,
        geometryOverrides: mirrored(course, pictureRect),
        decorative: true,
        ...content,
      });
      mark(course, slideId, base, id, 'illustration');
      animate(base, id, outline.animation?.illustration);
      slots[pictureSlot] = id;
    }
  }
  // Stage Y: or a video the project has, by its file name. It plays with the slide, whose
  // timeline is made long enough to hold it.
  const video = outline.video
    ? projectVideos(course.roots.assets).find((candidate) => candidate.name === outline.video)
    : undefined;
  if (video && pictureRect && !outline.illustration) {
    const id = course.addObject(slideId, base, {
      type: 'video',
      name: video.name.replace(/\.[^.]+$/, ''),
      rect: pictureRect,
      geometryOverrides: mirrored(course, pictureRect),
      media: { base: video.key },
    });
    mark(course, slideId, base, id, 'video');
    slots[pictureSlot] = id;
    if (video.durationMs > course.timelineDuration(slideId, base)) {
      course.setTimelineDuration(slideId, base, video.durationMs);
    }
  }
  course.slide(slideId).set('layout', { id: layout, slots });

  // Motion paths (stage R): the part moves when the timeline starts. Its Arabic layout is
  // mirrored, so its path is too.
  const across = course.stageSize().width / 1280;
  for (const move of outline.paths ?? []) {
    const roles = move.part === 'points' ? ['points', 'point'] : [move.part];
    const distance = Math.round(PATH_DISTANCE[move.distance ?? 'short'] * across);
    const dx = move.toward === 'start' ? -distance : move.toward === 'end' ? distance : 0;
    const dy = move.toward === 'top' ? -distance : move.toward === 'bottom' ? distance : 0;
    for (const objectId of course.objectIds(slideId, base)) {
      const role = String(course.object(slideId, base, objectId).get('outline') ?? '');
      if (!roles.includes(role)) continue;
      const pathId = addMotionPath(course, { slideId, layerId: base, objectId }, move.shape, {
        dx,
        dy,
        start: null,
      });
      const moves = course.addTrigger(slideId, base, {
        event: { type: 'timelineStart' },
        actions: [{ type: 'movePath', objectId, pathId }],
      });
      (getEntity(course.layer(slideId, base), 'triggers')?.get(moves) as YEntity | undefined)?.set(
        'outline',
        true,
      );
    }
  }

  // Emphasis (stage AA): on each object of the part, this long after it appears.
  for (const item of outline.emphasis ?? []) {
    const roles = item.part === 'points' ? ['points', 'point'] : [item.part];
    for (const objectId of course.objectIds(slideId, base)) {
      const role = String(course.object(slideId, base, objectId).get('outline') ?? '');
      if (!roles.includes(role)) continue;
      course.setObjectFields(
        { slideId, layerId: base, objectId },
        {
          emphasis: {
            ...defaultEmphasis(item.effect),
            atMs: Math.round((item.after ?? 1) * 1000),
          },
        },
      );
    }
  }

  // Click to reveal: a button for each layer, in a row along the bottom, above the logo slots
  // of the course background (stage AC: at 620 the row ran into logos at the bottom corners).
  const layers = outline.layers ?? [];
  const opened = new Map<string, { button: string; layer: string }>();
  const stage = course.stageSize();
  const rowTop = Math.round(584 * (stage.height / 720));
  if (layers.length > 0) {
    // The slide's own text ends above the row.
    for (const [slot, id] of Object.entries(slots)) {
      if (slot === 'title' || slot === 'illustration' || slot === 'picture') continue;
      const address = { slideId, layerId: base, objectId: id };
      const rect = readGeometry(course.objectAt(address)).base;
      if (rect.y + rect.height > rowTop - 16) {
        course.setGeometry(address, { height: Math.max(40, rowTop - 16 - rect.y) });
      }
    }
  }
  layers.forEach((layer, index) => {
    const button = planned.texts.find((text) => text.role === 'button' && text.layer === index);
    const points = planned.texts.filter(
      (text) => text.role === 'layerPoint' && text.layer === index,
    );
    if (!button || !usable(button)) {
      if (button) record(button, base, null);
      for (const point of points) record(point, base, null);
      return;
    }
    const layerId = course.addLayer(slideId, layer.name);
    course.layer(slideId, layerId).set('outline', true);
    const scale = stage.width / 1280;
    const width = Math.round(260 * scale);
    const rect: Rect = {
      x: Math.round((80 + index * 290) * scale),
      y: rowTop,
      width,
      height: Math.round(56 * (stage.height / 720)),
      rotation: 0,
    };
    const opener = course.addObject(slideId, base, {
      type: 'button',
      name: `${layer.name} button`,
      rect,
      geometryOverrides: mirrored(course, rect),
      content: bilingual(button),
    });
    mark(course, slideId, base, opener, 'button');
    opened.set(layer.name, { button: opener, layer: layerId });
    const show = course.addTrigger(slideId, base, {
      event: { type: 'click', target: { kind: 'object', objectId: opener } },
      actions: [{ type: 'showLayer', layerId }],
    });
    (getEntity(course.layer(slideId, base), 'triggers')?.get(show) as YEntity | undefined)?.set(
      'outline',
      true,
    );
    record(button, base, opener);

    // The layer: a panel, its points and a Close button, centred so Arabic needs no change.
    const panel = {
      x: Math.round(stage.width * 0.15),
      y: Math.round(stage.height * 0.2),
      width: Math.round(stage.width * 0.7),
      height: Math.round(stage.height * 0.6),
      rotation: 0,
    };
    const back = course.addObject(slideId, layerId, {
      type: 'shape',
      name: 'Panel',
      rect: panel,
      decorative: true,
      style: {
        fill: roleColour('background'),
        stroke: roleColour('primary'),
        strokeWidth: 2,
        cornerRadius: 12,
      },
    });
    mark(course, slideId, layerId, back, 'panel');
    const ready = points.filter(usable);
    for (const point of points.filter((p) => !usable(p))) record(point, layerId, null);
    if (ready.length) {
      // Heard on this layer: its recordings play when it opens (stage N).
      claimSegments(course, slideId, ready, layerId);
      const inner = {
        x: panel.x + 40,
        y: panel.y + 30,
        width: panel.width - 80,
        height: panel.height - 130,
        rotation: 0,
      };
      const layerGroups: FitGroup[] = [];
      const ids = placePoints(
        course,
        slideId,
        layerId,
        inner,
        ready,
        assets,
        undefined,
        !!outline.narration,
        `points on the layer "${layer.name}"`,
        layerGroups,
      );
      fitGroups(course, slideId, layerId, layerGroups, assets);
      ready.forEach((text, i) => {
        record(text, layerId, ids[i] ?? ids[0] ?? null);
      });
    }
    const closeRect = {
      x: Math.round(stage.width / 2 - 80 * scale),
      y: panel.y + panel.height - Math.round(80 * (stage.height / 720)),
      width: Math.round(160 * scale),
      height: rect.height,
      rotation: 0,
    };
    const close = course.addObject(slideId, layerId, {
      type: 'button',
      name: 'Close button',
      rect: closeRect,
      content: { en: paragraph(CLOSE.en), ar: paragraph(CLOSE.ar) },
    });
    mark(course, slideId, layerId, close, 'close');
    course.addTrigger(slideId, layerId, {
      event: { type: 'click', target: { kind: 'object', objectId: close } },
      actions: [{ type: 'hideLayer', layerId }],
    });
  });
  if (planned.rules) applyRules(course, slideId, base, planned.rules, opened);
  // After the layers, so their buttons can be the right answer (stage V).
  applyGraded(course, slideId, planned.rules?.graded);
  return built;
}

/**
 * Stage T: the outline's conditions on Next, which replace the slide's Next conditions (the
 * slide remembers, so the next build can take them off again), and the layers a variable
 * change opens.
 */
function applyRules(
  course: CourseDoc,
  slideId: string,
  base: string,
  rules: PlannedRules,
  opened: ReadonlyMap<string, { button: string; layer: string }>,
) {
  const conditions = rules.next.flatMap((rule): Condition[] => {
    if ('variableId' in rule) {
      return [{ variableId: rule.variableId, operator: rule.operator, value: rule.value }];
    }
    const button = opened.get(rule.opened)?.button;
    return button ? [{ kind: 'state', objectId: button, is: true, state: 'visited' }] : [];
  });
  if (conditions.length) {
    for (const triggerId of nextTriggers(course, slideId, base)) {
      course.updateTrigger(slideId, base, triggerId, { conditions, match: rules.match });
    }
    course.slide(slideId).set('outlineNext', true);
  }
  for (const rule of rules.onChange) {
    const layer = opened.get(rule.show)?.layer;
    if (!layer) continue;
    markTrigger(
      course,
      slideId,
      base,
      course.addTrigger(slideId, base, {
        event: { type: 'variableChange', variableId: rule.variableId },
        actions: [{ type: 'showLayer', layerId: layer }],
      }),
    );
  }
}

/**
 * Stage V: the outline's "graded", which makes the slide a graded question with these
 * conditions as its right answer; the slide remembers, so an outline without "graded" stops
 * grading it again. Graded slides made in Haoua are never planned here.
 */
function applyGraded(
  course: CourseDoc,
  slideId: string,
  graded: NonNullable<PlannedRules['graded']> | undefined,
) {
  const slide = course.slide(slideId);
  const byOutline = slide.get('outlineGraded') === true;
  if (!graded) {
    if (byOutline) {
      course.stopGrading(slideId);
      slide.delete('outlineGraded');
    }
    return;
  }
  const openers = layerOpeners(course, slideId);
  const conditions = graded.when.flatMap((rule): Condition[] => {
    if ('variableId' in rule) {
      return [{ variableId: rule.variableId, operator: rule.operator, value: rule.value }];
    }
    const button = openers.get(rule.opened);
    return button ? [{ kind: 'state', objectId: button, is: true, state: 'visited' }] : [];
  });
  if (!byOutline) course.makeGraded(slideId);
  course.updateQuestion(slideId, { correctWhen: { conditions, match: graded.match } });
  slide.set('outlineGraded', true);
}

/** Each layer's name and the base layer button that shows it. */
function layerOpeners(course: CourseDoc, slideId: string): Map<string, string> {
  const base = course.baseLayerId(slideId);
  const names = new Map(
    course.layerIds(slideId).map((id) => [id, String(course.layer(slideId, id).get('name') ?? '')]),
  );
  const triggers = getEntity(course.layer(slideId, base), 'triggers');
  const openers = new Map<string, string>();
  for (const triggerId of course.triggerIds(slideId, base)) {
    const trigger = triggers?.get(triggerId) as YEntity | undefined;
    const event = trigger?.get('event') as TriggerEvent | undefined;
    const actions = (trigger?.get('actions') as Action[] | undefined) ?? [];
    if (event?.type !== 'click' || event.target.kind !== 'object') continue;
    for (const action of actions) {
      const name = action.type === 'showLayer' ? names.get(action.layerId) : undefined;
      if (name && !openers.has(name)) openers.set(name, event.target.objectId);
    }
  }
  return openers;
}

/** The slide's "When the learner clicks Next" triggers. */
function nextTriggers(course: CourseDoc, slideId: string, base: string): string[] {
  const triggers = getEntity(course.layer(slideId, base), 'triggers');
  return course.triggerIds(slideId, base).filter((triggerId) => {
    const event = (triggers?.get(triggerId) as YEntity | undefined)?.get('event') as
      | { type?: string; target?: { kind?: string; button?: string } }
      | undefined;
    return (
      event?.type === 'click' && event.target?.kind === 'player' && event.target.button === 'next'
    );
  });
}

/** Each segment is heard where its words are put: the slide, or the layer (stage N). */
function claimSegments(
  course: CourseDoc,
  slideId: string,
  texts: readonly PlannedOutlineText[],
  layerId: string | null,
) {
  const codes = new Set(
    texts.map((text) => text.found.en?.code).filter((code): code is string => !!code),
  );
  for (const segment of course.segments(slideId)) {
    if (codes.has(segment.code) && segment.layerId !== layerId)
      course.setSegmentLayer(segment.id, layerId);
  }
}

/**
 * Points in a rect: one box of bullets, or, when any point has an icon, a row each with its
 * icon at the start side. Returns the boxes, in the points' order.
 */
/** The text size of a box's text, in slide pixels. */
function textSize(course: CourseDoc, slideId: string, layerId: string, objectId: string): number {
  const style = course.object(slideId, layerId, objectId).get('style') as
    | { text?: { size?: number } }
    | undefined;
  return style?.text?.size ?? POINT_SIZE;
}

/**
 * Session 3 (ADR 0049): shrinks a box's text, two pixels at a time, until it fits `height` in
 * every language or reaches `min`. Returns the languages it still doesn't fit.
 */
function shrinkToFit(
  course: CourseDoc,
  slideId: string,
  layerId: string,
  objectId: string,
  height: number,
  min: number,
  assets: OutlineAssets,
): Language[] {
  const measure = assets.measure;
  if (!measure) return [];
  let size = textSize(course, slideId, layerId, objectId);
  for (;;) {
    const over = LANGUAGES.filter(
      (language) =>
        (measure(course, slideId, [objectId], language).get(objectId) ?? 0) > height + 2,
    );
    if (!over.length || size <= min) return over;
    size = Math.max(min, size - 2);
    course.setStyle({ slideId, layerId, objectId }, { text: { size } });
  }
}

/** Points placed on a layer, waiting to be fitted: one box of bullets, or rows with icons. */
export type FitGroup = { part: string; rect: Rect } & (
  | { box: string }
  | { rows: ReadonlyArray<{ text: string; icon: string | null }>; iconSize: number }
);

/**
 * Session 3 (ADR 0049): points sized by their text, in each language. A box of bullets must
 * hold its text; rows are each as tall as their text (or icon), a gap between them, from the
 * top of their place, Arabic rows with their own heights beside their mirrored places.
 *
 * Session 3 on 0.8.3: every group of points on the layer (both columns) shrinks together, two
 * pixels at a time to MIN_POINT_SIZE, to the size the one that needs it most fits at in every
 * language, so columns and points never end up in different sizes. Says which groups still
 * don't fit, per language.
 */
function fitGroups(
  course: CourseDoc,
  slideId: string,
  layerId: string,
  groups: readonly FitGroup[],
  assets: OutlineAssets,
): void {
  const measure = assets.measure;
  if (!measure || !groups.length) return;
  const boxes = (group: FitGroup) => ('box' in group ? [group.box] : group.rows.map((r) => r.text));
  const heightsOf = (group: FitGroup, language: Language) => {
    const ids = boxes(group);
    const measured = measure(course, slideId, ids, language);
    return ids.map((id) => Math.ceil(measured.get(id) ?? 0));
  };
  const needed = (group: FitGroup, heights: readonly number[]) =>
    'box' in group
      ? (heights[0] ?? 0)
      : heights.reduce((sum, height) => sum + Math.max(height, group.iconSize), 0) +
        ROW_GAP * (group.rows.length - 1);
  const over = (group: FitGroup, language: Language) =>
    needed(group, heightsOf(group, language)) > group.rect.height + 2;
  let size = POINT_SIZE;
  const setSize = () => {
    for (const group of groups) {
      for (const objectId of boxes(group))
        course.setStyle({ slideId, layerId, objectId }, { text: { size } });
    }
  };
  while (
    size > MIN_POINT_SIZE &&
    groups.some((group) => LANGUAGES.some((language) => over(group, language)))
  ) {
    size = Math.max(MIN_POINT_SIZE, size - 2);
    setSize();
  }
  const line = Math.round(size * 1.4);
  for (const group of groups) {
    for (const language of LANGUAGES) {
      if (over(group, language)) assets.misfit?.(slideId, group.part, language);
      if ('box' in group) continue;
      const heights = heightsOf(group, language);
      let y = group.rect.y;
      group.rows.forEach((row, index) => {
        const height = Math.max(heights[index] ?? 0, group.iconSize);
        // English is the shared geometry; Arabic its own, beside its mirrored place.
        const target = language === 'en' ? undefined : language;
        course.setGeometry({ slideId, layerId, objectId: row.text }, { y, height }, target);
        if (row.icon) {
          const iconY = y + Math.max(0, Math.round((line - group.iconSize) / 2));
          course.setGeometry({ slideId, layerId, objectId: row.icon }, { y: iconY }, target);
        }
        y += height + ROW_GAP;
      });
    }
  }
}

function placePoints(
  course: CourseDoc,
  slideId: string,
  layerId: string,
  rect: Rect,
  texts: readonly PlannedOutlineText[],
  assets: OutlineAssets,
  preset: AnimationPreset | undefined,
  narration: boolean,
  /** How the review names these points when they don't fit: "points", "second column"… */
  part: string,
  /** Where the points go to be fitted, with the other points on their layer. */
  groups: FitGroup[],
): string[] {
  const address = (objectId: string) => ({ slideId, layerId, objectId });
  const codes = (language: Language) => texts.map((text) => text.found[language]?.code ?? null);
  const withIcons = texts.some((text) => text.icon && assets.glyph(text.icon));
  if (!withIcons) {
    const content = Object.fromEntries(
      LANGUAGES.map((language) => [
        language,
        [{ type: 'bulletList', items: texts.map((text) => richOf(text, language)) }],
      ]),
    ) as Record<Language, RichText>;
    const id = course.addObject(slideId, layerId, {
      type: 'text',
      name: 'Points',
      rect,
      geometryOverrides: mirrored(course, rect),
      content,
    });
    course.object(slideId, layerId, id).set('outline', 'points');
    if (part === SECOND_COLUMN) course.object(slideId, layerId, id).set('outlineColumn', 2);
    let animations: AnimationSpec[] = preset ? withPreset([], preset) : [];
    const first = codes('en').find(Boolean) ?? null;
    if (narration && first) {
      course.setStartsWith(address(id), { segment: first, offsetMs: 0 });
      // Each point enters as its segment is heard.
      const entrance =
        animations.find((spec) => spec.kind === 'entrance') ??
        (ANIMATION_PRESETS.pointsOneByOne as AnimationSpec);
      animations = [
        ...animations.filter((spec) => spec.kind !== 'entrance'),
        {
          ...entrance,
          byParagraph: {
            stepMs: 700,
            bySegment: true,
            segments: Object.fromEntries(LANGUAGES.map((language) => [language, codes(language)])),
          },
        },
      ];
    }
    if (animations.length) course.setAnimations(address(id), animations);
    // Session 3 (ADR 0049): smaller text, rather than text running out of its box.
    groups.push({ part, rect, box: id });
    return [id];
  }
  const rowHeight = Math.min(96, Math.floor(rect.height / texts.length));
  const iconSize = Math.max(32, Math.min(56, rowHeight - 16));
  const rows: Array<{ text: string; icon: string | null }> = [];
  const placed = texts.map((text, index) => {
    const y = rect.y + index * rowHeight;
    const glyph = text.icon ? assets.glyph(text.icon) : null;
    const textRect: Rect = {
      x: rect.x + iconSize + 16,
      y,
      width: rect.width - iconSize - 16,
      height: rowHeight,
      rotation: 0,
    };
    const id = course.addObject(slideId, layerId, {
      type: 'text',
      name: `Point ${index + 1}`,
      rect: textRect,
      geometryOverrides: mirrored(course, textRect),
      content: Object.fromEntries(
        LANGUAGES.map((language) => [language, richOf(text, language)]),
      ) as Record<Language, RichText>,
    });
    course.object(slideId, layerId, id).set('outline', 'point');
    if (part === SECOND_COLUMN) course.object(slideId, layerId, id).set('outlineColumn', 2);
    const ids = [id];
    if (glyph) {
      const iconRect: Rect = {
        x: rect.x,
        y: y + Math.round((rowHeight - iconSize) / 2),
        width: iconSize,
        height: iconSize,
        rotation: 0,
      };
      const icon = course.addObject(slideId, layerId, {
        type: 'icon',
        name: `${text.icon} icon`,
        rect: iconRect,
        geometryOverrides: mirrored(course, iconRect),
        decorative: true,
        glyph,
        colour: roleColour(text.colour ?? 'primary'),
      });
      course.object(slideId, layerId, icon).set('outline', 'icon');
      // Session 3 on 0.8.3: the icon's point, so the export pairs them exactly.
      course.object(slideId, layerId, icon).set('outlinePoint', id);
      if (part === SECOND_COLUMN) course.object(slideId, layerId, icon).set('outlineColumn', 2);
      ids.push(icon);
    }
    rows.push({ text: id, icon: ids[1] ?? null });
    // One by one: each row a little after the one before, or as its segment is heard.
    const code = text.found.en?.code ?? null;
    for (const objectId of ids) {
      if (narration && code)
        course.setStartsWith(address(objectId), { segment: code, offsetMs: 0 });
      else if (preset === 'pointsOneByOne')
        course.setTiming(address(objectId), { startMs: index * 700, endMs: null });
      const rowPreset = preset === 'pointsOneByOne' ? 'floatUp' : preset;
      // Session 3 on 0.8.3: the outline's own preset, which rows alone can't tell apart.
      if (preset && objectId === id)
        course.object(slideId, layerId, id).set('outlinePreset', preset);
      if (rowPreset) course.setAnimations(address(objectId), withPreset([], rowPreset));
    }
    return id;
  });
  // Session 3 (ADR 0049): each row as tall as its text, in each language.
  groups.push({ part, rect, rows, iconSize });
  return placed;
}

/** For the review: an object's outline role, if an outline built it. */
export function outlineRole(object: YEntity): string | null {
  return getString(object, 'outline') || null;
}
