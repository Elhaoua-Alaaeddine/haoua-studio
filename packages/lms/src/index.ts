/** LMS standards a course can be published for, primary first (decision 1). */
export const LMS_STANDARDS = ['scorm2004', 'scorm12'] as const;

export type LmsStandard = (typeof LMS_STANDARDS)[number];

export * from './adapter';
export * from './mock';
export * from './scorm12';
export * from './scorm2004';
export * from './time';
export * from './tracking';
