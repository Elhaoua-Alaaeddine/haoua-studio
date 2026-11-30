import type { ReportingLevel } from '@haoua/course-format';
import type { t } from '../i18n';

type Key = Parameters<typeof t>[0];

/**
 * What each reporting level sends about a learner (ADR 0039), as Publish lists it, after who the
 * learner is (IDENTITY). The learners are our clients' employees, so the list can go to a client
 * as it stands; the user guide repeats it.
 */
export const SENDS: Record<ReportingLevel, Key[]> = {
  standard: [
    'reporting.sendsSessions',
    'reporting.sendsResult',
    'reporting.sendsAnswers',
    'reporting.sendsLanguage',
  ],
  detailed: [
    'reporting.sendsSessions',
    'reporting.sendsResult',
    'reporting.sendsAnswers',
    'reporting.sendsLanguage',
    'reporting.sendsSlides',
    'reporting.sendsScenarios',
    'reporting.sendsVideos',
    'reporting.sendsTimeUp',
  ],
};

/**
 * What "Also send detailed tracking to an LRS" sends (stage 4E): the Detailed events, and copies
 * of the result, marked as copies (24 Nov). Not the visits: they stay with the LMS.
 */
export const LRS_SENDS: Key[] = [
  'reporting.sendsCopies',
  'reporting.sendsAnswers',
  'reporting.sendsLanguage',
  'reporting.sendsSlides',
  'reporting.sendsScenarios',
  'reporting.sendsVideos',
  'reporting.sendsTimeUp',
];

/**
 * Who the learner is, first in each list (24 Nov): exactly what the LMS gives, as Haoua adds no
 * name or email. In cmi5 the course must use the LMS's actor as it is; next to the LMS, the LRS
 * gets the LMS's learner ID, or a pseudonym made from it when the client profile says so.
 */
export const IDENTITY = {
  cmi5: 'reporting.identityCmi5',
  lrs: 'reporting.identityLrs',
  lrsPseudonym: 'reporting.identityLrsPseudonym',
} as const satisfies Record<string, Key>;

/** Never sent, at either level. */
export const NEVER_SENT: Key[] = [
  'reporting.neverNames',
  'reporting.neverTyped',
  'reporting.neverDevice',
];

export const LEVEL_NAMES: Record<ReportingLevel, Key> = {
  standard: 'reporting.standard',
  detailed: 'reporting.detailed',
};

export const LEVEL_HELP: Record<ReportingLevel, Key> = {
  standard: 'reporting.standardHelp',
  detailed: 'reporting.detailedHelp',
};
