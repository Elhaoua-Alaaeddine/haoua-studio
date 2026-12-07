import {
  EMPHASIS_EFFECTS,
  type EmphasisEffect,
  LANGUAGES,
  type Language,
  plainText,
  type RichText,
} from '@haoua/course-format';
import type { CourseDoc } from '../course-doc';
import type { LayoutId } from '../layouts';
import { readLocalized } from '../localized';
import type { SlideNavigation } from '../navigation';
import { readContent } from '../read';
import { getEntity } from '../roots';
import type { Segment } from '../script';
import type { AnimationPreset } from '../timeline';
import { projectVideos } from '../video';
import {
  LAYOUT_IDS,
  LAYOUT_ROOM,
  NAVIGATION_BUTTONS,
  OUTLINE_FORMAT,
  OUTLINE_OPERATORS,
  OUTLINE_VERSION,
  type Outline,
  type OutlineCondition,
  type OutlineEmphasis,
  type OutlineLayer,
  type OutlineNavigation,
  type OutlineOperator,
  type OutlinePath,
  type OutlinePathPart,
  type OutlinePoint,
  type OutlineSlide,
  type OutlineText,
  PATH_PARTS,
  PATH_TOWARDS,
  PRESET_IDS,
  ROLE_IDS,
} from './format';
import { splitLinks, withLinks } from './links';
import { marksQuestion, type PlannedOutlineQuestion, planQuestion } from './question';
import { closestPassage, findSpan, likeness } from './verbatim';

/**
 * Reading an outline (stage O, ADR 0016): every problem in plain words that say where, written
 * so the author can paste them back to the assistant; then each on-screen string found in its
 * slide's script, leniently, with the script's exact words ready for the slide.
 */
export interface OutlineMessage {
  /** The slide's place in the outline, from 1; none for the outline as a whole. */
  slide?: number;
  text: string;
}

/** Where a string was found: the script's exact words and the passage around them. */
export interface Found {
  /** The segment's code, or null for the slide's title from the script. */
  code: string | null;
  /** The script's words, exactly. */
  exact: string;
  /** The segment's whole text, with the span inside it. */
  context: string;
  start: number;
  end: number;
  /** The segment's own text, formatting included, when the whole of it matched. */
  rich: RichText | null;
  /** The text is in another segment than its `source` said. */
  movedFrom: string | null;
}

export type TextRole =
  | 'title'
  | 'subtitle'
  | 'point'
  | 'secondColumn'
  | 'button'
  | 'layerPoint'
  | 'confirm'
  /** Phase 5: a table cell. */
  | 'cell'
  /** Stage AD: a question's parts. */
  | 'prompt'
  | 'choice'
  | 'place'
  | 'answer'
  | 'feedback';

export interface PlannedOutlineText {
  role: TextRole;
  /** The point's or layer's place, from 0. */
  index: number;
  layer?: number;
  /** How the author refers to it: "point 2", "layer 1, button". */
  label: string;
  typed: OutlineText;
  found: Record<Language, Found | null>;
  closest: Record<Language, string | null>;
  icon?: string;
  colour?: OutlinePoint['colour'];
  object?: string;
  /** Phase 5: a table cell's row and column, from 0. */
  cell?: [number, number];
}

export interface PlannedOutlineSlide {
  /** The slide's place in the outline, from 1. */
  place: number;
  slideId: string;
  layout: LayoutId | 'custom';
  outline: OutlineSlide;
  texts: PlannedOutlineText[];
  /** Set when the outline shows or hides the course background and that is a change. */
  hideBackground?: boolean;
  /** Set when the outline changes how the slide comes in (stage R). */
  transition?: 'fade' | 'none';
  /** Stage T: the outline's "next" and "onVariableChange", by variable ID. */
  rules?: PlannedRules;
  /** Stage W: the slide's navigation, when the outline gives it. */
  navigation?: Partial<SlideNavigation>;
  /** Stage AD: the question the outline marks on this content slide. */
  question?: PlannedOutlineQuestion;
}

export interface PlannedRules {
  match: 'all' | 'any';
  next: Array<
    | { opened: string }
    | { variableId: string; operator: OutlineOperator; value: boolean | number | string }
  >;
  onChange: Array<{ variableId: string; show: string }>;
  /** Stage V: the slide's right answer, when the outline grades it. */
  graded?: { match: 'all' | 'any'; when: PlannedRules['next'] };
}

export interface OutlinePlan {
  slides: PlannedOutlineSlide[];
  /** Problems that stop the outline being built at all. */
  problems: OutlineMessage[];
  /** Strings not in the script: flagged and left out; the rest can still be built. */
  misses: OutlineMessage[];
  /** Strings found in another segment than their `source`: used, with a note. */
  notes: OutlineMessage[];
  /**
   * Stage AC: what the course would be like once built (courseAfterOutline): slides no learner
   * could reach, a course the LMS could never complete. Building still works.
   */
  course?: OutlineMessage[];
}

export interface OutlineContext {
  course: CourseDoc;
  /** Icon names the library has. */
  icons: ReadonlySet<string>;
  /** Illustration IDs the library has. */
  illustrations: ReadonlySet<string>;
}

const LANGUAGE_NAME: Record<Language, string> = { en: 'English', ar: 'Arabic' };
const quote = (text: string) => `"${text}"`;
const list = (items: readonly string[]) => items.map(quote).join(', ');

/** How many letters must change to turn `a` into `b`. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(
        (row[j] ?? 0) + 1,
        (next[j - 1] ?? 0) + 1,
        (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    row = next;
  }
  return row[b.length] ?? 0;
}

/** The closest name in `names`, to suggest: a slip of a letter or two, or a similar name. */
function nearest(name: string, names: Iterable<string>): string | null {
  let best: { name: string; score: number } | null = null;
  const wanted = name.toLowerCase();
  for (const candidate of names) {
    const slips = distance(wanted, candidate.toLowerCase());
    const score =
      slips <= Math.max(2, Math.floor(candidate.length / 4))
        ? 2 - slips / 10
        : likeness(wanted.replace(/-/g, ' '), candidate.replace(/-/g, ' '));
    if (!best || score > best.score) best = { name: candidate, score };
  }
  return best && best.score > 0.5 ? best.name : null;
}

/** Reads an outline's text: JSON, or JSON inside a Markdown code block, as assistants send it. */
export function parseOutline(text: string): { outline: unknown } | { problem: OutlineMessage } {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)?.[1];
  const source = (fenced ?? text).trim();
  try {
    return { outline: JSON.parse(source) };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return {
      problem: {
        text: `The outline isn't valid JSON (${reason}). Send the whole outline again as one JSON code block, with nothing left out.`,
      },
    };
  }
}

export function planOutline(value: unknown, context: OutlineContext): OutlinePlan {
  const plan: OutlinePlan = { slides: [], problems: [], misses: [], notes: [] };
  const problem = (text: string, slide?: number) =>
    plan.problems.push(slide === undefined ? { text } : { slide, text });
  if (!value || typeof value !== 'object') {
    problem('The outline must be a JSON object with "format", "version" and "slides".');
    return plan;
  }
  const outline = value as Partial<Outline>;
  if (outline.format !== OUTLINE_FORMAT || outline.version !== OUTLINE_VERSION) {
    problem(`"format" must be "${OUTLINE_FORMAT}" and "version" must be ${OUTLINE_VERSION}.`);
  }
  if (!Array.isArray(outline.slides) || outline.slides.length === 0) {
    problem('"slides" must be a list with at least one slide.');
    return plan;
  }

  const { course } = context;
  const slideIds = course.slideIds();
  const seen = new Set<string>();
  outline.slides.forEach((raw, index) => {
    const place = index + 1;
    const at = `Slide ${place}`;
    if (!raw || typeof raw !== 'object') {
      problem(`${at}: each slide must be a JSON object.`, place);
      return;
    }
    const slide = raw as OutlineSlide;
    const slideId = resolveSlide(slide, slideIds, course);
    if (!slideId) {
      problem(
        `${at}: Haoua can't tell which slide of the script this is. Keep the slide's "id" from the outline Haoua exported, and copy its points from that slide's "script".`,
        place,
      );
      return;
    }
    if (seen.has(slideId)) {
      problem(`${at}: the "id" ${quote(slideId)} is used twice. Each slide appears once.`, place);
      return;
    }
    seen.add(slideId);
    const kind = course.slide(slideId).get('kind');
    // A slide an outline graded (stage V) is still the outline's to change.
    const gradedByOutline = course.slide(slideId).get('outlineGraded') === true;
    const drawSlide = course.slide(slideId).get('draw') !== undefined;
    if ((kind === 'question' && !gradedByOutline) || kind === 'result' || drawSlide) {
      // Questions, results and draw slides (Phase 5) keep what the script import made of them.
      plan.slides.push({ place, slideId, layout: 'custom', outline: slide, texts: [] });
      return;
    }
    // Stage AE: a scenario video is the video team's file, its script the video's: kept as it is.
    if (course.isScenarioVideo(slideId)) {
      plan.slides.push({ place, slideId, layout: 'custom', outline: slide, texts: [] });
      return;
    }
    const segments = course.segments(slideId);
    // Stage AD: a question marked on a content slide is the slide's only content.
    if (marksQuestion(slide)) {
      const question = planQuestion(slide, place, course, slideId, segments, plan);
      plan.slides.push({
        place,
        slideId,
        layout: 'custom',
        outline: slide,
        texts: [],
        ...(question ? { question } : {}),
        ...(slide.navigation ? { navigation: navigationOf(slide.navigation) } : {}),
      });
      return;
    }
    checkSlide(slide, place, context, problem);
    // The slide's own title, as the script import gave it, can be on screen too.
    const titles = readLocalized(getEntity(course.slide(slideId), 'title'));
    // A custom slide's box whose words haven't changed is left alone: it may not be from a
    // script at all, like a language-choice slide.
    const changed = (item: { object?: string; typed: OutlineText }) =>
      slide.layout !== 'custom' ||
      !item.object ||
      !unchanged(course, slideId, item.object, item.typed);
    const texts = slideTexts(slide)
      .filter(changed)
      .map((item) => findText(item, segments, titles, `${at}, ${item.label}`, place, plan));
    const hideBackground =
      typeof slide.hideBackground === 'boolean' &&
      slide.hideBackground !== (course.slide(slideId).get('hideBackground') === true)
        ? { hideBackground: slide.hideBackground }
        : {};
    const fades = course.slide(slideId).get('transition') !== undefined;
    const transition =
      (slide.transition === 'fade' || slide.transition === 'none') &&
      (slide.transition === 'fade') !== fades
        ? { transition: slide.transition }
        : {};
    plan.slides.push({
      place,
      slideId,
      layout: slide.layout,
      outline: slide,
      texts,
      ...hideBackground,
      ...transition,
      ...(rulesOf(slide, course) ? { rules: rulesOf(slide, course) as PlannedRules } : {}),
      ...(slide.navigation ? { navigation: navigationOf(slide.navigation) } : {}),
    });
  });
  return plan;
}

/** True when a box already shows these words, in both languages. */
function unchanged(
  course: CourseDoc,
  slideId: string,
  objectId: string,
  typed: OutlineText,
): boolean {
  for (const layerId of [course.baseLayerId(slideId), ...course.layerIds(slideId)]) {
    if (!course.objectIds(slideId, layerId).includes(objectId)) continue;
    const content = readContent(course.object(slideId, layerId, objectId));
    const same = (a: string, b: string) =>
      a.replace(/\s+/g, ' ').trim() === b.replace(/\s+/g, ' ').trim();
    return LANGUAGES.every((language) => same(plainText(content[language]), typed[language]));
  }
  return false;
}

/** The slides an outline would change: designed ones, and custom ones with new words. */
export function changedSlides(plan: OutlinePlan): PlannedOutlineSlide[] {
  return plan.slides.filter(
    (slide) =>
      slide.layout !== 'custom' ||
      slide.texts.length > 0 ||
      slide.hideBackground !== undefined ||
      slide.transition !== undefined ||
      slide.rules !== undefined ||
      slide.question !== undefined,
  );
}

function resolveSlide(slide: OutlineSlide, slideIds: readonly string[], course: CourseDoc) {
  if (typeof slide.id === 'string' && slide.id)
    return slideIds.includes(slide.id) ? slide.id : null;
  // Without an ID, the slide whose script has every point's source.
  const sources = [
    ...(slide.points ?? []),
    ...(slide.secondColumn ?? []),
    ...(slide.layers ?? []).flatMap((layer) => layer.points ?? []),
  ]
    .map((point) => point?.source)
    .filter((source): source is string => typeof source === 'string');
  const owners = new Set(
    sources.flatMap((source) =>
      slideIds.filter((id) => course.segments(id).some((segment) => segment.code === source)),
    ),
  );
  return owners.size === 1 ? ([...owners][0] ?? null) : null;
}

function isText(value: unknown): value is OutlineText {
  return (
    !!value &&
    typeof value === 'object' &&
    typeof (value as OutlineText).en === 'string' &&
    typeof (value as OutlineText).ar === 'string'
  );
}

/** A course variable's ID by name, ignoring case. */
function variableNamed(course: CourseDoc, name: unknown): string | undefined {
  if (typeof name !== 'string') return undefined;
  const wanted = name.trim().toLowerCase();
  return course.variableIds().find((id) => course.variableName(id).toLowerCase() === wanted);
}

/** Stage T: the slide's "next" and "onVariableChange" with variable IDs, when it has any. */
function rulesOf(slide: OutlineSlide, course: CourseDoc): PlannedRules | null {
  if (!slide.next && !slide.onVariableChange && !slide.graded) return null;
  const conditions = (when: readonly OutlineCondition[]) =>
    when.flatMap((condition): PlannedRules['next'] => {
      if ('opened' in condition) return [{ opened: condition.opened }];
      const variableId = variableNamed(course, condition.variable);
      return variableId
        ? [{ variableId, operator: condition.operator ?? 'equals', value: condition.value }]
        : [];
    });
  const next = conditions(slide.next?.when ?? []);
  const onChange = (slide.onVariableChange ?? []).flatMap((rule) => {
    const variableId = variableNamed(course, rule.variable);
    return variableId ? [{ variableId, show: rule.show }] : [];
  });
  return {
    match: slide.next?.match === 'any' ? 'any' : 'all',
    next,
    onChange,
    ...(slide.graded
      ? {
          graded: {
            match: slide.graded.match === 'any' ? ('any' as const) : ('all' as const),
            when: conditions(slide.graded.when ?? []),
          },
        }
      : {}),
  };
}

/** Stage W: the outline's navigation as the slide's settings; what it leaves out is the default. */
function navigationOf(navigation: OutlineNavigation): Partial<SlideNavigation> {
  return {
    revisit:
      navigation.revisit === 'resume' || navigation.revisit === 'reset' ? navigation.revisit : null,
    hideButtons: (navigation.hide ?? []).filter((button) => NAVIGATION_BUTTONS.includes(button)),
    hideFromMenu: navigation.menu === false,
  };
}

/** Stage W: what can be wrong with "navigation". */
function checkNavigation(
  slide: OutlineSlide,
  at: string,
  place: number,
  problem: (text: string, slide?: number) => void,
): void {
  if (slide.navigation === undefined) return;
  const navigation = slide.navigation as Record<string, unknown>;
  if (!navigation || typeof navigation !== 'object' || Array.isArray(navigation)) {
    problem(`${at}: "navigation" must be an object.`, place);
    return;
  }
  if (
    navigation.revisit !== undefined &&
    navigation.revisit !== 'resume' &&
    navigation.revisit !== 'reset'
  ) {
    problem(`${at}: "revisit" must be "resume" or "reset".`, place);
  }
  if (
    navigation.hide !== undefined &&
    (!Array.isArray(navigation.hide) ||
      navigation.hide.some((button) => !NAVIGATION_BUTTONS.includes(button as 'next')))
  ) {
    problem(`${at}: "hide" must be a list of: ${list(NAVIGATION_BUTTONS)}.`, place);
  }
  if (navigation.menu !== undefined && typeof navigation.menu !== 'boolean') {
    problem(`${at}: "menu" must be true or false.`, place);
  }
}

/** Stage T: conditions on Next and layers opened by a variable, by names the slide has. */
function checkRules(
  slide: OutlineSlide,
  at: string,
  place: number,
  context: OutlineContext,
  problem: (text: string, slide?: number) => void,
): void {
  const layerNames = new Set((slide.layers ?? []).map((layer) => layer?.name));
  const names = context.course.variableIds().map((id) => context.course.variableName(id));
  const checkVariable = (label: string, name: unknown) => {
    if (variableNamed(context.course, name)) return;
    problem(
      names.length
        ? `${label}: the course has no variable ${quote(String(name))}. Use one of: ${list(names)}.`
        : `${label}: the course has no variables yet; leave this out.`,
      place,
    );
  };
  const checkLayer = (label: string, name: unknown) => {
    if (!layerNames.has(name as string)) {
      problem(`${label}: ${quote(String(name))} isn't one of this slide's "layers".`, place);
    }
  };
  if (slide.next !== undefined && slide.scrolling)
    problem(
      `${at}: "next" and "scrolling" can't go together; "scrolling" already decides when Next works.`,
      place,
    );
  // "next" (stage T) and "graded" (stage V) take the same conditions.
  for (const key of ['next', 'graded'] as const) {
    if (slide[key] === undefined) continue;
    const rule = slide[key] as { match?: unknown; when?: unknown };
    if (rule.match !== undefined && rule.match !== 'all' && rule.match !== 'any') {
      problem(`${at}: "match" must be "all" or "any".`, place);
    }
    if (!Array.isArray(rule.when) || rule.when.length === 0) {
      problem(`${at}: "${key}" needs "when", a list of conditions.`, place);
    } else {
      rule.when.forEach((raw: unknown, index: number) => {
        const label = `${at}, ${key} condition ${index + 1}`;
        const condition = (raw ?? {}) as Record<string, unknown>;
        if ('opened' in condition) checkLayer(label, condition.opened);
        else if ('variable' in condition) {
          checkVariable(label, condition.variable);
          if (
            condition.operator !== undefined &&
            !OUTLINE_OPERATORS.includes(condition.operator as OutlineOperator)
          ) {
            problem(`${label}: "operator" must be one of: ${list(OUTLINE_OPERATORS)}.`, place);
          }
          if (!['boolean', 'number', 'string'].includes(typeof condition.value)) {
            problem(`${label}: "value" must be true, false, a number or text.`, place);
          }
        } else
          problem(
            `${label}: use { "opened": layer name } or { "variable": name, "value": … }.`,
            place,
          );
      });
    }
  }
  if (slide.onVariableChange !== undefined) {
    if (!Array.isArray(slide.onVariableChange)) {
      problem(`${at}: "onVariableChange" must be a list.`, place);
      return;
    }
    slide.onVariableChange.forEach((raw, index) => {
      const label = `${at}, onVariableChange ${index + 1}`;
      checkVariable(label, raw?.variable);
      checkLayer(label, raw?.show);
    });
  }
}

/** Stage AA: which part is emphasised, how, and when. */
function checkEmphasis(
  slide: OutlineSlide,
  at: string,
  place: number,
  problem: (text: string, slide?: number) => void,
): void {
  if (slide.emphasis === undefined) return;
  if (!Array.isArray(slide.emphasis)) {
    problem(`${at}: "emphasis" must be a list.`, place);
    return;
  }
  if (slide.layout === 'custom' && slide.emphasis.length > 0) {
    problem(
      `${at}: "emphasis" works with a layout, not "custom". Choose a layout, or leave "emphasis" out.`,
      place,
    );
    return;
  }
  slide.emphasis.forEach((raw, index) => {
    const label = `${at}, emphasis ${index + 1}`;
    const item = (raw ?? {}) as Partial<OutlineEmphasis>;
    if (!PATH_PARTS.includes(item.part as OutlinePathPart)) {
      problem(`${label}: "part" must be one of: ${list(PATH_PARTS)}.`, place);
    } else {
      const has =
        item.part === 'title'
          ? !!slide.title
          : item.part === 'points'
            ? !!slide.points?.length
            : !!slide.illustration;
      if (!has)
        problem(`${label}: the slide has no ${quote(item.part as string)} to emphasise.`, place);
    }
    if (!EMPHASIS_EFFECTS.includes(item.effect as EmphasisEffect)) {
      problem(`${label}: "effect" must be one of: ${list(EMPHASIS_EFFECTS)}.`, place);
    }
    if (
      item.after !== undefined &&
      (typeof item.after !== 'number' ||
        !Number.isFinite(item.after) ||
        item.after < 0 ||
        item.after > 600)
    ) {
      problem(`${label}: "after" is a number of seconds, from 0 to 600.`, place);
    }
  });
}

/** Stage R: what moves, along what, towards which side, and how far. */
function checkPaths(
  slide: OutlineSlide,
  at: string,
  place: number,
  problem: (text: string, slide?: number) => void,
): void {
  if (slide.paths === undefined) return;
  if (!Array.isArray(slide.paths)) {
    problem(`${at}: "paths" must be a list.`, place);
    return;
  }
  if (slide.layout === 'custom' && slide.paths.length > 0) {
    problem(
      `${at}: "paths" work with a layout, not "custom". Choose a layout, or leave "paths" out.`,
      place,
    );
    return;
  }
  if (slide.paths.length > 3) {
    problem(`${at}: at most 3 "paths"; there are ${slide.paths.length}.`, place);
  }
  slide.paths.forEach((raw, index) => {
    const label = `${at}, path ${index + 1}`;
    const path = (raw ?? {}) as Partial<OutlinePath>;
    if (!PATH_PARTS.includes(path.part as OutlinePathPart)) {
      problem(`${label}: "part" must be one of: ${list(PATH_PARTS)}.`, place);
    } else {
      const has =
        path.part === 'title'
          ? !!slide.title
          : path.part === 'points'
            ? !!slide.points?.length
            : !!slide.illustration;
      if (!has) problem(`${label}: the slide has no ${quote(path.part as string)} to move.`, place);
    }
    if (path.shape !== 'line' && path.shape !== 'arc') {
      problem(`${label}: "shape" must be "line" or "arc".`, place);
    }
    if (!PATH_TOWARDS.includes(path.toward as OutlinePath['toward'])) {
      problem(`${label}: "toward" must be one of: ${list(PATH_TOWARDS)}.`, place);
    }
    if (path.distance !== undefined && path.distance !== 'short' && path.distance !== 'long') {
      problem(`${label}: "distance" must be "short" or "long".`, place);
    }
  });
}

function checkSlide(
  slide: OutlineSlide,
  place: number,
  context: OutlineContext,
  problem: (text: string, slide?: number) => void,
): void {
  const at = `Slide ${place}`;
  const layout = slide.layout;
  if (layout !== 'custom' && !LAYOUT_IDS.includes(layout)) {
    const near = typeof layout === 'string' ? nearest(layout, LAYOUT_IDS) : null;
    problem(
      `${at}: "layout" is ${quote(String(layout))}, which Haoua doesn't have.${near ? ` Did you mean ${quote(near)}?` : ''} Use one of: ${list([...LAYOUT_IDS, 'custom'])}.`,
      place,
    );
    return;
  }
  const points = slide.points ?? [];
  const second = slide.secondColumn ?? [];
  for (const [name, value] of [
    ['points', slide.points],
    ['secondColumn', slide.secondColumn],
    ['layers', slide.layers],
  ] as const) {
    if (value !== undefined && !Array.isArray(value)) {
      problem(`${at}: "${name}" must be a list.`, place);
    }
  }
  for (const [name, value] of [
    ['title', slide.title],
    ['subtitle', slide.subtitle],
  ] as const) {
    if (value !== undefined && !isText(value)) {
      problem(`${at}: "${name}" must have "en" and "ar", each a string.`, place);
    }
  }
  // Phase 5: a table, in the place for points.
  if (slide.table !== undefined) {
    const rows = slide.table?.rows;
    const width = Array.isArray(rows) && Array.isArray(rows[0]) ? rows[0].length : 0;
    if (!Array.isArray(rows) || rows.length === 0 || !rows.every(Array.isArray)) {
      problem(`${at}: "table" needs "rows", a list of rows, each a list of cells.`, place);
    } else if (rows.length > 20 || width > 8 || width === 0) {
      problem(`${at}: a table has 1 to 20 rows and 1 to 8 columns.`, place);
    } else if (!rows.every((row) => row.length === width)) {
      problem(`${at}: every row of the table needs the same number of cells (${width}).`, place);
    } else if (points.length > 0) {
      problem(`${at}: a slide has a table or points, not both.`, place);
    } else if (layout === 'custom' || LAYOUT_ROOM[layout].points === 0) {
      problem(`${at}: a table goes in the layout's place for points; "${layout}" has none.`, place);
    }
  }
  if (layout !== 'custom') {
    const room = LAYOUT_ROOM[layout];
    // Scrolling points (stage S) can be as many as the policy has.
    if (Array.isArray(points) && points.length > room.points && !slide.scrolling) {
      problem(
        room.points === 0
          ? `${at}: the layout "${layout}" has no room for points. Use another layout, or a "subtitle".`
          : `${at}: the layout "${layout}" has room for ${room.points} points; there are ${points.length}. Use fewer points, or put some on a layer (click to reveal).`,
        place,
      );
    }
    if (Array.isArray(second) && second.length > room.secondColumn) {
      problem(
        room.secondColumn === 0
          ? `${at}: only the layout "titleTwoColumns" has a "secondColumn".`
          : `${at}: the second column has room for ${room.secondColumn} points; there are ${second.length}.`,
        place,
      );
    }
    if (slide.illustration !== undefined && !room.picture) {
      problem(
        `${at}: the layout "${layout}" has no place for an illustration. Use "titlePointsIllustration", "titleIllustrationPoints" or "pictureAndText", or leave "illustration" out.`,
        place,
      );
    }
    if (slide.subtitle !== undefined && !room.subtitle) {
      problem(`${at}: only the layout "sectionTitle" has a "subtitle".`, place);
    }
  }
  // Stage Y: a video the project already has, in the picture's place.
  if (slide.video !== undefined) {
    const videos = projectVideos(context.course.roots.assets).map((video) => video.name);
    const layout = slide.layout;
    if (slide.illustration !== undefined) {
      problem(`${at}: a slide has room for a "video" or an "illustration", not both.`, place);
    } else if (layout === 'custom' || !LAYOUT_ROOM[layout]?.picture) {
      problem(
        `${at}: the layout "${layout}" has no place for a video. Use "titlePointsIllustration", "titleIllustrationPoints" or "pictureAndText", or leave "video" out.`,
        place,
      );
    } else if (!videos.includes(String(slide.video))) {
      problem(
        videos.length
          ? `${at}: the project has no video called ${quote(String(slide.video))}. Use one of: ${list(videos)}, or leave it out.`
          : `${at}: the project has no videos yet. Add the video in Haoua Studio first (Video… above a slide), export the outline again, then use its name; or leave "video" out.`,
        place,
      );
    }
  }
  if (slide.illustration !== undefined && !context.illustrations.has(slide.illustration)) {
    problem(
      `${at}: the illustration ${quote(String(slide.illustration))} isn't in the library. Use one of: ${list([...context.illustrations])}, or leave it out.`,
      place,
    );
  }
  for (const [part, preset] of Object.entries(slide.animation ?? {})) {
    if (!['title', 'points', 'illustration'].includes(part)) {
      problem(
        `${at}: "animation" can have "title", "points" and "illustration"; not ${quote(part)}.`,
        place,
      );
    } else if (!PRESET_IDS.includes(preset as AnimationPreset)) {
      problem(
        `${at}: the animation ${quote(String(preset))} isn't a preset Haoua has. Use one of: ${list(PRESET_IDS)}.`,
        place,
      );
    } else if (preset === 'pointsOneByOne' && part !== 'points') {
      problem(`${at}: "pointsOneByOne" is for "points" only.`, place);
    }
  }
  if (slide.narration !== undefined && typeof slide.narration !== 'boolean') {
    problem(`${at}: "narration" must be true or false.`, place);
  }
  if (slide.hideBackground !== undefined && typeof slide.hideBackground !== 'boolean') {
    problem(`${at}: "hideBackground" must be true or false.`, place);
  }
  if (
    slide.transition !== undefined &&
    slide.transition !== 'fade' &&
    slide.transition !== 'none'
  ) {
    problem(`${at}: "transition" must be "fade" or "none".`, place);
  }
  checkPaths(slide, at, place, problem);
  checkEmphasis(slide, at, place, problem);
  checkRules(slide, at, place, context, problem);
  checkNavigation(slide, at, place, problem);
  if (slide.scrolling !== undefined) {
    const scrolling = slide.scrolling as unknown;
    if (!scrolling || typeof scrolling !== 'object') {
      problem(`${at}: "scrolling" must be an object, such as {} or { "confirm": … }.`, place);
    } else if (layout !== 'titleAndBody') {
      problem(`${at}: "scrolling" works with the layout "titleAndBody".`, place);
    } else if (!Array.isArray(slide.points) || slide.points.length === 0) {
      problem(`${at}: "scrolling" needs "points" to scroll.`, place);
    }
    const confirm =
      scrolling && typeof scrolling === 'object'
        ? (scrolling as { confirm?: unknown }).confirm
        : undefined;
    if (confirm !== undefined && !isText(confirm)) {
      problem(`${at}: "confirm" must have "en" and "ar", each a string.`, place);
    }
  }
  const checkPoint = (point: OutlinePoint, label: string) => {
    if (!isText(point)) {
      problem(`${at}, ${label}: each point must have "en" and "ar", each a string.`, place);
      return;
    }
    if (point.icon !== undefined && !context.icons.has(point.icon)) {
      const near = nearest(point.icon, context.icons);
      problem(
        `${at}, ${label}: the icon ${quote(point.icon)} isn't one Haoua has.${near ? ` Did you mean ${quote(near)}?` : ''} Use a name from the guide's icon list.`,
        place,
      );
    }
    if (point.colour !== undefined && !ROLE_IDS.includes(point.colour)) {
      problem(`${at}, ${label}: "colour" must be one of: ${list(ROLE_IDS)}.`, place);
    }
    if (point.colour !== undefined && point.icon === undefined) {
      problem(
        `${at}, ${label}: "colour" colours the point's icon; give it an "icon" too, or leave "colour" out.`,
        place,
      );
    }
  };
  if (Array.isArray(points)) {
    points.forEach((point, i) => {
      checkPoint(point, `point ${i + 1}`);
    });
  }
  if (Array.isArray(second)) {
    second.forEach((point, i) => {
      checkPoint(point, `second column, point ${i + 1}`);
    });
  }
  if (Array.isArray(slide.layers)) {
    if (layout === 'custom' && slide.layers.length) {
      problem(
        `${at}: a "custom" slide keeps its own layers; give it a layout to add layers.`,
        place,
      );
    }
    slide.layers.forEach((layer: OutlineLayer, i) => {
      const where = `layer ${i + 1}`;
      if (
        !layer ||
        typeof layer !== 'object' ||
        typeof layer.name !== 'string' ||
        !layer.name.trim()
      ) {
        problem(`${at}, ${where}: each layer needs a "name", for the author.`, place);
        return;
      }
      if (!isText(layer.button)) {
        problem(
          `${at}, ${where}: "button" must have "en" and "ar": the words on the button that opens it, from the script.`,
          place,
        );
      }
      if (!Array.isArray(layer.points) || layer.points.length === 0) {
        problem(`${at}, ${where}: "points" must list what the layer shows.`, place);
      } else if (layer.points.length > 6) {
        problem(
          `${at}, ${where}: a layer has room for 6 points; there are ${layer.points.length}.`,
          place,
        );
      } else {
        layer.points.forEach((point, j) => {
          checkPoint(point, `${where}, point ${j + 1}`);
        });
      }
    });
    if (slide.layers.length > 4) {
      problem(
        `${at}: a slide has room for 4 reveal buttons; there are ${slide.layers.length} layers.`,
        place,
      );
    }
  }
}

/** Every on-screen string of a slide, with how to refer to it. */
function slideTexts(
  slide: OutlineSlide,
): Array<Omit<PlannedOutlineText, 'found' | 'closest'> & { source?: string }> {
  const items: Array<Omit<PlannedOutlineText, 'found' | 'closest'> & { source?: string }> = [];
  const add = (
    role: TextRole,
    index: number,
    label: string,
    text: unknown,
    extra: Partial<PlannedOutlineText> = {},
  ) => {
    if (!isText(text)) return;
    const source = (text as { source?: unknown }).source;
    items.push({
      role,
      index,
      label,
      typed: { en: text.en, ar: text.ar },
      ...(typeof source === 'string' ? { source } : {}),
      ...extra,
    });
  };
  add('title', 0, 'title', slide.title);
  add('subtitle', 0, 'subtitle', slide.subtitle);
  const point = (role: TextRole, prefix: string, layer?: number) => (p: OutlinePoint, i: number) =>
    add(role, i, `${prefix}point ${i + 1}`, p, {
      ...(typeof p?.icon === 'string' ? { icon: p.icon } : {}),
      ...(p?.colour ? { colour: p.colour } : {}),
      ...(typeof p?.object === 'string' ? { object: p.object } : {}),
      ...(layer !== undefined ? { layer } : {}),
    });
  if (Array.isArray(slide.points)) slide.points.forEach(point('point', ''));
  if (Array.isArray(slide.secondColumn))
    slide.secondColumn.forEach(point('secondColumn', 'second column, '));
  add('confirm', 0, 'scrolling, confirm button', slide.scrolling?.confirm);
  if (Array.isArray(slide.table?.rows)) {
    let index = 0;
    slide.table.rows.forEach((row, r) => {
      if (!Array.isArray(row)) return;
      row.forEach((cell, c) => {
        add('cell', index++, `table, row ${r + 1}, column ${c + 1}`, cell, { cell: [r, c] });
      });
    });
  }
  if (Array.isArray(slide.layers)) {
    slide.layers.forEach((layer, i) => {
      add('button', i, `layer ${i + 1}, button`, layer?.button, { layer: i });
      if (Array.isArray(layer?.points))
        layer.points.forEach(point('layerPoint', `layer ${i + 1}, `, i));
    });
  }
  return items;
}

/**
 * Finds a string in its slide's script in both languages. The segment `source` names comes
 * first, then the nearest segments to it, then the slide's title.
 */
export function findText(
  item: Omit<PlannedOutlineText, 'found' | 'closest'> & { source?: string },
  segments: readonly Segment[],
  titles: Record<Language, string>,
  where: string,
  place: number,
  plan: OutlinePlan,
): PlannedOutlineText {
  const { source, ...rest } = item;
  const sourceAt = segments.findIndex((segment) => segment.code === source);
  const order = segments
    .map((segment, index) => ({
      segment,
      distance: sourceAt < 0 ? index : Math.abs(index - sourceAt),
    }))
    .sort((a, b) => a.distance - b.distance)
    .map(({ segment }) => segment);
  const found = {} as Record<Language, Found | null>;
  const closest = {} as Record<Language, string | null>;
  for (const language of LANGUAGES) {
    // Phase 5: links as `[words](address)` come off before the words are matched.
    const { text: typed, links } = splitLinks(item.typed[language]);
    closest[language] = null;
    found[language] = null;
    if (!typed.trim()) {
      plan.misses.push({
        slide: place,
        text: `${where} (${LANGUAGE_NAME[language]}): the text is empty. Copy it from the slide's script, in ${LANGUAGE_NAME[language]}.`,
      });
      continue;
    }
    for (const segment of order) {
      const context = plainText(segment.text[language]);
      const span = findSpan(typed, context);
      if (!span) continue;
      const whole = span.start === 0 && span.end === context.length;
      const exact = context.slice(span.start, span.end);
      found[language] = {
        code: segment.code,
        exact,
        context,
        ...span,
        // The whole segment keeps its own formatting and links; a part of it keeps the links
        // the outline copied, when the script has their addresses.
        rich: whole ? segment.text[language] : withLinks(exact, links, segment.text[language]),
        movedFrom: source && source !== segment.code ? source : null,
      };
      break;
    }
    if (!found[language] && titles[language]) {
      const span = findSpan(typed, titles[language]);
      if (span) {
        found[language] = {
          code: null,
          exact: titles[language].slice(span.start, span.end),
          context: titles[language],
          ...span,
          rich: null,
          movedFrom: null,
        };
      }
    }
    if (!found[language]) {
      closest[language] = closestPassage(typed, [
        ...segments.map((segment) => plainText(segment.text[language])),
        titles[language],
      ]);
      plan.misses.push({
        slide: place,
        text: `${where} (${LANGUAGE_NAME[language]}): "${typed}" isn't in the slide's script, so Haoua left it out. On-screen text must be copied from the script, word for word.${closest[language] ? ` The closest passage is: "${closest[language]}".` : ''}`,
      });
    }
  }
  const moved = LANGUAGES.map((language) =>
    found[language]?.movedFrom ? found[language] : null,
  ).find(Boolean);
  if (moved) {
    plan.notes.push({
      slide: place,
      text: `${where}: "source" says ${moved.movedFrom}, but the text is in ${moved.code ?? 'the slide title'}. Haoua used ${moved.code ?? 'the slide title'}.`,
    });
  }
  return { ...rest, found, closest };
}

/** All the messages, as one block to paste back to the assistant. */
export function messagesForAssistant(
  plan: Pick<OutlinePlan, 'problems' | 'misses' | 'notes' | 'course'>,
): string {
  const lines = [...plan.problems, ...plan.misses, ...(plan.course ?? [])].map(
    (message) => `- ${message.text}`,
  );
  if (lines.length === 0) return '';
  return [
    'Haoua checked the outline and found these problems. Fix them and send the whole outline again, as one JSON code block. Remember: copy on-screen text from the script word for word, and use only the names in the guide.',
    '',
    ...lines,
  ].join('\n');
}
