import * as Y from 'yjs';
import { CourseDoc } from '../course-doc';
import { toCourseJson } from '../export';
import { completionProblem, reachableSlides } from '../reach';
import { applyOutline, type OutlineAssets } from './build';
import type { OutlineMessage, OutlinePlan } from './plan';

/**
 * What the course would be like once the outline is built (stage AC): slides no learner could
 * reach, and whether the LMS could still complete it. The outline is built on a copy, so the
 * author sees this before anything changes; an outline's "next" and "navigation" can strand a
 * slide just as a hand-made course can. Written so it can be pasted back to the assistant.
 */
export function courseAfterOutline(
  course: CourseDoc,
  plan: OutlinePlan,
  assets: OutlineAssets,
): OutlineMessage[] {
  if (plan.problems.length > 0) return [];
  const copy = new Y.Doc();
  Y.applyUpdate(copy, Y.encodeStateAsUpdate(course.doc));
  applyOutline(new CourseDoc(copy), plan, assets);
  const json = toCourseJson(copy);
  const reached = reachableSlides(json);
  const inFlow = reachableSlides(json, { menu: false });
  const messages: OutlineMessage[] = [];
  json.slides.forEach((slide, index) => {
    if (!reached.has(slide.id)) {
      messages.push({
        slide: index + 1,
        text: `Slide ${index + 1}: no learner could reach it. Nothing leads there: check that the slide before it doesn't hide "next" without a button of its own that goes on.`,
      });
    } else if (!inFlow.has(slide.id)) {
      messages.push({
        slide: index + 1,
        text: `Slide ${index + 1}: learners would reach it only from the menu, never by going through the course. Check that the slide before it doesn't hide "next".`,
      });
    }
  });
  const problem = completionProblem(json, reached);
  if (problem?.kind === 'noReportedResult') {
    messages.push({
      text: 'The course has no result slide, so the LMS could never record it as completed. The author adds one in Haoua.',
    });
  } else if (problem) {
    const index = json.slides.findIndex((slide) => slide.id === problem.slideId);
    messages.push({
      slide: index + 1,
      text: `Slide ${index + 1}, the result slide: no learner could reach it, so the LMS could never record the course as completed.`,
    });
  }
  return messages;
}
