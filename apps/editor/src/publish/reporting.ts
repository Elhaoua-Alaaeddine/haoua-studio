import type { ReportingLevel } from '@haoua/course-format';
import type { t } from '../i18n';

type Key = Parameters<typeof t>[0];

/**
 * What each reporting level sends about a learner (ADR 0039), as Publish lists it. The learners
 * are our clients' employees, so the list can go to a client as it stands; the user guide
 * repeats it.
 */
export const SENDS: Record<ReportingLevel, Key[]> = {
  standard: [
    'reporting.sendsIdentity',
    'reporting.sendsSessions',
    'reporting.sendsResult',
    'reporting.sendsAnswers',
    'reporting.sendsLanguage',
  ],
  detailed: [
    'reporting.sendsIdentity',
    'reporting.sendsSessions',
    'reporting.sendsResult',
    'reporting.sendsAnswers',
    'reporting.sendsLanguage',
    'reporting.sendsSlides',
    'reporting.sendsScenarios',
    'reporting.sendsVideos',
  ],
};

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
