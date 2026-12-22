import { COLOUR_ROLES, type ColourRole, type EmphasisEffect } from '@haoua/course-format';
import { LAYOUTS, type LayoutId } from '../layouts';
import { ANIMATION_PRESETS, type AnimationPreset } from '../timeline';

/**
 * The course outline (stage O, ADR 0016): a course described in words, for AI assistants to
 * draft and revise. Layouts, presets, icons, illustrations and colour roles by name; never
 * pixels, sizes, fixed colours or fonts. On-screen text is copied from the script, and Haoua
 * puts the script's own words on the slide.
 */
export const OUTLINE_FORMAT = 'haoua-outline';
export const OUTLINE_VERSION = 1;

export interface OutlineText {
  en: string;
  ar: string;
}

/**
 * On-screen words, copied from the script: "source" is the segment they come from. "edited":
 * true marks words the author asked to change (Session 3, ADR 0049): Haoua doesn't look for
 * them in the script, and lists them for the author to approve.
 */
export type OutlineWords = OutlineText & { source?: string; edited?: boolean };

export interface OutlinePoint extends OutlineText {
  /** The script segment it is copied from, such as `S04_03`. */
  source?: string;
  /** Words the author asked to change (Session 3): not looked for in the script. */
  edited?: boolean;
  /** An icon by name, shown at the point's start. */
  icon?: string;
  /** The icon's colour role. */
  colour?: ColourRole;
  /** A custom slide's text box, from the exported outline. */
  object?: string;
}

/** Click to reveal: a button on the slide that opens a layer with its own points. */
export interface OutlineLayer {
  name: string;
  /** The button's words, from the script. */
  button: OutlineWords;
  points: OutlinePoint[];
}

export interface OutlineSlide {
  /** The slide, from the outline Haoua exported. */
  id?: string;
  /**
   * What kind of slide it is. Session 3 (ADR 0048): an outline may change it between "content"
   * and "question" when the author asks; "result" can't be given or taken away.
   */
  kind?: 'content' | 'question' | 'result';
  layout: LayoutId | 'custom';
  title?: OutlineWords;
  /** Under a section title. */
  subtitle?: OutlineWords;
  points?: OutlinePoint[];
  /**
   * Phase 5. A table in the layout's place for points, instead of points: rows of cells, each
   * copied from the slide's script like any on-screen text. "header": the first row is a
   * header (true unless false). The same rows and columns in both languages.
   */
  table?: { header?: boolean; rows: Array<Array<OutlineWords>> };
  /** The second column of "titleTwoColumns". */
  secondColumn?: OutlinePoint[];
  /** An illustration from the library, by ID, in the layout's picture slot. */
  illustration?: string;
  /**
   * Stage Y. A video already in the project, by its file name (the outline's "videos"), in the
   * layout's picture slot instead of an illustration. It plays with the slide.
   */
  video?: string;
  animation?: { title?: AnimationPreset; points?: AnimationPreset; illustration?: AnimationPreset };
  /** Time the title and points to the slide's recordings: each appears as it is heard. */
  narration?: boolean;
  layers?: OutlineLayer[];
  /** Stage Q. The course background (logo, brand bar) doesn't show behind this slide. */
  hideBackground?: boolean;
  /** Stage R. Parts of the slide that move along a path when its timeline starts. */
  paths?: OutlinePath[];
  /**
   * Stage AA. Parts of the slide that are emphasised while they show: "effect" (pulse, grow,
   * spin, colourPulse, teeter), "after" seconds after they appear (1 by default).
   */
  emphasis?: OutlineEmphasis[];
  /** Stage R. How the slide comes in after the one before. */
  transition?: 'fade' | 'none';
  /**
   * Stage S. The points scroll in a panel (layout "titleAndBody"), as a policy does, and the
   * learner reaches the end before going on: with "confirm", a button (its words from the
   * script) that works once they have; without, Next waits for it.
   */
  scrolling?: { confirm?: OutlineWords };
  /**
   * Stage T. Next works only when all (or any) of these hold: a reveal layer was opened, or a
   * course variable has a value. Not with "scrolling", which decides that itself.
   */
  next?: { match?: 'all' | 'any'; when: OutlineCondition[] };
  /** Stage T. A reveal layer opens when a course variable changes. */
  onVariableChange?: Array<{ variable: string; show: string }>;
  /**
   * Stage V. The slide is scored as a question: right when all (or any) of these hold, graded
   * by Next. The same conditions as "next".
   */
  graded?: { match?: 'all' | 'any'; when: OutlineCondition[] };
  /**
   * Stage W. When the learner comes back ("resume" or "reset"; left out, the timeline starts
   * again), the bar's buttons the slide hides, and "menu": false to leave it out of the menu.
   */
  navigation?: OutlineNavigation;
  /**
   * A question slide's question, in full since Session 3 (ADR 0048), changed in place when the
   * author asks. On a content slide (stage AD, ADR 0044), a question to make of it.
   */
  question?: OutlineQuestion;
  /**
   * A result slide's questions (by slide "id") and whether its result goes to the LMS, read
   * only (stage V); the course's pass mark, the tries a learner has, the time limit in minutes
   * and its Review quiz button, which an outline may change when the author asks (Session 3).
   * "attempts" and "timeLimit" null take them away; left out, they stay as they are.
   */
  result?: {
    questions: string[];
    reported: boolean;
    passMark?: number;
    review: boolean;
    /** Phase 5: the tries a learner has, and the time limit in minutes. */
    attempts?: number | null;
    timeLimit?: number | null;
  };
  /**
   * Read only (Phase 5): a draw slide, where learners get questions drawn from banks: from
   * each bank (by "id" in "banks"), a number of questions or all of them (null).
   */
  draw?: { from: Array<{ bank: string; count: number | null }>; shuffle: boolean };
  /** Read only: the slide's script, so an assistant has its words and codes. */
  script?: Array<{ code: string; en: string; ar: string }>;
  /**
   * Read only (stage AC): the slide's title as the script gave it, which a "title" may be
   * copied from (with no "source"); a slide's title isn't in its "script".
   */
  slideTitle?: { en: string; ar: string };
  /**
   * Read only (stage AC): a scenario from the script (a situation, a button per option, and
   * each option's outcome on its own layer), already built: kept as exported.
   */
  scenario?: true;
  /**
   * Read only (stage AE, ADR 0045): a scenario video, from the script's "Interactive scenario"
   * slide. The author adds the video team's file; its script is the video's. Kept as exported.
   */
  scenarioVideo?: true;
  /** Read only (Session 3): the language choice slide, kept as it is unless the author asks. */
  languageChoice?: true;
  /**
   * Session 3 (ADR 0048): true deletes the slide, with its script, when the author asks. A
   * slide the outline leaves out stays as it is.
   */
  remove?: true;
}

/** The kinds of question an outline can mark on a content slide (stage AD). */
export const OUTLINE_QUESTION_TYPES = [
  'multipleChoice',
  'multipleResponse',
  'trueFalse',
  'dragDrop',
  'matching',
  'sequence',
  'textEntry',
  'numeric',
] as const;
export type OutlineQuestionType = (typeof OUTLINE_QUESTION_TYPES)[number];

/** A string of a question, copied from the script, with the segment it comes from. */
export type OutlineSourced = OutlineWords;

/**
 * A question (stage AD). Exported question slides carry only "type", to read. On a content
 * slide it makes the slide a question: "prompt"; "choices" (the answers, or the items of drag
 * and drop, matching and sequence, in the right order for a sequence), each "right": true for
 * a right answer and, for drag and drop and matching, "place": the place it goes, from 1;
 * "places"; "answers" for text entry; "number" for numeric; "feedback" if right and if wrong.
 */
export interface OutlineQuestion {
  type: OutlineQuestionType | 'graded';
  prompt?: OutlineSourced;
  choices?: Array<OutlineSourced & { right?: boolean; place?: number }>;
  places?: OutlineSourced[];
  answers?: OutlineSourced[];
  number?: { from: number; to: number };
  matchBy?: 'drag' | 'dropdown';
  feedback?: { correct?: OutlineSourced; incorrect?: OutlineSourced };
}

/**
 * A part of the slide moving along a path (stage R): towards a side, as directions are named
 * everywhere else (the start side is the left in English, the right in Arabic), never pixels.
 */
export interface OutlinePath {
  part: OutlinePathPart;
  shape: 'line' | 'arc';
  toward: 'start' | 'end' | 'top' | 'bottom';
  /** "short" by default. */
  distance?: 'short' | 'long';
}

export interface OutlineEmphasis {
  part: OutlinePathPart;
  effect: EmphasisEffect;
  /** Seconds after the part appears; 1 when left out. */
  after?: number;
}

export const PATH_PARTS = ['title', 'points', 'illustration'] as const;
export type OutlinePathPart = (typeof PATH_PARTS)[number];
export const PATH_TOWARDS = ['start', 'end', 'top', 'bottom'] as const;
/** How far each distance goes, in px of a 1280 × 720 slide. */
export const PATH_DISTANCE = { short: 160, long: 400 } as const;

export interface OutlineNavigation {
  revisit?: 'resume' | 'reset';
  hide?: Array<'previous' | 'next' | 'submit'>;
  menu?: boolean;
}

export const NAVIGATION_BUTTONS = ['previous', 'next', 'submit'] as const;

/** A condition by name (stage T): a reveal layer opened, or a variable's value. */
export type OutlineCondition =
  | { opened: string }
  | { variable: string; operator?: OutlineOperator; value: boolean | number | string };

export const OUTLINE_OPERATORS = [
  'equals',
  'notEquals',
  'greaterThan',
  'greaterOrEqual',
  'lessThan',
  'lessOrEqual',
] as const;
export type OutlineOperator = (typeof OUTLINE_OPERATORS)[number];

export interface Outline {
  format: typeof OUTLINE_FORMAT;
  version: typeof OUTLINE_VERSION;
  /**
   * Read only: the course's title, and (stage U) whether it has music, how its seekbar works
   * and its last day, set in Haoua.
   */
  course?: {
    title?: OutlineText;
    music?: boolean;
    seekbar?: 'free' | 'afterPlayed';
    expiresOn?: string;
  };
  /**
   * Read only (Phase 5): question banks, kept out of the slides, with their questions' slide
   * IDs and kinds. Draw slides ask some of them.
   */
  banks?: Array<{
    id: string;
    title: OutlineText;
    questions: Array<{ id: string; type: string; title: OutlineText }>;
  }>;
  /** Read only (stage T): the course's variables, for "next" and "onVariableChange". */
  variables?: Array<{ name: string; type: 'boolean' | 'number' | 'text' }>;
  /** Read only (stage Y): the videos in the project, by file name, for a slide's "video". */
  videos?: string[];
  /** Read only (ADR 0053): the course's dialects, by code, with their language and name. */
  dialects?: Array<{ code: string; language: string; name: string }>;
  /** Read only (ADR 0053): the course's added languages, by code, with name and direction. */
  languages?: Array<{ code: string; name: string; direction: 'ltr' | 'rtl' }>;
  slides: OutlineSlide[];
}

/**
 * What each layout holds: how many points fit, and whether it has a picture slot. Points are
 * one box of bullets, or rows with an icon each when any point has an icon.
 */
export const LAYOUT_ROOM: Record<
  LayoutId,
  { points: number; secondColumn: number; picture: boolean; subtitle: boolean }
> = {
  titleAndBody: { points: 8, secondColumn: 0, picture: false, subtitle: false },
  titlePointsIllustration: { points: 6, secondColumn: 0, picture: true, subtitle: false },
  titleIllustrationPoints: { points: 6, secondColumn: 0, picture: true, subtitle: false },
  titleTwoColumns: { points: 5, secondColumn: 5, picture: false, subtitle: false },
  sectionTitle: { points: 0, secondColumn: 0, picture: false, subtitle: true },
  pictureAndText: { points: 5, secondColumn: 0, picture: true, subtitle: false },
};

/** A small picture of each layout for the guide: where its slots are. */
export const LAYOUT_DIAGRAMS: Record<LayoutId, string> = {
  titleAndBody:
    '+----------------+\n|     title      |\n| points         |\n|                |\n+----------------+',
  titlePointsIllustration:
    '+----------------+\n|     title      |\n| points   | ill.|\n|          |     |\n+----------------+',
  titleIllustrationPoints:
    '+----------------+\n|     title      |\n| ill. | points  |\n|      |         |\n+----------------+',
  titleTwoColumns:
    '+----------------+\n|     title      |\n| points | second|\n|        | Column|\n+----------------+',
  sectionTitle:
    '+----------------+\n|                |\n|     title      |\n|    subtitle    |\n+----------------+',
  pictureAndText:
    '+----------------+\n| ill. |  title  |\n|      | points  |\n|      |         |\n+----------------+',
};

/** In plain words, for the guide. */
export const LAYOUT_PURPOSE: Record<LayoutId, string> = {
  titleAndBody: 'A title and points across the slide.',
  titlePointsIllustration: 'A title, points, and an illustration on the end side.',
  titleIllustrationPoints: 'A title, an illustration on the start side, and points.',
  titleTwoColumns: 'A title and two columns of points ("points" and "secondColumn").',
  sectionTitle: 'A section title with a subtitle; no points.',
  pictureAndText: 'An illustration down the start side, a title and points beside it.',
};

export const PRESET_PURPOSE: Record<AnimationPreset, string> = {
  fadeIn: 'Fades in.',
  flyInFromStart: 'Flies in from the start side (the left in English, the right in Arabic).',
  floatUp: 'Floats up into place.',
  pointsOneByOne: 'Points appear one by one (for "points").',
  zoomIn: 'Zooms in from small, fading in.',
  growIn: 'Grows from nothing to full size.',
  wipeFromStart: 'Wipes in from the start side.',
  splitOpen: 'Opens from the middle towards both sides.',
  bounceIn: 'Drops in from above and bounces into place.',
  swivelIn: 'Swivels in, turning to face the learner.',
  fadeOut: 'Fades out at the end of the slide.',
  flyOutToEnd: 'Flies out to the end side.',
  zoomOut: 'Zooms out to small, fading out, at the end of the slide.',
};

export const LAYOUT_IDS = LAYOUTS.map((layout) => layout.id) as LayoutId[];
export const PRESET_IDS = Object.keys(ANIMATION_PRESETS) as AnimationPreset[];
export const ROLE_IDS: readonly ColourRole[] = COLOUR_ROLES;
