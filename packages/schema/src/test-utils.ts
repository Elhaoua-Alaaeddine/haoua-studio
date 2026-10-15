import * as Y from 'yjs';
import { CourseDoc } from './course-doc';
import { sequentialIds } from './ids';

/** A fresh, initialized course with predictable IDs. For tests only. */
export function newTestCourse(prefix = 'id'): { doc: Y.Doc; course: CourseDoc } {
  const doc = new Y.Doc();
  const course = new CourseDoc(doc, { newId: sequentialIds(prefix) });
  course.initialize({
    title: { en: 'Phishing basics', ar: 'أساسيات التصيّد' },
    courseId: 'course000001',
    createdAt: '2026-10-15T00:00:00.000Z',
  });
  return { doc, course };
}
