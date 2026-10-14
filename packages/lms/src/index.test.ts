import { describe, expect, it } from 'vitest';
import { LMS_STANDARDS } from './index';

describe('lms', () => {
  it('lists SCORM 2004 first, as the default standard', () => {
    expect(LMS_STANDARDS[0]).toBe('scorm2004');
  });
});
