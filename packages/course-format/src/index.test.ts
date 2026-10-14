import { describe, expect, it } from 'vitest';
import { COURSE_FORMAT_VERSION } from './index';

describe('course-format', () => {
  it('starts at format version 1', () => {
    expect(COURSE_FORMAT_VERSION).toBe(1);
  });
});
