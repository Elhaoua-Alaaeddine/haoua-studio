import {
  type Action,
  type BoxStyle,
  type CourseSettings,
  type ObjectType,
  type ReportingLevel,
  roleColour,
  type SlideKind,
  type TextStyle,
  type TriggerEvent,
} from '@haoua/course-format';

/** Storyline's default slide length when a slide has no media. */
export const DEFAULT_SLIDE_DURATION_MS = 5000;

/** Settings a new course starts with (decisions 9, 10 and 11). */
export const DEFAULT_SETTINGS: Omit<CourseSettings, 'labels'> = {
  stage: { width: 1280, height: 720 },
  defaultLanguage: 'en',
  textDirection: { en: 'ltr', ar: 'rtl' },
  numerals: 'latn',
  fonts: { en: 'Raleway', ar: 'Tajawal' },
  quiz: { passMarkPercent: 80, allowRetry: true },
  player: {
    restrictedNavigation: false,
    resumePrompt: true,
    showMenu: true,
    showProgress: true,
    accent: roleColour('primary'),
  },
};

/** The standards Haoua publishes; chosen at Publish, SCORM 2004 by default (decision 65). */
export type PublishStandard = 'scorm2004' | 'scorm12' | 'cmi5';

export const PUBLISH_STANDARDS: readonly PublishStandard[] = ['scorm2004', 'scorm12', 'cmi5'];

export interface PublishSettings {
  standard: PublishStandard;
  reporting: 'passedFailed';
  /** How much cmi5 reports about a learner (ADR 0039): Standard unless the author chose more. */
  level: ReportingLevel;
  /** cmi5 only: the LMS opens the course in a new window (launchMethod OwnWindow). */
  newWindow: boolean;
  /** Stage 4E: "Also send detailed tracking to an LRS", off unless the author turns it on. */
  sendToLrs: boolean;
  /** The course's own LRS, used when its client profile has none. */
  lrs?: LrsSettings;
}

/**
 * An LRS for detailed tracking next to SCORM or cmi5 (stage 4E): its xAPI address, a write-only
 * key and its secret, and the LMS's address that learners are accounts on. With `pseudonyms`
 * (24 Nov), learners go to it as a pseudonym made from their learner ID with `pseudonymSecret`,
 * made once for the profile, so records can be matched back to employees only with it.
 */
export interface LrsSettings {
  endpoint: string;
  key: string;
  secret: string;
  homePage: string;
  pseudonyms: boolean;
  pseudonymSecret: string;
}

/** LRS settings from stored JSON, or nothing when they aren't there. */
export function readLrs(value: unknown): LrsSettings | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const lrs = value as Record<string, unknown>;
  const text = (field: unknown) => (typeof field === 'string' ? field : '');
  return {
    endpoint: text(lrs.endpoint),
    key: text(lrs.key),
    secret: text(lrs.secret),
    homePage: text(lrs.homePage),
    pseudonyms: lrs.pseudonyms === true,
    pseudonymSecret: text(lrs.pseudonymSecret),
  };
}

/** Publish defaults (decision 65). Stored with the project, not exported in course.json. */
export const DEFAULT_PUBLISH: PublishSettings = {
  standard: 'scorm2004',
  reporting: 'passedFailed',
  level: 'standard',
  newWindow: false,
  sendToLrs: false,
};

/** A stored standard, or SCORM 2004 when it isn't one Haoua knows. */
export function readStandard(value: unknown): PublishStandard {
  return value === 'scorm12' || value === 'cmi5' ? value : 'scorm2004';
}

// Colours are roles (ADR 0015): the course's palette decides them, and the export resolves
// them, so a client's colours reach every new object.
const BODY_TEXT: TextStyle = { size: 24, color: roleColour('bodyText') };

const PLAIN_BOX: BoxStyle = {
  fill: null,
  stroke: null,
  strokeWidth: 0,
  cornerRadius: 0,
  padding: 8,
  verticalAlign: 'top',
  opacity: 1,
  text: BODY_TEXT,
};

export const DEFAULT_STYLES: Record<
  Exclude<ObjectType, 'image' | 'hotspot' | 'icon' | 'illustration' | 'video' | 'group'>,
  BoxStyle
> = {
  text: PLAIN_BOX,
  shape: { ...PLAIN_BOX, fill: roleColour('secondary'), padding: 16, verticalAlign: 'middle' },
  button: {
    ...PLAIN_BOX,
    fill: roleColour('primary'),
    cornerRadius: 8,
    padding: 12,
    verticalAlign: 'middle',
    text: { size: 20, color: '#FFFFFF' },
  },
  choiceList: { ...PLAIN_BOX, text: { size: 22, color: BODY_TEXT.color } },
  // Stage S: a light frame in the course's colours, so the scrolling area is easy to see.
  panel: {
    ...PLAIN_BOX,
    fill: roleColour('background'),
    stroke: roleColour('secondary'),
    strokeWidth: 2,
    cornerRadius: 8,
    padding: 0,
  },
  // Phase 5: cells with thin borders in the secondary role, text at body size.
  table: {
    ...PLAIN_BOX,
    fill: null,
    stroke: roleColour('secondary'),
    strokeWidth: 1,
    cornerRadius: 0,
    padding: 8,
    text: { ...PLAIN_BOX.text, size: 20 },
  },
};

/** The trigger each new slide starts with, as in Storyline. */
export const DEFAULT_TRIGGERS: Record<SlideKind, { event: TriggerEvent; actions: Action[] }> = {
  content: {
    event: { type: 'click', target: { kind: 'player', button: 'next' } },
    actions: [{ type: 'jumpToSlide', target: { kind: 'next' } }],
  },
  question: {
    event: { type: 'click', target: { kind: 'player', button: 'submit' } },
    actions: [{ type: 'submitAnswer' }],
  },
  result: {
    event: { type: 'timelineStart' },
    actions: [{ type: 'submitResults' }],
  },
};

/** True/false choices: SCORM requires the responses `true` and `false`. */
export const TRUE_FALSE_CHOICES = [
  { reportingId: 'true', text: { en: 'True', ar: 'صح' } },
  { reportingId: 'false', text: { en: 'False', ar: 'خطأ' } },
] as const;
