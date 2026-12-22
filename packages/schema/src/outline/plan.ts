import {
  type Course,
  EMPHASIS_EFFECTS,
  type EmphasisEffect,
  LANGUAGES,
  type Language,
  plainText,
  type RichText,
  reportedResultId,
  resultQuestionIds,
  type Slide,
  VARIANT_TAG,
} from '@haoua/course-format';
import { withoutChoiceLabel } from '../choice-label';
import { segmentText } from '../clips';
import type { CourseDoc } from '../course-doc';
import { toCourseJson } from '../export';
import { newId } from '../ids';
import type { LayoutId } from '../layouts';
import { readLocalized } from '../localized';
import type { SlideNavigation } from '../navigation';
import { readContent } from '../read';
import { getEntity, getString } from '../roots';
import type { Segment } from '../script';
import type { AnimationPreset } from '../timeline';
import { projectVideos } from '../video';
import { exportOutline, questionOf } from './export';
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
  type OutlineQuestion,
  type OutlineQuestionType,
  type OutlineSlide,
  type OutlineText,
  PATH_PARTS,
  PATH_TOWARDS,
  PRESET_IDS,
  ROLE_IDS,
} from './format';
import { splitLinks, withLinks } from './links';
import {
  marksQuestion,
  type PlannedOutlineQuestion,
  planQuestion,
  type QuestionMode,
} from './question';
import { closestPassage, findSpan, likeness, normalise } from './verbatim';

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
  /** Session 3 (ADR 0049): words the author asked to change, not looked for in the script. */
  edited?: true;
  /**
   * Dialects (ADR 0053): a dialect's own words, optional, by its code; after planning, the
   * dialect's script's exact words where they were found there.
   */
  variants?: Record<string, string>;
  /**
   * Session 3: the outline's own words, by language, where they differ from the script's
   * exact words: set before building when the author chooses them; else the script's go on.
   */
  useOutline?: Partial<Record<Language, boolean>>;
}

/**
 * Session 3 (ADR 0049): a text the script has, found leniently, whose outline words differ from
 * the script's exact words beyond spaces at the ends. The script's words go on the slide unless
 * the author chooses the outline's.
 */
export interface OutlineDifference {
  key: string;
  slide: number;
  /** "Slide 3, title (Arabic)". */
  where: string;
  language: Language;
  /** The script's exact words, and the outline's. */
  script: string;
  outline: string;
  /** The planned text, whose `useOutline` the author's choice sets. */
  text: PlannedOutlineText;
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
  /** Session 3: how the question goes on the slide; a new one by default. */
  questionMode?: QuestionMode;
  /** Session 3 (ADR 0048): a new slide, made with `slideId` when the outline is built. */
  isNew?: true;
  /** A new slide's title, for the menu. */
  newTitle?: OutlineText;
  /** Session 3: a question slide made a content slide before it is designed. */
  makeContent?: true;
  /** Session 3: a result slide's settings the outline changes. */
  result?: PlannedResult;
}

/** Session 3 (ADR 0048): what an outline changes on a result slide; left out, it stays. */
export interface PlannedResult {
  /** The course's pass mark. */
  passMark?: number;
  /** Null: as many tries as they like. */
  attempts?: number | null;
  /** Minutes; null: no time limit. */
  timeLimit?: number | null;
  review?: boolean;
}

/**
 * Session 3 (ADR 0048): a change beyond the defaults (the script's words, quiz and result slides
 * as they are, the same slides in order), which the author ticks before Build.
 */
export interface OutlineChange {
  /** What the author's tick is for, unique in the plan. */
  key: string;
  /** The slide's place in the outline, from 1; none for a removed slide or the order. */
  slide?: number;
  /** In plain words: "Words not from the script", "Slide removed", "Right answer changed". */
  title: string;
  /** What changes, where, quoting it; written to paste back to the assistant too. */
  text: string;
  /**
   * Session 3 on 0.8.3: for words not from the script, the text they are, so the review after
   * Build counts the author's tick as accepting it.
   */
  words?: PlannedOutlineText;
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
  /**
   * What Haoua won't build, by slide, with why and what to send instead: empty text, a kind it
   * can't make, parts a slide doesn't have (Session 3). The rest can still be built.
   */
  misses: OutlineMessage[];
  /** Session 3: changes beyond the defaults, each ticked by the author before Build. */
  changes: OutlineChange[];
  /** Session 3 (ADR 0049): words that differ slightly from the script's, for the author. */
  differences: OutlineDifference[];
  /** Session 3: slides the outline marks "remove", deleted when it is built. */
  removed: string[];
  /** Session 3: the slides in the outline's order, new ones included, when that changes. */
  order: string[] | null;
  /** Strings found in another segment than their `source`: used, with a note. */
  notes: OutlineMessage[];
  /**
   * Session 3 (ADR 0051): what the outline did that Haoua ignored or that should change, for
   * the author and the assistant, which doesn't stop Build: its own copy of the script or the
   * slide titles changed, a reveal button's words repeated as a point.
   */
  warnings: OutlineMessage[];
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

/**
 * Session 3 (ADR 0051): icon names assistants know from other icon sets (Lucide, Feather,
 * Material), and ours for the same picture.
 */
export const ICON_SYNONYMS: Readonly<Record<string, string>> = {
  settings: 'gear',
  cog: 'gear',
  'eye-off': 'eye-slash',
  'user-x': 'user-minus',
  'alert-triangle': 'warning',
  'alert-circle': 'warning-circle',
  'alert-octagon': 'warning-octagon',
  mail: 'envelope',
  email: 'envelope',
  home: 'house',
  search: 'magnifying-glass',
  'trash-2': 'trash',
  'log-out': 'sign-out',
  'log-in': 'sign-in',
  edit: 'pencil-simple',
  refresh: 'arrow-clockwise',
  'refresh-cw': 'arrow-clockwise',
  'phone-off': 'phone-x',
  'wifi-off': 'wifi-slash',
  wifi: 'wifi-high',
  'bell-ring': 'bell-ringing',
  'shield-alert': 'shield-warning',
  'message-circle': 'chat-circle',
  'message-square': 'chat-text',
  'help-circle': 'question',
  help: 'question',
  smartphone: 'device-mobile',
  mobile: 'device-mobile',
  'dollar-sign': 'currency-dollar',
  unlock: 'lock-open',
  'more-horizontal': 'dots-three',
  'check-circle-2': 'check-circle',
  'x-octagon': 'prohibit',
  ban: 'prohibit',
};

/**
 * The real name closest to one Haoua doesn't know: the same picture's name in our set, else
 * the closest by spelling (ADR 0051).
 */
export function suggestName(name: string, names: ReadonlySet<string>): string | null {
  const wanted = name.trim().toLowerCase();
  const synonym = ICON_SYNONYMS[wanted];
  if (synonym && names.has(synonym)) return synonym;
  return nearest(wanted, names);
}

/**
 * Session 3 (ADR 0051): every icon and illustration name Haoua doesn't know, on every slide of
 * the outline, refused or not, in one pass, each with the closest real one, so a second round
 * doesn't turn up more.
 */
function checkNames(
  slides: readonly unknown[],
  context: OutlineContext,
  problem: (text: string, slide?: number) => void,
): void {
  slides.forEach((raw, index) => {
    if (!raw || typeof raw !== 'object') return;
    const slide = raw as OutlineSlide;
    const place = index + 1;
    const at = `Slide ${place}`;
    const mean = (near: string | null) => (near ? ` Did you mean ${quote(near)}?` : '');
    if (typeof slide.illustration === 'string' && !context.illustrations.has(slide.illustration)) {
      problem(
        `${at}: the illustration ${quote(slide.illustration)} isn't in the library.${mean(suggestName(slide.illustration, context.illustrations))} Use a name from the guide's list of illustrations, or leave it out.`,
        place,
      );
    }
    const icons = (points: unknown, where: string) => {
      if (!Array.isArray(points)) return;
      points.forEach((point, i) => {
        const icon = (point as OutlinePoint | null)?.icon;
        if (typeof icon !== 'string' || context.icons.has(icon)) return;
        problem(
          `${at}, ${where}point ${i + 1}: the icon ${quote(icon)} isn't one Haoua has.${mean(suggestName(icon, context.icons))} Use a name from the guide's icon list.`,
          place,
        );
      });
    };
    icons(slide.points, '');
    icons(slide.secondColumn, 'second column, ');
    if (Array.isArray(slide.layers)) {
      slide.layers.forEach((layer, i) => {
        const name = (layer as OutlineLayer | null)?.name;
        icons(
          (layer as OutlineLayer | null)?.points,
          `layer ${typeof name === 'string' && name ? quote(name) : i + 1}, `,
        );
      });
    }
  });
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
  const plan: OutlinePlan = {
    slides: [],
    problems: [],
    misses: [],
    notes: [],
    warnings: [],
    changes: [],
    differences: [],
    removed: [],
    order: null,
  };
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
  // Session 3 (ADR 0048): an outline with none of the course's slides is someone else's.
  const known = outline.slides.some(
    (raw) => !!raw && typeof raw === 'object' && slideIds.includes((raw as OutlineSlide).id ?? ''),
  );
  if (!known && slideIds.length > 0) {
    problem(
      `None of the outline's slides has an "id" from this course, so Haoua can't tell which slide of the script each is. Keep every slide's "id" from the outline Haoua exported, and copy its points from that slide's "script". Only a new slide has no "id".`,
    );
    return plan;
  }
  const current = toCourseJson(course.doc, { resolveDetails: false });
  const titleOf = (slideId: string) => {
    const slide = current.slides.find((each) => each.id === slideId);
    return slide?.title.en || slide?.title.ar || '';
  };
  const seen = new Set<string>();
  let exported: Map<string, OutlineSlide> | undefined;
  const changedScript: number[] = [];
  const changedTitles: number[] = [];
  outline.slides.forEach((raw, index) => {
    const place = index + 1;
    const at = `Slide ${place}`;
    if (!raw || typeof raw !== 'object') {
      problem(`${at}: each slide must be a JSON object.`, place);
      return;
    }
    const slide = raw as OutlineSlide;
    if (typeof slide.id !== 'string' || !slide.id) {
      planNewSlide(slide, place, context, plan, problem);
      return;
    }
    const slideId = slide.id;
    if (!slideIds.includes(slideId)) {
      problem(
        `${at}: the "id" ${quote(slideId)} isn't a slide of this course. Keep each slide's "id" from the outline Haoua exported; a new slide has no "id".`,
        place,
      );
      return;
    }
    if (seen.has(slideId)) {
      problem(`${at}: the "id" ${quote(slideId)} is used twice. Each slide appears once.`, place);
      return;
    }
    seen.add(slideId);
    // Session 3 (ADR 0048): "remove": true deletes the slide, when the author asks.
    if (slide.remove === true) {
      plan.removed.push(slideId);
      plan.changes.push({
        key: `removed:${slideId}`,
        slide: place,
        title: 'Slide removed',
        text: `${at}, ${quote(titleOf(slideId))}: deleted, with its script and recordings.`,
      });
      return;
    }
    const json = current.slides.find((each) => each.id === slideId);
    const kind = course.slide(slideId).get('kind');
    // A slide an outline graded (stage V) is still the outline's to change.
    const gradedByOutline = course.slide(slideId).get('outlineGraded') === true;
    const shownKind = gradedByOutline ? 'content' : kind;
    const drawSlide = course.slide(slideId).get('draw') !== undefined;
    const segments = course.segments(slideId);
    const scenario = segments.some((segment) => segment.kind === 'outcome');
    const keep = () =>
      plan.slides.push({ place, slideId, layout: 'custom', outline: slide, texts: [] });
    const notBuilt = (text: string) => plan.misses.push({ slide: place, text: `${at}: ${text}` });
    const onScreen = ON_SCREEN.filter((key) => slide[key] !== undefined);
    // Session 3 on 0.8.3: a slide sent back as Haoua exported it changes nothing, so it isn't
    // built again (which would also undo what the author moved by hand since).
    exported ??= new Map(
      exportOutline(course, current).slides.flatMap((each) => (each.id ? [[each.id, each]] : [])),
    );
    // Session 3 (ADR 0051): the words are always matched against the course's own script; an
    // outline's own copy, changed, is ignored and the author told.
    const was = exported.get(slideId);
    if (Array.isArray(slide.script) && was && !sameValue(slide.script, was.script ?? [])) {
      changedScript.push(place);
    }
    if (slide.slideTitle !== undefined && was && !sameValue(slide.slideTitle, was.slideTitle)) {
      changedTitles.push(place);
    }
    if (sameSlide(slide, exported.get(slideId))) {
      keep();
      return;
    }

    // What kind of slide it asks for (Session 3): content and question only, both ways.
    const asked = slide.kind;
    if (asked !== undefined && asked !== shownKind) {
      const kinds = ['content', 'question', 'result'];
      if (!kinds.includes(asked as string)) {
        problem(`${at}: "kind" must be "content", "question" or "result".`, place);
        return;
      }
      if (asked === 'result' || shownKind === 'result') {
        notBuilt(
          shownKind === 'result'
            ? `it is a result slide, and it stays one: result slides are added and removed in Haoua. Leave "kind" as "result".`
            : `a slide can't become a result slide here: the author adds result slides in Haoua. Leave "kind" as ${quote(String(shownKind))}.`,
        );
        keep();
        return;
      }
      if (drawSlide || scenario || course.isScenarioVideo(slideId)) {
        notBuilt(
          `it is ${drawSlide ? 'a draw slide' : scenario ? 'a scenario' : 'a scenario video'}, which stays as it is. Leave "kind" as ${quote(String(shownKind))}.`,
        );
        keep();
        return;
      }
      if (asked === 'question' && !marksQuestion(slide)) {
        // Finding 1: the outline asked for a question and gave none.
        notBuilt(
          `"kind" is "question", but the slide has no question marked, so Haoua made nothing of it. To make it a question, give it "question" with its "type", "prompt" and "choices" from the slide's script (see "Marking a question" in the guide). To keep it a content slide, set "kind" back to "content".`,
        );
        keep();
        return;
      }
      if (asked === 'content') {
        planMadeContent(slide, place, context, plan, problem);
        return;
      }
    }

    if (shownKind === 'result') {
      if (onScreen.length || slide.question !== undefined) {
        notBuilt(
          `it is a result slide, so Haoua doesn't build the outline's ${list(onScreen.length ? onScreen : ['question'])} on it. To change the result, use "result": its "passMark", "attempts", "timeLimit" and "review".`,
        );
      }
      const result = planResult(slide, place, current, slideId, plan, problem);
      plan.slides.push({
        place,
        slideId,
        layout: 'custom',
        outline: slide,
        texts: [],
        ...(result ? { result } : {}),
      });
      return;
    }
    if (drawSlide || course.isScenarioVideo(slideId)) {
      // Phase 5 and stage AE: a draw slide and a scenario video stay as they are.
      if (onScreen.length || marksQuestion(slide)) {
        notBuilt(
          `it is ${drawSlide ? 'a draw slide, where learners get questions from a bank' : 'a scenario video, which the author adds'}: what the outline gives it isn't built. Leave it as exported.`,
        );
      }
      keep();
      return;
    }
    if (shownKind === 'question') {
      planQuestionSlide(slide, place, context, plan, json, onScreen);
      return;
    }

    // A content slide.
    if (marksQuestion(slide)) {
      // Stage AD: a question marked on a content slide is the slide's only content.
      const question = planQuestion(slide, place, course, slideId, segments, plan);
      if (question) {
        plan.changes.push({
          key: `madeQuestion:${slideId}`,
          slide: place,
          title: 'Made into a question',
          text: `${at}, ${quote(titleOf(slideId))}: becomes a ${TYPE_NAME[question.type]} question, in place.`,
        });
        questionChanges(question, null, place, plan);
      }
      plan.slides.push({
        place,
        slideId,
        layout: 'custom',
        outline: slide,
        texts: [],
        ...(question ? { question, questionMode: 'make' as const } : {}),
        ...(slide.navigation ? { navigation: navigationOf(slide.navigation) } : {}),
      });
      return;
    }
    plan.slides.push(planContent(slide, place, slideId, context, plan, problem, segments));
  });
  // Session 3 (ADR 0051): every unknown name, on every slide, in one pass.
  checkNames(outline.slides, context, problem);
  const slidesText = (places: number[]) =>
    `${places.length === 1 ? 'slide' : 'slides'} ${places.length === 1 ? places[0] : `${places.slice(0, -1).join(', ')} and ${places.at(-1)}`}`;
  if (changedScript.length) {
    plan.warnings.push({
      text: `The assistant changed the script on ${slidesText(changedScript)}; Haoua ignored it and checked the words against the course's own script. Keep each "script" exactly as Haoua exported it.`,
    });
  }
  if (changedTitles.length) {
    plan.warnings.push({
      text: `The assistant changed "slideTitle" on ${slidesText(changedTitles)}; Haoua ignored it. Keep each "slideTitle" exactly as Haoua exported it; a slide's title on screen is its "title".`,
    });
  }
  checkRevealRepeats(outline.slides, plan);
  plan.problems.sort((a, b) => (a.slide ?? 0) - (b.slide ?? 0));

  // Session 3: the outline's order is the course's when it lists every slide; a new slide
  // goes after the slide before it in the outline. An outline may list only some slides.
  if (plan.problems.length === 0) {
    const kept = slideIds.filter((slideId) => !plan.removed.includes(slideId));
    const listed = plan.slides.map((slide) => slide.slideId);
    const whole = kept.every((slideId) => listed.includes(slideId));
    const wanted = listed.filter((slideId) => kept.includes(slideId));
    const reordered = whole && kept.some((slideId, index) => wanted[index] !== slideId);
    if (reordered) {
      plan.changes.push({
        key: 'order',
        title: 'Slides in a new order',
        text: `The slides go in the outline's order: ${wanted
          .map((slideId) => `${slideIds.indexOf(slideId) + 1} ${quote(titleOf(slideId))}`)
          .join(', ')} (numbered as they are now).`,
      });
    }
    if (reordered || plan.slides.some((slide) => slide.isNew)) {
      const order = whole ? wanted : [...kept];
      plan.slides.forEach((slide, index) => {
        if (!slide.isNew) return;
        const before = plan.slides
          .slice(0, index)
          .reverse()
          .find((each) => order.includes(each.slideId));
        const after = plan.slides.slice(index + 1).find((each) => order.includes(each.slideId));
        const at = before
          ? order.indexOf(before.slideId) + 1
          : after
            ? order.indexOf(after.slideId)
            : order.length;
        order.splice(at, 0, slide.slideId);
      });
      plan.order = order;
    }
  }
  return plan;
}

/** What an outline slide can put on screen, for saying what isn't built (Session 3). */
const ON_SCREEN = [
  'title',
  'subtitle',
  'points',
  'secondColumn',
  'table',
  'layers',
  'illustration',
  'video',
  'scrolling',
] as const;

const TYPE_NAME: Record<OutlineQuestionType, string> = {
  multipleChoice: 'multiple choice',
  multipleResponse: 'multiple response',
  trueFalse: 'true/false',
  dragDrop: 'drag and drop',
  matching: 'matching',
  sequence: 'sequence',
  textEntry: 'text entry',
  numeric: 'numeric',
};

/** A content slide designed by the outline: its layout, its words found, its settings. */
function planContent(
  slide: OutlineSlide,
  place: number,
  slideId: string,
  context: OutlineContext,
  plan: OutlinePlan,
  problem: (text: string, slide?: number) => void,
  segments: readonly Segment[],
  titles?: Record<Language, string>,
): PlannedOutlineSlide {
  const { course } = context;
  const at = `Slide ${place}`;
  const existing = course.slideIds().includes(slideId);
  checkSlide(slide, place, context, problem);
  // The slide's own title, as the script import gave it, can be on screen too.
  const ownTitles = titles ?? readLocalized(getEntity(course.slide(slideId), 'title'));
  // A custom slide's box whose words haven't changed is left alone: it may not be from a
  // script at all, like a language-choice slide.
  const changed = (item: { object?: string; typed: OutlineText }) =>
    slide.layout !== 'custom' ||
    !item.object ||
    !existing ||
    !unchanged(course, slideId, item.object, item.typed);
  const texts = slideTexts(slide, new Set(course.addedLanguages().map((language) => language.id)))
    .filter(changed)
    .map((item) => findText(item, segments, ownTitles, `${at}, ${item.label}`, place, plan));
  const hideBackground =
    typeof slide.hideBackground === 'boolean' &&
    slide.hideBackground !== (existing && course.slide(slideId).get('hideBackground') === true)
      ? { hideBackground: slide.hideBackground }
      : {};
  const fades = existing && course.slide(slideId).get('transition') !== undefined;
  const transition =
    (slide.transition === 'fade' || slide.transition === 'none') &&
    (slide.transition === 'fade') !== fades
      ? { transition: slide.transition }
      : {};
  const rules = rulesOf(slide, course);
  return {
    place,
    slideId,
    layout: slide.layout,
    outline: slide,
    texts,
    ...hideBackground,
    ...transition,
    ...(rules ? { rules } : {}),
    ...(slide.navigation ? { navigation: navigationOf(slide.navigation) } : {}),
  };
}

/** Every slide's script, for a new slide's words (Session 3). */
function allSegments(course: CourseDoc): Segment[] {
  return course.slideIds().flatMap((slideId) => course.segments(slideId));
}

/** Session 3 (ADR 0048): a slide with no "id" is a new slide, at its place in the outline. */
function planNewSlide(
  slide: OutlineSlide,
  place: number,
  context: OutlineContext,
  plan: OutlinePlan,
  problem: (text: string, slide?: number) => void,
): void {
  const at = `Slide ${place}`;
  const notBuilt = (text: string) => plan.misses.push({ slide: place, text: `${at}: ${text}` });
  if (slide.kind === 'result') {
    notBuilt(
      "a new result slide isn't built: the author adds result slides in Haoua. Leave it out, and say where the result should go in a sentence after the JSON.",
    );
    return;
  }
  const slideId = newId();
  const segments = allSegments(context.course);
  const none = { en: '', ar: '' };
  const title = isText(slide.title) ? slide.title : null;
  if (marksQuestion(slide)) {
    const question = planQuestion(slide, place, context.course, slideId, segments, plan, none);
    if (!question) return;
    plan.changes.push({
      key: `added:${place}`,
      slide: place,
      title: 'Slide added',
      text: `${at}: a new ${TYPE_NAME[question.type]} question, ${quote(question.prompt.typed.en)}.`,
    });
    questionChanges(question, null, place, plan);
    plan.slides.push({
      place,
      slideId,
      isNew: true,
      newTitle: { en: question.prompt.typed.en, ar: question.prompt.typed.ar },
      layout: 'custom',
      outline: slide,
      texts: [],
      question,
      questionMode: 'make',
      ...(slide.navigation ? { navigation: navigationOf(slide.navigation) } : {}),
    });
    return;
  }
  if (slide.kind === 'question') {
    notBuilt(
      'it has no "id", so it would be a new question, but it has no question marked. Give it "question" with its "type", "prompt" and "choices", or leave it out.',
    );
    return;
  }
  if (slide.layout === 'custom' || !(title || slide.points?.length || slide.table)) {
    notBuilt(
      slide.layout === 'custom'
        ? 'it has no "id", so it would be a new slide, but "custom" keeps a slide\'s own boxes and a new slide has none. Give it a layout, or keep the "id" of the slide it is.'
        : 'it has no "id", so it would be a new slide, but it has nothing to show. Give it a "title" and its points, or keep the "id" of the slide it is.',
    );
    return;
  }
  const planned = planContent(slide, place, slideId, context, plan, problem, segments, none);
  plan.changes.push({
    key: `added:${place}`,
    slide: place,
    title: 'Slide added',
    text: `${at}: a new slide${title ? `, ${quote(title.en || title.ar)}` : ''}.`,
  });
  plan.slides.push({
    ...planned,
    isNew: true,
    newTitle: title ? { en: title.en, ar: title.ar } : { en: '', ar: '' },
  });
}

/** Session 3: a question slide becomes a content slide, designed by the outline. */
function planMadeContent(
  slide: OutlineSlide,
  place: number,
  context: OutlineContext,
  plan: OutlinePlan,
  problem: (text: string, slide?: number) => void,
): void {
  const { course } = context;
  const slideId = slide.id as string;
  const at = `Slide ${place}`;
  if (slide.layout === 'custom' || slide.layout === undefined) {
    plan.misses.push({
      slide: place,
      text: `${at}: to make this question slide a content slide, give it a layout and its text from the slide's "script". "custom" would leave it empty.`,
    });
    plan.slides.push({ place, slideId, layout: 'custom', outline: slide, texts: [] });
    return;
  }
  const planned = planContent(
    slide,
    place,
    slideId,
    context,
    plan,
    problem,
    course.segments(slideId),
  );
  const title = readLocalized(getEntity(course.slide(slideId), 'title'));
  plan.changes.push({
    key: `madeContent:${slideId}`,
    slide: place,
    title: 'Made into a content slide',
    text: `${at}, ${quote(title.en || title.ar)}: no longer a question. Its question, choices and feedback go, and the results that scored it no longer do.`,
  });
  plan.slides.push({ ...planned, makeContent: true });
}

/**
 * Session 3: a question slide. An outline that leaves its question as exported changes
 * nothing; one that changes it, when the author asked, changes it in place, listed for the
 * author to approve.
 */
function planQuestionSlide(
  slide: OutlineSlide,
  place: number,
  context: OutlineContext,
  plan: OutlinePlan,
  json: Slide | undefined,
  onScreen: readonly string[],
): void {
  const { course } = context;
  const slideId = slide.id as string;
  const at = `Slide ${place}`;
  const keep = () =>
    plan.slides.push({ place, slideId, layout: 'custom', outline: slide, texts: [] });
  const notBuilt = (text: string) => plan.misses.push({ slide: place, text: `${at}: ${text}` });
  if (onScreen.length) {
    notBuilt(
      `it is a question slide, so Haoua doesn't build the outline's ${list(onScreen)} on it. To change the question, change its "question"; to make it a content slide, set "kind" to "content" and give it a layout.`,
    );
  }
  const type = json?.question?.type;
  if (!json?.question || type === 'graded') {
    if (marksQuestion(slide)) {
      notBuilt(
        'its question is a slide the author graded in Haoua, which keeps its own design. Leave "question" as exported.',
      );
    }
    keep();
    return;
  }
  const segments = course.segments(slideId);
  const question = getEntity(course.slide(slideId), 'question');
  const currentQuestion = questionOf(
    json,
    segments,
    question ? getString(question, 'promptObjectId') : '',
  );
  const asked = slide.question as Partial<OutlineQuestion> | undefined;
  if (!marksQuestion(slide)) {
    if (asked?.type !== undefined && asked.type !== type) {
      notBuilt(
        `"question" asks for ${quote(String(asked.type))}, but gives no "prompt" or "choices", so its type stays ${quote(type as string)}. To change it, send the whole "question", as exported, with the new "type".`,
      );
    }
    keep();
    return;
  }
  if (currentQuestion && sameQuestion(asked as OutlineQuestion, currentQuestion)) {
    keep();
    return;
  }
  const planned = planQuestion(slide, place, course, slideId, segments, plan);
  if (planned) questionChanges(planned, currentQuestion, place, plan);
  plan.slides.push({
    place,
    slideId,
    layout: 'custom',
    outline: slide,
    texts: [],
    ...(planned ? { question: planned, questionMode: 'inPlace' as const } : {}),
    ...(slide.navigation ? { navigation: navigationOf(slide.navigation) } : {}),
  });
}

/** A text as it compares: spaces evened out, a choice's label off. */
function compared(text: Partial<OutlineText> | undefined, choice = false): string {
  const clean = (value: string | undefined, language: Language) => {
    const even = (value ?? '').replace(/\s+/g, ' ').trim();
    return choice ? withoutChoiceLabel(even, language).trim() : even;
  };
  return text ? `${clean(text.en, 'en')}\u0000${clean(text.ar, 'ar')}` : '';
}

/** The parts of a question an outline can change, to compare one with another. */
function questionKey(question: Partial<OutlineQuestion>, feedback: boolean) {
  return JSON.stringify({
    type: question.type,
    prompt: compared(question.prompt),
    choices: (question.choices ?? []).map((choice) => [
      compared(choice, true),
      choice.right === true,
      choice.place ?? null,
    ]),
    places: (question.places ?? []).map((item) => compared(item)),
    answers: (question.answers ?? []).map((item) => compared(item)),
    number: question.number ?? null,
    matchBy: question.type === 'matching' ? (question.matchBy ?? 'drag') : null,
    ...(feedback
      ? {
          correct: compared(question.feedback?.correct),
          incorrect: compared(question.feedback?.incorrect),
        }
      : {}),
  });
}

/** The outline's question is the slide's: nothing to change. Feedback left out isn't a change. */
function sameQuestion(asked: OutlineQuestion, now: OutlineQuestion): boolean {
  const withFeedback = asked.feedback !== undefined;
  return questionKey(asked, withFeedback) === questionKey(now, withFeedback);
}

/**
 * Session 3 (ADR 0048): what an outline's question changes, in plain words, each for the
 * author to approve; `now` is the slide's question as it is, or null for a new question.
 */
function questionChanges(
  planned: PlannedOutlineQuestion,
  now: OutlineQuestion | null,
  place: number,
  plan: OutlinePlan,
): void {
  if (!planned.usable) return;
  const at = `Slide ${place}`;
  const add = (kind: string, title: string, text: string) =>
    plan.changes.push({ key: `${kind}:${place}`, slide: place, title, text: `${at}: ${text}` });
  const named = (indexes: readonly number[], choices: ReadonlyArray<{ en: string }>) =>
    indexes.map((index) => quote(choices[index]?.en ?? '')).join(' and ') || 'none';
  const typed = planned.choices.map((choice) => choice.typed);
  if (now) {
    if (now.type !== planned.type) {
      add(
        'type',
        'Question type changed',
        `from ${TYPE_NAME[now.type as OutlineQuestionType] ?? now.type} to ${TYPE_NAME[planned.type]}.`,
      );
    }
    if (compared(now.prompt) !== compared(planned.prompt.typed)) {
      add('prompt', 'Question changed', `${quote(planned.prompt.typed.en)}.`);
    }
    const before = (now.choices ?? []).map((choice) => compared(choice, true));
    const after = typed.map((choice) => compared(choice, true));
    if (before.join('\n') !== after.join('\n')) {
      add('choices', 'Choices changed', `${typed.map((choice) => quote(choice.en)).join(', ')}.`);
    }
    const nowRight = (now.choices ?? []).flatMap((choice, index) => (choice.right ? [index] : []));
    const nowRightWords = named(nowRight, now.choices ?? []);
    const scored = ['multipleChoice', 'multipleResponse', 'trueFalse'].includes(planned.type);
    if (scored && !planned.needsRight && named(planned.right, typed) !== nowRightWords) {
      add(
        'right',
        'Right answer changed',
        `from ${nowRightWords} to ${named(planned.right, typed)}.${planned.stated ? ` The script says ${named(planned.stated, typed)}.` : ''}`,
      );
    }
    const rest = (question: Partial<OutlineQuestion>) =>
      JSON.stringify([
        (question.choices ?? []).map((choice) => choice.place ?? null),
        (question.places ?? []).map((item) => compared(item)),
        (question.answers ?? []).map((item) => compared(item)),
        question.number ?? null,
      ]);
    const plannedRest = rest({
      choices: planned.choices.map((choice, index) => {
        const pair = planned.pairs.find(([item]) => item === index);
        return { ...choice.typed, ...(pair ? { place: pair[1] + 1 } : {}) };
      }),
      places: planned.places.map((item) => item.typed),
      answers: planned.answers.map((item) => item.typed),
      ...(planned.number ? { number: planned.number } : {}),
    });
    if (rest(now) !== plannedRest) {
      add('parts', 'Question changed', 'its places, matches, typed answers or number.');
    }
    const feedbackChanged = (['correct', 'incorrect'] as const).some(
      (which) =>
        planned.feedback[which] !== undefined &&
        compared(planned.feedback[which]?.typed) !== compared(now.feedback?.[which]),
    );
    if (feedbackChanged) {
      add(
        'feedback',
        'Feedback changed',
        `${[planned.feedback.correct, planned.feedback.incorrect]
          .flatMap((text) => (text ? [quote(text.typed.en)] : []))
          .join(' and ')}.`,
      );
    }
    return;
  }
  // A new question: its right answer, held to the script where the script states one.
  if (planned.needsRight) return;
  const agrees =
    planned.stated !== null &&
    planned.stated.length === planned.right.length &&
    planned.stated.every((index, i) => planned.right[i] === index);
  if (planned.stated && !agrees) {
    add(
      'right',
      'Right answer changed',
      `the script says ${named(planned.stated, typed)}; the outline marks ${named(planned.right, typed)}.`,
    );
  } else if (!planned.stated && planned.right.length) {
    add(
      'right',
      'Right answer the script doesn’t give',
      `${named(planned.right, typed)} is marked right; the script doesn't say which answer is right.`,
    );
  }
}

/** Session 3: a result slide's pass mark, attempts, time limit and Review quiz button. */
function planResult(
  slide: OutlineSlide,
  place: number,
  current: Course,
  slideId: string,
  plan: OutlinePlan,
  problem: (text: string, slide?: number) => void,
): PlannedResult | null {
  const asked = slide.result as Partial<NonNullable<OutlineSlide['result']>> | undefined;
  if (!asked || typeof asked !== 'object') return null;
  const at = `Slide ${place}`;
  const json = current.slides.find((each) => each.id === slideId);
  const settings = json?.result;
  const result: PlannedResult = {};
  const add = (kind: string, title: string, text: string) =>
    plan.changes.push({ key: `${kind}:${slideId}`, slide: place, title, text: `${at}: ${text}` });
  const whole = (value: unknown, from: number, to: number) =>
    typeof value === 'number' && Number.isInteger(value) && value >= from && value <= to;
  if (asked.passMark !== undefined) {
    if (!whole(asked.passMark, 0, 100)) {
      problem(`${at}: "passMark" is a whole number from 0 to 100.`, place);
    } else if (asked.passMark !== current.settings.quiz.passMarkPercent) {
      const earlier = plan.slides.find((each) => each.result?.passMark !== undefined);
      if (earlier && earlier.result?.passMark !== asked.passMark) {
        problem(
          `${at}: "passMark" is the course's, the same on every result slide; slide ${earlier.place} gives ${earlier.result?.passMark}.`,
          place,
        );
      } else {
        result.passMark = asked.passMark;
        if (!earlier) {
          add(
            'passMark',
            'Pass mark changed',
            `from ${current.settings.quiz.passMarkPercent}% to ${asked.passMark}%, for the whole course.`,
          );
        }
      }
    }
  }
  if (asked.attempts !== undefined) {
    if (asked.attempts !== null && !whole(asked.attempts, 1, 10)) {
      problem(
        `${at}: "attempts" is a whole number from 1 to 10, or null for as many as they like.`,
        place,
      );
    } else if ((asked.attempts ?? null) !== (settings?.attempts ?? null)) {
      result.attempts = asked.attempts;
      add(
        'attempts',
        'Attempts changed',
        `from ${settings?.attempts ?? 'as many as they like'} to ${asked.attempts ?? 'as many as they like'}.`,
      );
    }
  }
  if (asked.timeLimit !== undefined) {
    if (asked.timeLimit !== null && !whole(asked.timeLimit, 1, 120)) {
      problem(
        `${at}: "timeLimit" is a whole number of minutes from 1 to 120, or null for none.`,
        place,
      );
    } else if ((asked.timeLimit ?? null) !== (settings?.timeLimit?.minutes ?? null)) {
      result.timeLimit = asked.timeLimit;
      const minutes = (value: number | null | undefined) => (value ? `${value} minutes` : 'none');
      add(
        'timeLimit',
        'Time limit changed',
        `from ${minutes(settings?.timeLimit?.minutes)} to ${minutes(asked.timeLimit)}.`,
      );
    }
  }
  const review =
    json?.base.triggers.some((t) => t.actions.some((a) => a.type === 'reviewQuiz')) ?? false;
  if (asked.review !== undefined) {
    if (typeof asked.review !== 'boolean') problem(`${at}: "review" must be true or false.`, place);
    else if (asked.review !== review) {
      result.review = asked.review;
      add(
        'review',
        asked.review ? 'Review quiz button added' : 'Review quiz button removed',
        asked.review
          ? 'learners can go back through their answers.'
          : "learners can't go back through their answers.",
      );
    }
  }
  const scored = resultQuestionIds(current, slideId);
  const reported = reportedResultId(current) === slideId;
  if (
    (Array.isArray(asked.questions) &&
      (asked.questions.length !== scored.length ||
        asked.questions.some((id, index) => scored[index] !== id))) ||
    (typeof asked.reported === 'boolean' && asked.reported !== reported)
  ) {
    plan.misses.push({
      slide: place,
      text: `${at}: which questions a result scores, and which result goes to the LMS, are set in Haoua. Leave "questions" and "reported" as exported.`,
    });
  }
  return Object.keys(result).length ? result : null;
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
      slide.question !== undefined ||
      slide.result !== undefined ||
      slide.isNew === true ||
      slide.makeContent === true,
  );
}

/** Two JSON values alike, whatever the order of their keys (Session 3, ADR 0051). */
function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

/**
 * Session 3 (ADR 0051): a reveal button's words also shown as a point on the same slide, which
 * says the same thing twice. Flagged by slide, for the assistant; it doesn't stop Build.
 */
function checkRevealRepeats(slides: readonly unknown[], plan: OutlinePlan): void {
  const words = (text: unknown, language: Language) => {
    const value = (text as OutlineText | null)?.[language];
    return typeof value === 'string' ? normalise(value.split('\n')[0] ?? '').text.trim() : '';
  };
  slides.forEach((raw, index) => {
    if (!raw || typeof raw !== 'object') return;
    const slide = raw as OutlineSlide;
    if (!Array.isArray(slide.layers)) return;
    const points = [
      ...(Array.isArray(slide.points) ? slide.points : []),
      ...(Array.isArray(slide.secondColumn) ? slide.secondColumn : []),
    ];
    for (const layer of slide.layers) {
      const button = (layer as OutlineLayer | null)?.button;
      if (!button) continue;
      const repeated = points.find((point) =>
        LANGUAGES.some((language) => {
          const said = words(button, language);
          return !!said && said === words(point, language);
        }),
      );
      if (repeated) {
        plan.warnings.push({
          slide: index + 1,
          text: `Slide ${index + 1}: the point ${quote(repeated.en ?? '')} has the same words as the reveal button ${quote(button.en ?? '')}. A reveal button's words shouldn't also be a point on its slide: leave the point out, or move what it says onto the layer.`,
        });
      }
    }
  });
}

/** What an outline may leave out or copy back as it is: they are there to read (Session 3). */
const READ_ONLY_KEYS = new Set(['script', 'slideTitle']);

/**
 * Session 3 on 0.8.6: text compared by its words, not its spacing. Assistants copy a narrow
 * no-break space (U+202F) or a no-break space as an ordinary one, and drop invisible marks, so
 * any run of spaces counts as one space and invisible marks as nothing; line breaks still count.
 */
export function spacingInsensitive(text: string): string {
  return text
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF\u061C]/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .trim();
}

/** A value with its object keys in order and read-only fields left out, to compare. */
function canonical(value: unknown, top = false): unknown {
  if (typeof value === 'string') return spacingInsensitive(value);
  if (Array.isArray(value)) return value.map((item) => canonical(item));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([key, item]) => item !== undefined && !(top && READ_ONLY_KEYS.has(key)))
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, item]) => [key, canonical(item)]),
  );
}

/** Session 3 on 0.8.3: the outline's slide is the one Haoua would export for it now. */
function sameSlide(slide: OutlineSlide, exported: OutlineSlide | undefined): boolean {
  return (
    !!exported &&
    JSON.stringify(canonical(slide, true)) === JSON.stringify(canonical(exported, true))
  );
}

/** Session 3: the outline changes something: a slide, or which slides there are and their order. */
export function outlineChangesCourse(plan: OutlinePlan): boolean {
  return changedSlides(plan).length > 0 || plan.removed.length > 0 || plan.order !== null;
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
  added: ReadonlySet<string> = new Set(),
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
    // Dialects and added languages (ADR 0053): their own words, by code, where the outline
    // gives them.
    const variants = Object.fromEntries(
      Object.entries(text).filter(
        ([key, value]) =>
          ((key.includes('-') && VARIANT_TAG.test(key)) || added.has(key)) &&
          typeof value === 'string' &&
          value.trim(),
      ),
    ) as Record<string, string>;
    items.push({
      role,
      index,
      label,
      typed: { en: text.en, ar: text.ar },
      ...(Object.keys(variants).length ? { variants } : {}),
      ...(typeof source === 'string' ? { source } : {}),
      ...((text as { edited?: unknown }).edited === true ? { edited: true as const } : {}),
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

/** Where `typed` is in `context`, word for word but for spaces at its ends. */
function exactSpan(typed: string, context: string): { start: number; end: number } | null {
  const wanted = typed.trim();
  const start = wanted ? context.indexOf(wanted) : -1;
  return start < 0 ? null : { start, end: start + wanted.length };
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
  const planned: PlannedOutlineText = { ...rest, found, closest };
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
    // Session 3 (ADR 0049): words the author asked to change are matched exactly, so the
    // lenient match can't put the script's words back; unchanged, they are still the script's.
    const spanIn = item.edited ? exactSpan : findSpan;
    for (const segment of order) {
      const context = plainText(segment.text[language]);
      const span = spanIn(typed, context);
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
      const span = spanIn(typed, titles[language]);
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
      // Session 3 (ADR 0048): the author may have asked for it, so it is built as written
      // once the author approves it; the script's closest passage is beside it.
      plan.changes.push({
        key: `words:${place}:${item.label}:${language}`,
        slide: place,
        title: 'Words not from the script',
        words: planned,
        text: `${where} (${LANGUAGE_NAME[language]}): "${typed}".${closest[language] ? ` The script's closest passage is: "${closest[language]}".` : " The slide's script has nothing like it."}`,
      });
      continue;
    }
    // Found leniently, but not the script's exact words: the author chooses (Session 3).
    const exact = found[language]?.exact ?? '';
    if (typed.trim() !== exact.trim()) {
      plan.differences.push({
        key: `differs:${place}:${item.label}:${language}`,
        slide: place,
        where: `${where} (${LANGUAGE_NAME[language]})`,
        language,
        script: exact.trim(),
        outline: typed.trim(),
        text: planned,
      });
    }
  }
  // Dialects and added languages (ADR 0053): their words are checked against their own script
  // (a dialect's parent's where it has none of its own, never another language's for an added
  // one); found, the script's exact words go on.
  if (planned.variants) {
    const exactWords: Record<string, string> = {};
    for (const [id, typed] of Object.entries(planned.variants)) {
      let words: string | null = null;
      for (const segment of order) {
        const context = plainText(segmentText(segment, id));
        const span = (item.edited ? exactSpan : findSpan)(typed, context);
        if (span) {
          words = context.slice(span.start, span.end);
          break;
        }
      }
      if (words === null) {
        plan.changes.push({
          key: `words:${place}:${item.label}:${id}`,
          slide: place,
          title: 'Words not from the script',
          words: planned,
          text: `${where} (${id}): "${typed}". The slide's ${id} script has nothing like it.`,
        });
        words = typed.trim();
      }
      exactWords[id] = words;
    }
    planned.variants = exactWords;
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
  return planned;
}

/**
 * All the messages, as one block to paste back to the assistant: the problems and what Haoua
 * won't build, then (Session 3) the changes beyond the defaults the author is asked to approve.
 */
export function messagesForAssistant(
  plan: Pick<OutlinePlan, 'problems' | 'misses' | 'notes' | 'course'> &
    Partial<Pick<OutlinePlan, 'changes' | 'differences' | 'warnings'>>,
): string {
  const lines = [...plan.problems, ...plan.misses, ...(plan.course ?? [])].map(
    (message) => `- ${message.text}`,
  );
  const changes = (plan.changes ?? []).map((change) => `- ${change.title}: ${change.text}`);
  const blocks: string[] = [];
  if (lines.length) {
    blocks.push(
      [
        'Haoua checked the outline and found these problems. Fix them and send the whole outline again, as one JSON code block. Remember: copy on-screen text from the script word for word unless the author asked for other words, and use only the names in the guide.',
        '',
        ...lines,
      ].join('\n'),
    );
  }
  if (changes.length) {
    blocks.push(
      [
        "These are changes beyond the defaults. The author approves each one in Haoua before it is built. If the author didn't ask for one, send the whole outline again without it: the script's words, quiz and result slides as they are, the same slides in the same order.",
        '',
        ...changes,
      ].join('\n'),
    );
  }
  const differences = (plan.differences ?? []).map(
    (difference) =>
      `- ${difference.where}: the outline has "${difference.outline}", the script "${difference.script}".`,
  );
  if (differences.length) {
    blocks.push(
      [
        'These words differ slightly from the script\'s. Haoua puts the script\'s words on the slide unless the author chooses yours. If the author asked for the change, mark the text "edited": true.',
        '',
        ...differences,
      ].join('\n'),
    );
  }
  const warnings = (plan.warnings ?? []).map((warning) => `- ${warning.text}`);
  if (warnings.length) {
    blocks.push(['Haoua also noticed these:', '', ...warnings].join('\n'));
  }
  // Session 3 (ADR 0051): a fix round changes only what the messages say.
  return blocks.length ? [FIX_ONLY, ...blocks].join('\n\n') : '';
}

/** The first line of every message to the assistant (Session 3, ADR 0051). */
export const FIX_ONLY =
  'Change only what these messages say. Keep every other line exactly as it was, including every id, script and title.';
