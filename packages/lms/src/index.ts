/** LMS standards a course can be published for, primary first (decision 65). */
export const LMS_STANDARDS = ['scorm2004', 'scorm12', 'cmi5'] as const;

export type LmsStandard = (typeof LMS_STANDARDS)[number];

export * from './adapter';
export * from './cmi5/adapter';
export * from './cmi5/launch';
export * from './mock';
export * from './scorm12';
export * from './scorm2004';
export * from './time';
export * from './tracking';
export * from './xapi/client';
export * from './xapi/copy-names';
export * from './xapi/lrs-sink';
export * from './xapi/pseudonym';
export * from './xapi/queue';
export * from './xapi/statements';
