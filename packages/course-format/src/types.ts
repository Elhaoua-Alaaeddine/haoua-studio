import type { AudioClip, Caption } from './audio';
import type { CustomFont } from './custom-fonts';
import type { AddedLanguage, FontFile, PackageLanguage } from './languages';
import type { RichText } from './rich-text';
import type { LanguageId, LanguageVariant } from './variants';
import type { VectorDrawing } from './vector';

/** Every course holds both languages; the learner can switch at any time. */
export const LANGUAGES = ['en', 'ar'] as const;
export type Language = (typeof LANGUAGES)[number];

/** One value per language. An empty string means "not translated yet". */
export type LocalizedText = Record<Language, string>;

export type TextDirection = 'ltr' | 'rtl';
export type DirectionOverride = 'auto' | TextDirection;

// Geometry ------------------------------------------------------------------------------------

/** Position and size in stage pixels; rotation in degrees. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

/** Shared geometry plus optional per-language overrides that fall back to `base`. */
export interface Geometry {
  base: Rect;
  en?: Partial<Rect>;
  ar?: Partial<Rect>;
}

export function resolveGeometry(geometry: Geometry, language: Language): Rect {
  return { ...geometry.base, ...geometry[language] };
}

// Media ---------------------------------------------------------------------------------------

/** A file in the project's content-addressed assets/ folder. `key` is its file name. */
export interface Asset {
  key: string;
  sha256: string;
  ext: string;
  mime: string;
  bytes: number;
  /** The file name the author imported, shown in the editor. */
  name: string;
  width?: number;
  height?: number;
  durationMs?: number;
  /**
   * Stage AC (decision 58): a recording or music track that went in as it came, because
   * Windows' media encoders were missing: not at the course's bitrate, loudness not evened out.
   */
  unconverted?: boolean;
  /**
   * Session 3 on 0.8.6 (ADR 0052): a voiceover's pauses, from and to in milliseconds, as FFmpeg's
   * silencedetect found them; for placing its script parts and cutting it.
   */
  pauses?: Array<[number, number]>;
}

/**
 * A reference to media (image now; audio, video and captions later) with optional
 * per-language variants that fall back to the shared one, like geometry (ADR 0003).
 */
export interface MediaRef {
  base: string | null;
  en?: string;
  ar?: string;
}

export function resolveMedia(media: MediaRef, language: Language): string | null {
  return media[language] ?? media.base;
}

// Objects -------------------------------------------------------------------------------------

/** Entrances and exits (stage L, ADR 0018); zoom to swivel came in stage R (ADR 0022). */
export const ANIMATION_EFFECTS = [
  'fade',
  'fly',
  'float',
  'zoom',
  'grow',
  'wipe',
  'split',
  'bounce',
  'swivel',
] as const;
export type AnimationEffect = (typeof ANIMATION_EFFECTS)[number];

/** Emphasis (stage AA, ADR 0032): played on an object while it shows, to draw the eye. */
export const EMPHASIS_EFFECTS = ['pulse', 'grow', 'spin', 'colourPulse', 'teeter'] as const;
export type EmphasisEffect = (typeof EMPHASIS_EFFECTS)[number];

export interface Emphasis {
  effect: EmphasisEffect;
  /** One play, 500 to 5000 ms. */
  durationMs: number;
  /** 1 to 3 plays in a row. */
  repeat: number;
  /** This long after the object appears on its timeline; null: only when a trigger plays it. */
  atMs: number | null;
  /** A colour pulse's colour: a colour role, resolved to #RRGGBB in course.json. */
  colour?: string;
}

/** The effects that come from, or go to, a side; a split opens sideways or up and down. */
export const DIRECTED_EFFECTS: readonly AnimationEffect[] = ['fly', 'float', 'wipe', 'bounce'];

/**
 * Where a fly, float, wipe or bounce comes from, or goes to. `start` and `end` follow the
 * reading direction: the start side is the left in English and the right in Arabic. A split
 * opens from the middle towards the sides (`start` or `end`) or the top and bottom.
 */
export type AnimationDirection = 'start' | 'end' | 'top' | 'bottom';

export interface AnimationSpec {
  kind: 'entrance' | 'exit';
  effect: AnimationEffect;
  /** Fly and float; fade ignores it. */
  direction: AnimationDirection;
  durationMs: number;
  /** A text box's paragraphs and list items one after another, this far apart. */
  byParagraph?: {
    stepMs: number;
    /**
     * Each part enters when its script segment is heard (stage N): the part's segment code in
     * each language, matched by its text, or null for a part with none, which follows the one
     * before it by `stepMs`.
     */
    bySegment?: boolean;
    segments?: Partial<Record<Language, Array<string | null>>>;
    /** Worked out for one language by `resolveObjectTiming`: each part's delay. */
    delaysMs?: number[];
  };
}

/**
 * A motion path (stage R, ADR 0022): a line or an arc from where the object is to where it
 * goes, in stage pixels of the English layout. A "move along" action starts it, from any
 * trigger: when the timeline starts, at a cue point or on a click, as in Storyline. The object
 * stays at the end until it moves again; every move starts from the object's own place.
 */
export interface MotionPath {
  id: string;
  /** Author-facing, shown in trigger sentences: "Line 1". */
  name: string;
  shape: 'line' | 'arc';
  /** Where it ends, from the object's place. */
  dx: number;
  dy: number;
  /**
   * How far an arc bows out from the straight line at its middle, in px, to the left of the
   * way it goes (negative: to the right). Lines have 0.
   */
  bend: number;
  durationMs: number;
  easing: PathEasing;
  /**
   * In Arabic, the path is mirrored left to right when its object's layout is (the object has
   * its own Arabic place). On by default.
   */
  mirror: boolean;
}

export type PathEasing = 'none' | 'in' | 'out' | 'inOut';

/** A named moment on a timeline, which triggers can wait for. */
export interface CuePoint {
  id: string;
  name: string;
  atMs: number;
}

export interface TimelineRange {
  startMs: number;
  /** `null` means "until the end of the slide". */
  endMs: number | null;
}

export interface TextStyle {
  size: number;
  color: string;
  /**
   * Added languages (ADR 0053): a text size of an added language's own, where its script needs
   * less than `size` to fit, by its id. Absent: `size`.
   */
  sizes?: Record<string, number>;
}

export interface BoxStyle {
  fill: string | null;
  stroke: string | null;
  strokeWidth: number;
  cornerRadius: number;
  padding: number;
  verticalAlign: 'top' | 'middle' | 'bottom';
  opacity: number;
  /** Default text style for runs that don't set their own. */
  text: TextStyle;
}

/**
 * Object states (stage Q, ADR 0021), as Storyline's built-in ones: hover and pressed while the
 * learner points at or presses the object; selected, visited and disabled until something
 * changes them. Normal is the object's own style.
 */
export const OBJECT_STATES = ['hover', 'pressed', 'selected', 'visited', 'disabled'] as const;
export type ObjectStateName = (typeof OBJECT_STATES)[number];

/** The states that last: a click or a trigger sets them, and they are kept for resume. */
export type LastingState = 'normal' | 'selected' | 'visited' | 'disabled';

/** How a state looks: only what differs from the object's normal look. */
export interface StateLook {
  fill?: string | null;
  stroke?: string | null;
  /** The text colour. */
  text?: string;
  opacity?: number;
  /** A tick at the inline-end side (visited), with words for screen readers. */
  tick?: boolean;
}

interface ObjectBase {
  id: string;
  /** Author-facing name, shown in the editor and in trigger sentences. */
  name: string;
  geometry: Geometry;
  altText: LocalizedText;
  /** Decorative objects are hidden from screen readers. */
  decorative: boolean;
  /** `null` means automatic order. */
  tabOrder: number | null;
  timeline: TimelineRange;
  animations: AnimationSpec[];
  hiddenAtStart: boolean;
  /**
   * Starts with a script segment (stage N): `offsetMs` after the segment is heard, in each
   * language from that language's recording, so the Arabic re-times itself to the Arabic
   * audio. Without a recording in a language, `timeline` applies.
   */
  startsWith?: { segment: string; offsetMs: number };
  /** The object's states (stage Q): colours resolved, a button's automatic ones worked out. */
  states?: Partial<Record<ObjectStateName, StateLook>>;
  /** Motion paths (stage R), started by "move along" actions. */
  paths?: MotionPath[];
  /**
   * Stage S: the scrolling panel this object sits in, by ID. Its geometry stays in slide
   * coordinates, so moving the panel moves it, and it scrolls with the panel's content.
   */
  panelId?: string;
  /**
   * Phase 5 (ADR 0041): the group this object is in, by ID. Its geometry stays in slide
   * coordinates; the player draws it inside the group, so showing, hiding and animating the
   * group does it to all its members.
   */
  groupId?: string;
  /** Stage AA: an effect played while it shows. */
  emphasis?: Emphasis;
}

interface TextContent {
  content: Record<Language, RichText>;
  /**
   * Shown in every language (user, 23 Dec 2026, ADR 0059): each language the package offers
   * gives its own lines, shown one under another in the package's order, each in its own fonts,
   * the same whichever language is shown. A language choice slide's title, which learners read
   * before they choose. Absent: the shown language's own words, as everywhere else.
   */
  everyLanguage?: true;
  /** Per-language override of the course text direction for this box. */
  textDirection: Partial<Record<Language, DirectionOverride>>;
  style: BoxStyle;
}

export interface TextObject extends ObjectBase, TextContent {
  type: 'text';
}

export type ShapeKind = 'rectangle' | 'ellipse';

export interface ShapeObject extends ObjectBase, TextContent {
  type: 'shape';
  shape: ShapeKind;
}

export interface ButtonObject extends ObjectBase, TextContent {
  type: 'button';
}

export interface CropRect {
  /** Fractions of the source image, 0 to 1. */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ImageObject extends ObjectBase {
  type: 'image';
  /**
   * A logo slot (stage J2): the picture is the client's logo or ours, from the course's client
   * profile, already in `media`. The player ignores it; the editor shows which slot it is.
   */
  logo?: 'client' | 'ours';
  media: MediaRef;
  fit: 'contain' | 'cover' | 'fill';
  crop: CropRect | null;
}

/**
 * A video (stage Y, ADR 0030): an MP4 the learner's browser plays, with the bar's play/pause,
 * seekbar, volume and CC as its controls.
 */
export interface VideoObject extends ObjectBase {
  type: 'video';
  /** The MP4 file, with a version per language where the course has one. */
  media: MediaRef;
  /** The picture shown until it plays. */
  poster: MediaRef;
  fit: 'contain' | 'cover';
  /**
   * `timeline`: it plays from its start on the layer's timeline, and follows the seekbar.
   * `trigger`: it waits for a "play media" action.
   */
  start: 'timeline' | 'trigger';
  /** Played without its sound. */
  muted: boolean;
  /** Timed from the start of the video, in each language. */
  captions: Record<Language, Caption[]>;
}

export interface HotspotObject extends ObjectBase {
  type: 'hotspot';
  shape: ShapeKind;
}

/** The answer choices of the slide's question, laid out as one accessible list. */
export interface ChoiceListObject extends ObjectBase {
  type: 'choiceList';
  style: BoxStyle;
}

/**
 * Motion while an object shows (stage M, ADR 0019), separate from its entrance and exit:
 * sway (rock around the pivot), pulse (grow and shrink), float (bob up and down), draw-on
 * (trace the outlines, then fill), swap (turn into another icon), spin (turn round) and, for
 * an illustration's part, blink (close quickly top to bottom and open again, as an eye does).
 * Under `prefers-reduced-motion` nothing moves: a draw-on shows drawn, a swap changes at once.
 */
export type MotionPreset = 'sway' | 'pulse' | 'float' | 'drawOn' | 'swap' | 'spin' | 'blink';

export interface Motion {
  preset: MotionPreset;
  /** One sway, pulse, float or turn; or the whole draw-on or swap. */
  durationMs: number;
  /** After the object appears. */
  delayMs: number;
  /** Repeats while the object shows (sway, pulse, float, spin and blink). */
  loop: boolean;
}

/** One icon from the icon library (Phosphor, MIT), with its drawing. */
export interface IconGlyph {
  /** The library's name, such as `lightbulb`. */
  name: string;
  /** Outline or filled. */
  weight: 'regular' | 'fill';
  drawing: VectorDrawing;
}

export interface IconObject extends ObjectBase {
  type: 'icon';
  glyph: IconGlyph;
  /** `#RRGGBB`; in the editor usually a colour role. */
  colour: string;
  motion: Motion | null;
  /** What a swap turns the icon into. */
  swapTo: IconGlyph | null;
}

/** A named part of an illustration, with the point it turns and grows around. */
export interface IllustrationPart {
  name: string;
  /** In the drawing's own units; the part's middle when null. */
  pivot: [number, number] | null;
  motion: Motion | null;
}

export interface IllustrationObject extends ObjectBase {
  type: 'illustration';
  illustration: {
    /** The library's ID, such as `lightbulb-idea`. */
    id: string;
    /** One of our own stand-in drawings, not finished artwork: the pre-publish check says so. */
    placeholder: boolean;
    drawing: VectorDrawing;
  };
  parts: IllustrationPart[];
}

/**
 * A scrolling panel (stage S, ADR 0023), as Storyline's: a box that holds other objects (they
 * name it as their `panelId`) and scrolls them when they don't fit, by mouse wheel, touch,
 * keyboard or screen reader. Its scroll bar is on the reading side's end: on the left in
 * Arabic. Its name or alt text names it as a region.
 */
export interface PanelObject extends ObjectBase {
  type: 'panel';
  style: BoxStyle;
}

/**
 * A table (Phase 5, ADR 0041): its rows, columns and widths shared by both languages, each
 * cell's text per language. In Arabic the columns run right to left; screen readers get a real
 * table, its header row and column marked.
 */
export interface TableObject extends ObjectBase {
  type: 'table';
  /** Columns in order, each its share of the table's width. */
  columns: Array<{ id: string; width: number }>;
  rows: TableRow[];
  /** The first row, and the first column, are headers. */
  header: { row: boolean; column: boolean };
  /** Cells' fill, the borders, padding, and the text's size and colour. */
  style: BoxStyle;
  /** The header cells' fill; none for the cells' own. */
  headerFill: string | null;
}

export interface TableRow {
  id: string;
  /** One per column, in the columns' order. `id` is `<row ID>:<column ID>`. */
  cells: Array<{ id: string; content: Record<Language, RichText> }>;
}

/**
 * A group (Phase 5, ADR 0041): one level, around the objects that name it as their `groupId`.
 * It has no look of its own; its geometry is its members' bounds, and its timeline, entrance
 * and exit, visibility and triggers' show and hide apply to them all.
 */
export interface GroupObject extends ObjectBase {
  type: 'group';
}

export type CourseObject =
  | TableObject
  | GroupObject
  | TextObject
  | ShapeObject
  | ButtonObject
  | ImageObject
  | HotspotObject
  | ChoiceListObject
  | IconObject
  | IllustrationObject
  | PanelObject
  | VideoObject;

export type ObjectType = CourseObject['type'];

// Triggers ------------------------------------------------------------------------------------

export type PlayerButton = 'next' | 'previous' | 'submit';

export type ClickTarget =
  | { kind: 'object'; objectId: string }
  | { kind: 'player'; button: PlayerButton };

export type TriggerEvent =
  | { type: 'timelineStart' }
  | { type: 'timelineEnd' }
  /** The layer's timeline reaches one of its cue points (stage L). */
  | { type: 'cuePoint'; cuePointId: string }
  /** An object's lasting state changed to this one, by a click or a trigger (stage Q). */
  | { type: 'stateChange'; objectId: string; state: LastingState }
  /** Stage S: the learner has seen the end of a scrolling panel's content, once a visit. */
  | { type: 'panelEnd'; objectId: string }
  /** Stage Y: a video played to its end. */
  | { type: 'mediaEnd'; objectId: string }
  /** Stage T: a trigger changed the variable's value. */
  | { type: 'variableChange'; variableId: string }
  | { type: 'click'; target: ClickTarget };

export type SlideTarget =
  | { kind: 'next' }
  | { kind: 'previous' }
  | { kind: 'slide'; slideId: string };

export type VariableValue = boolean | number | string;

export type VariableOperation =
  | { kind: 'set'; value: VariableValue }
  | { kind: 'add'; amount: number }
  | { kind: 'subtract'; amount: number }
  | { kind: 'toggle' };

export type Action =
  | { type: 'jumpToSlide'; target: SlideTarget }
  | { type: 'setVariable'; variableId: string; operation: VariableOperation }
  | { type: 'showObject'; objectId: string }
  | { type: 'hideObject'; objectId: string }
  | { type: 'showLayer'; layerId: string }
  | { type: 'hideLayer'; layerId: string }
  | { type: 'submitAnswer' }
  | { type: 'submitResults' }
  | { type: 'retryQuiz' }
  /** Stage V: goes through the result slide's questions, showing the learner's answers. */
  | { type: 'reviewQuiz' }
  | { type: 'openUrl'; url: LocalizedText }
  /** English, Arabic or an added language (ADR 0053). */
  | { type: 'changeLanguage'; language: LanguageId }
  /** Stage Q: normal, selected, visited or disabled. */
  | { type: 'changeState'; objectId: string; state: LastingState }
  /** Stage R: moves the object along one of its motion paths. */
  | { type: 'movePath'; objectId: string; pathId: string }
  /** Stage Y: plays a video from its start, or stops it and goes back to its start. */
  | { type: 'playMedia'; objectId: string }
  | { type: 'stopMedia'; objectId: string }
  /** Stage AA: plays an object's emphasis now. */
  | { type: 'emphasise'; objectId: string };

export type ComparisonOperator =
  | 'equals'
  | 'notEquals'
  | 'greaterThan'
  | 'greaterOrEqual'
  | 'lessThan'
  | 'lessOrEqual';

/** A variable compared with a value. Older courses have no `kind`. */
export interface VariableCondition {
  kind?: 'variable';
  variableId: string;
  operator: ComparisonOperator;
  value: VariableValue;
}

/** Stage T: an object is, or is not, in a lasting state, such as "Button 2 is Visited". */
export interface StateCondition {
  kind: 'state';
  objectId: string;
  /** False for "is not". */
  is: boolean;
  state: LastingState;
}

export type Condition = VariableCondition | StateCondition;

export interface Trigger {
  id: string;
  /** Authors disable triggers instead of deleting them. */
  enabled: boolean;
  event: TriggerEvent;
  conditions: Condition[];
  /**
   * Stage T: whether all the conditions must hold (AND, the default, as before) or any one of
   * them (OR).
   */
  match?: 'all' | 'any';
  actions: Action[];
}

// Variables -----------------------------------------------------------------------------------

export type VariableType = 'boolean' | 'number' | 'text';

export interface Variable {
  id: string;
  name: string;
  type: VariableType;
  defaultValue: VariableValue;
}

/** Read-only variables the player provides. Their IDs contain a dot, which generated IDs never do. */
export const BUILT_IN_VARIABLES = {
  language: 'builtin.language',
  score: 'builtin.score',
  progress: 'builtin.progress',
} as const;

// Quiz ----------------------------------------------------------------------------------------

export interface Choice {
  id: string;
  /** ASCII ID sent to the LMS as the learner response. Display text is never sent. */
  reportingId: string;
  text: LocalizedText;
  /**
   * Drag and drop (30 Nov): an icon or picture on an item or place, as design. Its words stay
   * shown and are its accessible name; the picture says nothing to screen readers.
   */
  picture?: ChoicePicture;
}

/** An icon from the library, or a picture from the project (per language, like a picture object). */
export type ChoicePicture = { kind: 'icon'; glyph: IconGlyph } | { kind: 'image'; media: MediaRef };

/**
 * Stage V adds multiple response (checkboxes: every right choice and no other) and graded, a
 * slide of any design whose right answer is a set of conditions on its objects and variables.
 * Phase 5 (ADR 0041) adds drag and drop (items onto places), matching (items to targets),
 * sequence (items in order), text entry and numeric.
 */
export type QuestionType =
  | 'multipleChoice'
  | 'trueFalse'
  | 'multipleResponse'
  | 'graded'
  | 'dragDrop'
  | 'matching'
  | 'sequence'
  | 'textEntry'
  | 'numeric';

/** Phase 5: a numeric question's right answers, from and to; one number has both the same. */
export interface NumericAnswer {
  from: number;
  to: number;
}

export interface Question {
  /** ASCII ID sent to the LMS as the interaction ID. */
  reportingId: string;
  type: QuestionType;
  /** Plain text of the question, used for the LMS interaction description. */
  prompt: LocalizedText;
  choices: Choice[];
  correctChoiceId: string | null;
  /** Stage V, multiple response: the right choices. All of them and no other is right. */
  correctChoiceIds?: string[];
  /** Stage V, a graded slide: right when these conditions hold. It has no choices. */
  correctWhen?: GradedAnswer;
  /**
   * Phase 5, drag and drop and matching: where the items (the choices) go, the places or the
   * other list, each with its own reporting ID.
   */
  targets?: Choice[];
  /** Phase 5, drag and drop and matching: each item's right target, by their IDs. */
  pairs?: Record<string, string>;
  /** Phase 5, matching: dragged (the default) or chosen from a drop-down beside each item. */
  matchBy?: 'drag' | 'dropdown';
  /**
   * Phase 5, text entry: the right answers in each language; what is typed is checked against
   * both languages' answers. Sequence questions' right order is the choices' own.
   */
  answers?: Record<Language, string[]>;
  /** Phase 5, text entry: compare exactly, but for case and spaces at the ends. */
  exact?: boolean;
  /** Phase 5, numeric: the right number, or range. */
  numeric?: NumericAnswer;
  shuffle: boolean;
  points: number;
  /**
   * After Submit, marks the learner's answer correct or incorrect with an icon and colour
   * (decision 28). On by default.
   */
  showResultOnChoices: boolean;
  /** Shown after Submit; the learner stays inside the layer until it closes (decision 29). */
  feedback: { correctLayerId: string | null; incorrectLayerId: string | null };
}

/** A graded slide's right answer (stage V): conditions, as a trigger's, all or any of them. */
export interface GradedAnswer {
  conditions: Condition[];
  match: 'all' | 'any';
}

export interface ResultSettings {
  passedLayerId: string | null;
  failedLayerId: string | null;
  /**
   * Stage V: the question slides this result scores, by ID. Without it, the questions after
   * the result slide before it (or the course's start) and up to this one.
   */
  questions?: string[];
  /**
   * Phase 5 (ADR 0041): how many tries the learner has at this quiz, 1 to 10, within the LMS's
   * attempt. Without it, as many as they like.
   */
  attempts?: number;
  /** Phase 5: a time limit for this quiz, in minutes, 1 to 120. */
  timeLimit?: TimeLimit;
}

/**
 * Phase 5 (ADR 0041): a quiz's time limit. The clock starts at the first question the result
 * scores and stops while the course is closed. Ten times the limit can be asked for, 20 seconds
 * before the end, unless the author turned that off (WCAG 2.2.1).
 */
export interface TimeLimit {
  minutes: number;
  moreTime: boolean;
  /** Why learners can't ask for more time; the accessibility statement says it. */
  noMoreTimeReason?: LocalizedText;
}

/**
 * Phase 5 (ADR 0041): a draw slide's questions. When it plays, the learner gets questions drawn
 * from banks in its place: once per attempt, again for "Try again", kept through a resume and a
 * language switch.
 */
export interface QuestionDraw {
  /** From each bank, a number of questions, or every one (null). */
  from: Array<{ bankId: string; count: number | null }>;
  /** Shuffle the drawn questions, or keep each bank's order. */
  shuffle: boolean;
}

/** Phase 5 (ADR 0041): a bank of question slides, kept out of the slide flow. */
export interface QuestionBank {
  id: string;
  title: LocalizedText;
}

// Slides and course ---------------------------------------------------------------------------

export interface Layer {
  id: string;
  name: string;
  /** Back to front. */
  objects: CourseObject[];
  triggers: Trigger[];
  /**
   * The layer's own timeline (stage L): it starts when the layer is shown. The base layer's
   * is the slide's `durationMs`. Older courses have none: 5 seconds.
   */
  durationMs?: number;
  cuePoints?: CuePoint[];
  /** Voiceover clips on this layer's timeline, in both languages (stage N). */
  audio?: AudioClip[];
  /** Stage Q. Showing this layer hides the slide's other layers (as Storyline does by default). */
  hideOthers?: boolean;
  /** Stage Q. While it shows, the rest of the slide can't be used, only this layer. */
  modal?: boolean;
  /** Stage Q. The slide's own timeline waits while this layer shows. */
  pauseSlide?: boolean;
}

export type SlideKind = 'content' | 'question' | 'result';

export interface Slide {
  id: string;
  kind: SlideKind;
  title: LocalizedText;
  durationMs: number;
  base: Layer;
  layers: Layer[];
  question?: Question;
  result?: ResultSettings;
  /** Stage Q. The course background doesn't show behind this slide. */
  hideBackground?: boolean;
  /** Stage R. How the slide comes in after the one before it. */
  transition?: SlideTransition;
  /**
   * Stage W: when the learner comes back to the slide, it resumes as they left it or starts
   * afresh, its objects' states included (Storyline's "When revisiting"). Without it, the
   * timeline starts again with its layers closed, and objects keep their states.
   */
  revisit?: SlideRevisit;
  /** Stage W: player buttons this slide doesn't show. */
  hideButtons?: PlayerButton[];
  /** Stage W: the slide isn't listed in the player's menu. */
  hideFromMenu?: boolean;
  /**
   * Phase 4 (ADR 0039): a scenario. With Detailed reporting, a click on one of its buttons that
   * opens a layer is reported as the learner's choice. The scenario template marks it.
   */
  scenario?: true;
  /**
   * Stage AE (ADR 0045): a scenario video, made from a script's "Interactive scenario" slide.
   * The check before publishing wants its video; the player plays it as any slide.
   */
  scenarioVideo?: true;
  /**
   * Phase 5 (ADR 0041): the question bank this slide belongs to. Bank slides come after the
   * course's slides, bank by bank, and are never played in place: only drawn.
   */
  bankId?: string;
  /** Phase 5: a draw slide, which stands where its drawn questions go. It has no content. */
  draw?: QuestionDraw;
}

export type SlideRevisit = 'resume' | 'reset';

/** A slide transition (stage R): the slide fades in over the one before. */
export interface SlideTransition {
  effect: 'fade';
  durationMs: number;
}

export type Numerals = 'latn' | 'arab';

/** Stage AC (decision 59): a course in both languages, or in one only. */
export type CourseLanguages = 'both' | Language;

export interface CourseSettings {
  stage: { width: number; height: number };
  defaultLanguage: Language;
  /**
   * Stage AC (decision 59): the languages the course is in. Absent means both, as every course
   * made before it. A one-language course never offers the other language.
   */
  languages?: CourseLanguages;
  textDirection: Record<Language, TextDirection>;
  numerals: Numerals;
  fonts: Record<Language, string>;
  quiz: {
    passMarkPercent: number;
    allowRetry: boolean;
    /** Stage V: the result slide whose result goes to the LMS. Without it, the last one. */
    reportedResultId?: string;
    /** Stage V: review marks the right answers as well as the learner's. On by default. */
    reviewShowsAnswers?: boolean;
  };
  player: {
    restrictedNavigation: boolean;
    resumePrompt: boolean;
    showMenu: boolean;
    showProgress: boolean;
    /**
     * The player's own accent (its bar, buttons and current item), `#RRGGBB`. In the editor a
     * colour role, `role:primary` by default (stage J2). Older courses have none.
     */
    accent?: string;
    /**
     * Stage U: the seekbar in the bar moves freely, or only once the slide has played
     * through (compliance courses). Older courses: once played.
     */
    seekbar?: SeekbarMode;
  };
  /** Stage U: one music track for the whole course, in both languages. */
  music?: CourseMusic;
  /**
   * Stage U: the last day the course can be taken, `YYYY-MM-DD`, on the learner's device clock;
   * after it the course says it is no longer available and leaves the LMS's data alone.
   */
  expiresOn?: string;
  /** Per-course overrides of the built-in player labels. */
  labels: Record<Language, Record<string, string>>;
  /**
   * Dialects (ADR 0053): variants of the course languages, such as Emirati Arabic. Absent in a
   * course without any, and in published packages, which play the chosen one in its parent's
   * place.
   */
  variants?: LanguageVariant[];
  /** Dialects: the name learners see for a language or variant, where the author set one. */
  languageNames?: Record<string, string>;
  /** Dialects: the word in audio file names for English or Arabic, where the author set one. */
  fileWords?: Partial<Record<Language, string>>;
  /** Dialects: the languages and variants the author last chose to publish. */
  publishLanguages?: string[];
  /**
   * Dialects, in a published package: the language tag a language plays under, where a variant
   * took its place (`ar-AE`). Absent: the language's own code.
   */
  languageTags?: Partial<Record<Language, string>>;
  /** Course logo at the top of the player menu, with per-language variants. */
  logo?: MediaRef;
  /**
   * Added languages (ADR 0053, 22 Dec 2026): languages beyond English and Arabic, with their own
   * words and recordings. Absent in a course without any, and in published packages, which list
   * theirs in `packageLanguages`.
   */
  addedLanguages?: AddedLanguage[];
  /** A font file the author chose for a language's text, by language id. */
  fontFiles?: Record<string, FontFile>;
  /**
   * Stage AQ (ADR 0060): the fonts the author added, from this computer or a font file, each
   * face a WOFF2 copy among the assets. A published package carries only those its text uses.
   */
  customFonts?: CustomFont[];
  /**
   * In a published package with an added language: every language it offers, in order, as the
   * player plays it. Absent: English and Arabic (or the one in `languages`), as before.
   */
  packageLanguages?: PackageLanguage[];
  /** As the player plays an added language: the labels' language in a layout's place. */
  labelLanguage?: Partial<Record<Language, Language>>;
  /** As the player plays an added language: the numbering system in a layout's place. */
  digits?: Partial<Record<Language, string>>;
  /**
   * Only in a language's view (`languageView`), never saved or published: the layouts' course
   * fonts as published, which `fonts` no longer shows once an added language has taken its
   * layout's place. `languageFonts` reads them.
   */
  layoutFonts?: Record<Language, string>;
}

export type SeekbarMode = 'free' | 'afterPlayed';

export interface CourseMusic {
  /** The audio file, by asset key. */
  asset: string;
  /** 0 to 1, against the voiceovers' full volume. */
  volume: number;
  /** Lower the music while a voiceover plays. On by default. */
  duck: boolean;
}

export interface Course {
  formatVersion: number;
  id: string;
  title: LocalizedText;
  settings: CourseSettings;
  variables: Variable[];
  slides: Slide[];
  /** Phase 5 (ADR 0041): question banks; their slides are in `slides`, with their `bankId`. */
  banks?: QuestionBank[];
  /**
   * Whom learners contact when something doesn't work for them, from the company detail
   * `AccessibilityContact`: the accessibility statement names it (ADR 0042, 30 Nov).
   */
  accessibilityContact?: LocalizedText;
  /**
   * Stage Q. A layer shown behind every slide (unless the slide hides it): the client's logo,
   * a brand bar, a background picture. Not on a timeline.
   */
  background?: Layer;
  /** Only the assets the course references. */
  assets: Asset[];
  /**
   * Phase 4 (ADR 0039): how the package reports beyond SCORM's data model, written by Publish.
   * Absent in the editor, the preview and packages published before Phase 4: SCORM as before.
   */
  tracking?: CourseTracking;
}

/** How much a course reports about a learner (ADR 0039). Standard is what SCORM reports. */
export type ReportingLevel = 'standard' | 'detailed';

/** What Publish writes into a package's course.json for cmi5 or an LRS (ADR 0039). */
export interface CourseTracking {
  /**
   * Dialects and added languages (ADR 0053): the tag each language plays under in this package,
   * such as ar-AE, by its id.
   */
  languageTags?: Partial<Record<string, string>>;
  /**
   * The course's activity ID: `https://<TrackingDomain>/xapi/courses/<course ID>`. Slides,
   * questions and videos are below it, by their internal IDs, never their titles.
   */
  courseIri: string;
  level: ReportingLevel;
  /** A cmi5 package: what its cmi5.xml says. */
  cmi5?: {
    /** CompletedAndPassed when a result slide reports; Completed, at the last slide, otherwise. */
    moveOn: 'CompletedAndPassed' | 'Completed';
    /** The pass mark, 0 to 1, when a result slide reports. */
    masteryScore: number | null;
    launchMethod: 'AnyWindow' | 'OwnWindow';
  };
  /**
   * Stage 4E: "Also send detailed tracking to an LRS", for SCORM and cmi5 packages: where, with
   * the client profile's write-only key, and the LMS's address that learners are accounts on.
   */
  lrs?: {
    /** The LRS's xAPI address. */
    endpoint: string;
    /** The Authorization header for the write-only key: "Basic …". */
    authorization: string;
    /** The LMS's address: learners are accounts on it, named by their learner ID. */
    homePage: string;
    /**
     * When the client profile sends pseudonyms (24 Nov): learners go to the LRS as HMAC-SHA-256
     * of their learner ID with this secret, never as the ID itself.
     */
    pseudonymSecret?: string;
  };
}

/** The languages a course is in (decision 59): both unless it is set to one. */
export function courseLanguages(course: {
  settings: Pick<CourseSettings, 'languages'>;
}): Language[] {
  const set = course.settings.languages;
  return set === 'en' || set === 'ar' ? [set] : [...LANGUAGES];
}
