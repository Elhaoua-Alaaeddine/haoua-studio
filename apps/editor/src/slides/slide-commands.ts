import type { CourseDoc } from '@haoua/schema';

/** Adds a blank content slide after `afterId` (at the end when null). Returns its ID. */
export function addSlideAfter(course: CourseDoc, afterId: string | null): string {
  const ids = course.slideIds();
  const index = afterId === null ? ids.length : ids.indexOf(afterId) + 1;
  return course.addSlide({ index: index > 0 ? index : ids.length });
}

/** Deletes a slide. Returns the slide to show next: the one after it, else the one before. */
export function deleteSlide(course: CourseDoc, slideId: string): string | null {
  const ids = course.slideIds();
  const index = ids.indexOf(slideId);
  if (index === -1) return ids[0] ?? null;
  course.removeSlide(slideId);
  return ids[index + 1] ?? ids[index - 1] ?? null;
}

/** Moves a slide up (-1) or down (+1) one place. Returns false at either end. */
export function moveSlideBy(course: CourseDoc, slideId: string, delta: -1 | 1): boolean {
  const ids = course.slideIds();
  const index = ids.indexOf(slideId);
  const target = index + delta;
  if (index === -1 || target < 0 || target >= ids.length) return false;
  course.moveSlide(slideId, target);
  return true;
}

/** Moves a dragged slide to where it was dropped, given the slide it was dropped on. */
export function moveSlideOnto(course: CourseDoc, slideId: string, overId: string): void {
  const target = course.slideIds().indexOf(overId);
  if (target !== -1 && overId !== slideId) course.moveSlide(slideId, target);
}
