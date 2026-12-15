import { describe, expect, it } from 'vitest';
import { toCourseJson } from './export';
import { courseBeforeDialects } from './test-courses';

// Dialects (ADR 0053, 15 Dec 2026): a course made before them opens and exports exactly as
// before. The golden file was written by 0.8.7's code, before dialects; it must not change.

describe('a course made before dialects', () => {
  it('exports exactly as 0.8.7 did', async () => {
    const { doc } = courseBeforeDialects();
    await expect(`${JSON.stringify(toCourseJson(doc), null, 2)}\n`).toMatchFileSnapshot(
      './__golden__/before-dialects.json',
    );
  });
});
