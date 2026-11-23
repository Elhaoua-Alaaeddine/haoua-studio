import {
  type Action,
  type Course,
  reportedResultId,
  type Slide,
  type Trigger,
} from '@haoua/course-format';

/**
 * Which slides a learner can reach, and whether the course can be completed (stage AC, after
 * the dry run found a slide after the results that no learner could reach).
 *
 * It follows the player's own rules:
 * - the course starts at the first slide;
 * - Next works only where a trigger handles it, and not on a slide that hides it;
 * - Previous goes back by default, unless the slide hides it;
 * - any trigger on any of a slide's layers that goes to a slide takes the learner there
 *   (conditions are taken as able to hold);
 * - the menu reaches every listed slide unless navigation is restricted, where it reaches
 *   only slides already visited, so it adds nothing new.
 *
 * A course is completed only when a result slide whose result is reported to the LMS submits
 * its results (the player's tracker), so a course whose reported result slide can't be reached, or
 * that has none, can never be completed.
 */

function allTriggers(slide: Slide): Trigger[] {
  return [slide.base, ...slide.layers].flatMap((layer) => layer.triggers);
}

function hides(slide: Slide, button: 'next' | 'previous'): boolean {
  return slide.hideButtons?.includes(button) ?? false;
}

/** Where a trigger's actions can take the learner, by slide index. */
function destinations(course: Course, index: number, actions: Action[]): number[] {
  const out: number[] = [];
  for (const action of actions) {
    if (action.type !== 'jumpToSlide') continue;
    const { target } = action;
    if (target.kind === 'next') out.push(index + 1);
    else if (target.kind === 'previous') out.push(index - 1);
    else out.push(course.slides.findIndex((slide) => slide.id === target.slideId));
  }
  return out.filter((to) => to >= 0 && to < course.slides.length);
}

/**
 * The IDs of the slides a learner can reach from the first. With `menu: false`, only by going
 * through the course (Next, Previous, buttons and triggers), as if there were no menu.
 */
export function reachableSlides(course: Course, options: { menu?: boolean } = {}): Set<string> {
  const reached = new Set<number>();
  if (course.slides.length === 0) return new Set();
  const queue = [0];
  const visit = (to: number) => {
    if (!reached.has(to)) {
      reached.add(to);
      queue.push(to);
    }
  };
  reached.add(0);
  // An open menu reaches every listed slide, and the learner goes on from there.
  if ((options.menu ?? true) && !course.settings.player.restrictedNavigation) {
    course.slides.forEach((slide, index) => {
      if (!slide.hideFromMenu) visit(index);
    });
  }
  while (queue.length) {
    const index = queue.shift() as number;
    const slide = course.slides[index] as Slide;
    if (index > 0 && !hides(slide, 'previous')) visit(index - 1);
    for (const trigger of allTriggers(slide)) {
      if (!trigger.enabled) continue;
      const { event } = trigger;
      // A trigger on a bar button the slide hides never runs.
      if (
        event.type === 'click' &&
        event.target.kind === 'player' &&
        event.target.button !== 'submit' &&
        hides(slide, event.target.button)
      )
        continue;
      for (const to of destinations(course, index, trigger.actions)) visit(to);
    }
  }
  return new Set([...reached].map((index) => course.slides[index]?.id as string));
}

export type CompletionProblem =
  /** No result slide reports to the LMS. */
  | { kind: 'noReportedResult' }
  /** The reported result slide can't be reached. */
  | { kind: 'resultUnreachable'; slideId: string };

/** Why the course can never be completed in the LMS, or null when it can. */
export function completionProblem(
  course: Course,
  reached = reachableSlides(course),
): CompletionProblem | null {
  const result = reportedResultId(course);
  if (!result) return { kind: 'noReportedResult' };
  return reached.has(result) ? null : { kind: 'resultUnreachable', slideId: result };
}
