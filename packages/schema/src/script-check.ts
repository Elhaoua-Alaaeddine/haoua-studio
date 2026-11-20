import type * as Y from 'yjs';
import type { Issue } from './check';
import { CourseDoc } from './course-doc';

/**
 * Checks that need the project's script, which course.json doesn't carry (stage AC).
 *
 * A scenario outcome heard on the slide itself: its narration plays on the slide's timeline
 * when the slide starts, before the learner has chosen anything. The dry run found every
 * imported outcome like that.
 */
export function scriptIssues(doc: Y.Doc): Issue[] {
  const course = new CourseDoc(doc);
  const issues: Issue[] = [];
  for (const slideId of course.slideIds()) {
    const layers = course.layerIds(slideId);
    if (layers.length === 0) continue;
    for (const segment of course.segments(slideId)) {
      if (segment.kind === 'outcome' && segment.layerId === null) {
        issues.push({
          severity: 'warning',
          code: 'outcomeOnSlide',
          slideId,
          detail: segment.code,
        });
      }
    }
  }
  return issues;
}
