import type { Language } from '@haoua/course-format';
import * as Y from 'yjs';
import { CourseDoc } from '../course-doc';
import { toCourseJson } from '../export';
import { completionProblem, reachableSlides } from '../reach';
import { applyOutline, type OutlineAssets } from './build';

const LANGUAGE_NAME: Record<Language, string> = { en: 'English', ar: 'Arabic' };

/** What doesn't fit, and what the assistant can do about it (Session 3, ADR 0049). */
function misfitText(place: number, part: string, language: Language): string {
  const where = `Slide ${place}: the ${part}`;
  const words = LANGUAGE_NAME[language];
  if (part === 'title' || part === 'subtitle') {
    return `${where} doesn't fit in ${words}, even at the smallest size. Use a shorter ${part}.`;
  }
  const verb = part === 'second column' ? "doesn't" : "don't";
  return `${where} ${verb} fit in ${words}, even at the smallest size. Use fewer or shorter points, or move details to reveal layers.`;
}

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
  // Session 3 (ADR 0049): text that still doesn't fit at the smallest size, said before Build.
  const misfits: Array<{ slideId: string; part: string; language: Language }> = [];
  applyOutline(new CourseDoc(copy), plan, {
    ...assets,
    misfit: (slideId, part, language) => {
      if (!misfits.some((m) => m.slideId === slideId && m.part === part && m.language === language))
        misfits.push({ slideId, part, language });
    },
  });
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
  for (const { slideId, part, language } of misfits) {
    const place =
      plan.slides.find((slide) => slide.slideId === slideId)?.place ??
      json.slides.findIndex((slide) => slide.id === slideId) + 1;
    messages.push({ slide: place, text: misfitText(place, part, language) });
  }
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
