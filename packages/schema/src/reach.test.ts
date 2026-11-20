import { describe, expect, it } from 'vitest';
import { checkCourse } from './check';
import { toCourseJson } from './export';
import { completionProblem, reachableSlides } from './reach';
import { addQuestionSlide, addResultSlide, addStarterSlides } from './templates';
import { newTestCourse } from './test-utils';

// Stage AC: slides no learner can reach, and courses the LMS can never complete. The dry run
// found a thank-you slide after the results that Next never led to.

function restricted(course: ReturnType<typeof newTestCourse>['course']) {
  course.updateSettings({ player: { restrictedNavigation: true } });
}

describe('reachable slides', () => {
  it('the starter course: every slide reachable, and it can be completed', () => {
    const { doc, course } = newTestCourse();
    addStarterSlides(course);
    const json = toCourseJson(doc);
    expect(reachableSlides(json, { menu: false }).size).toBe(json.slides.length);
    expect(completionProblem(json)).toBeNull();
    const codes = checkCourse(json).map((issue) => issue.code);
    expect(codes).not.toContain('unreachableSlide');
    expect(codes).not.toContain('onlyThroughMenu');
    expect(codes).not.toContain('cannotComplete');
  });

  it('Next on a result slide goes on to what follows', () => {
    const { doc, course } = newTestCourse();
    const question = addQuestionSlide(course, null, 'multipleChoice');
    const result = addResultSlide(course, question);
    const thanks = course.addSlide({ title: { en: 'Thank you', ar: 'شكرا' } });
    restricted(course);
    expect(reachableSlides(toCourseJson(doc)).has(thanks)).toBe(true);
    // Without that trigger (a course made before stage AC), nothing leads there.
    const base = course.baseLayerId(result);
    const slide = toCourseJson(doc).slides.find((s) => s.id === result);
    for (const trigger of slide?.base.triggers ?? []) {
      if (trigger.event.type === 'click' && trigger.event.target.kind === 'player') {
        course.removeTrigger(result, base, trigger.id);
      }
    }
    const issues = checkCourse(toCourseJson(doc));
    expect(issues).toContainEqual(
      expect.objectContaining({ severity: 'error', code: 'unreachableSlide', slideId: thanks }),
    );
  });

  it('an open menu reaches a slide Next doesn’t, with a warning; a slide out of the menu isn’t reached', () => {
    const { doc, course } = newTestCourse();
    const first = course.addSlide({ title: { en: 'One', ar: 'واحد' } });
    course.setSlideNavigation(first, { hideButtons: ['next'] });
    const second = course.addSlide({ title: { en: 'Two', ar: 'اثنان' } });
    const third = course.addSlide({ title: { en: 'Three', ar: 'ثلاثة' } });
    course.setSlideNavigation(third, { hideFromMenu: true });
    const json = toCourseJson(doc);
    const reached = reachableSlides(json);
    expect(reached.has(second)).toBe(true);
    expect(reached.has(third)).toBe(true); // Next from slide 2
    const issues = checkCourse(json);
    expect(issues).toContainEqual(
      expect.objectContaining({ severity: 'warning', code: 'onlyThroughMenu', slideId: second }),
    );
    // With navigation restricted, the menu only goes back.
    restricted(course);
    expect(reachableSlides(toCourseJson(doc)).has(second)).toBe(false);
  });

  it('a button that jumps to a slide reaches it, even past slides it skips', () => {
    const { doc, course } = newTestCourse();
    restricted(course);
    const first = course.addSlide({ title: { en: 'One', ar: 'واحد' } });
    course.setSlideNavigation(first, { hideButtons: ['next'] });
    const skipped = course.addSlide({ title: { en: 'Skipped', ar: 'متخطاة' } });
    const target = course.addSlide({ title: { en: 'Target', ar: 'الهدف' } });
    const go = course.addObject(first, course.baseLayerId(first), {
      type: 'button',
      name: 'Go',
      rect: { x: 0, y: 0, width: 100, height: 40 },
    });
    course.addTrigger(first, course.baseLayerId(first), {
      event: { type: 'click', target: { kind: 'object', objectId: go } },
      actions: [{ type: 'jumpToSlide', target: { kind: 'slide', slideId: target } }],
    });
    const reached = reachableSlides(toCourseJson(doc));
    expect(reached.has(target)).toBe(true);
    // Previous goes back by default.
    expect(reached.has(skipped)).toBe(true);
  });

  it('a course whose result slide can’t be reached can’t be completed', () => {
    const { doc, course } = newTestCourse();
    restricted(course);
    const first = course.addSlide({ title: { en: 'One', ar: 'واحد' } });
    course.setSlideNavigation(first, { hideButtons: ['next'] });
    const question = addQuestionSlide(course, first, 'trueFalse');
    const result = addResultSlide(course, question);
    expect(completionProblem(toCourseJson(doc))).toEqual({
      kind: 'resultUnreachable',
      slideId: result,
    });
  });
});
