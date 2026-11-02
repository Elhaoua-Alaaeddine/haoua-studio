import type { Course, Slide } from '@haoua/course-format';
import { BACKGROUND_ID, backgroundAsSlide } from '@haoua/schema';

const backgrounds = new WeakMap<Course, Slide>();

/**
 * The slide being edited: one of the course's slides, or the course background (stage Q),
 * which the editor edits as a slide with only a base layer. The same object for the same
 * course, so it can be a hook dependency.
 */
export function editedSlide(course: Course, slideId: string | null): Slide | undefined {
  if (slideId !== BACKGROUND_ID) return course.slides.find((slide) => slide.id === slideId);
  let background = backgrounds.get(course);
  if (!background) {
    background = backgroundAsSlide(course.background);
    backgrounds.set(course, background);
  }
  return background;
}

export function isBackground(slideId: string | null): boolean {
  return slideId === BACKGROUND_ID;
}
