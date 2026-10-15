import { COURSE_FORMAT_VERSION } from '@haoua/course-format';

/** True when this player can play a course.json with the given format version. */
export function canPlay(formatVersion: number): boolean {
  return (
    Number.isInteger(formatVersion) && formatVersion >= 1 && formatVersion <= COURSE_FORMAT_VERSION
  );
}
