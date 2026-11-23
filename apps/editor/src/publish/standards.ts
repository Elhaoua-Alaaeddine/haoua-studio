import type { PublishStandard } from '@haoua/schema';
import type { t } from '../i18n';

type Key = Parameters<typeof t>[0];

/** Each standard's name, as Publish and client profiles show it (decision 65). */
export const STANDARD_NAMES: Record<PublishStandard, Key> = {
  scorm2004: 'publish.scorm2004',
  scorm12: 'publish.scorm12',
  cmi5: 'publish.cmi5',
};

/** What each standard is for, under its name in Publish. */
export const STANDARD_HELP: Record<PublishStandard, Key> = {
  scorm2004: 'publish.scorm2004Help',
  scorm12: 'publish.scorm12Help',
  cmi5: 'publish.cmi5Help',
};

/** How a standard is named in the package's file name. */
export const STANDARD_SUFFIX: Record<PublishStandard, string> = {
  scorm2004: 'SCORM 2004',
  scorm12: 'SCORM 1.2',
  cmi5: 'cmi5',
};

/** A standard from a select's value, or SCORM 2004. */
export function standardFrom(value: string): PublishStandard {
  return value === 'scorm12' || value === 'cmi5' ? value : 'scorm2004';
}
