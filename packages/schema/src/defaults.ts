import type {
  Action,
  BoxStyle,
  CourseSettings,
  ObjectType,
  SlideKind,
  TextStyle,
  TriggerEvent,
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
  player: { restrictedNavigation: false, resumePrompt: true, showMenu: true, showProgress: true },
};

/** The SCORM versions Haoua publishes; chosen at Publish, 2004 by default (decision 1). */
export type PublishStandard = 'scorm2004' | 'scorm12';

export interface PublishSettings {
  standard: PublishStandard;
  reporting: 'passedFailed';
}

/** Publish defaults (decision 1). Stored with the project, not exported in course.json. */
export const DEFAULT_PUBLISH: PublishSettings = {
  standard: 'scorm2004',
  reporting: 'passedFailed',
};

const BODY_TEXT: TextStyle = { size: 24, color: '#1F2937' };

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

export const DEFAULT_STYLES: Record<Exclude<ObjectType, 'image' | 'hotspot'>, BoxStyle> = {
  text: PLAIN_BOX,
  shape: { ...PLAIN_BOX, fill: '#E5E7EB', padding: 16, verticalAlign: 'middle' },
  button: {
    ...PLAIN_BOX,
    fill: '#1E40AF',
    cornerRadius: 8,
    padding: 12,
    verticalAlign: 'middle',
    text: { size: 20, color: '#FFFFFF' },
  },
  choiceList: { ...PLAIN_BOX, text: { size: 22, color: BODY_TEXT.color } },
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
