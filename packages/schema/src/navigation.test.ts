import { describe, expect, it } from 'vitest';
import { toCourseJson } from './export';
import { newTestCourse } from './test-utils';

// A slide's navigation settings (stage W, ADR 0027).

describe('slide navigation', () => {
  it('goes to course.json, and back to nothing stored at the defaults', () => {
    const { doc, course } = newTestCourse();
    const id = course.addSlide();
    const slide = () => toCourseJson(doc).slides.find((s) => s.id === id);
    course.setSlideNavigation(id, {
      revisit: 'resume',
      hideButtons: ['next', 'previous', 'next'],
      hideFromMenu: true,
    });
    expect(slide()).toMatchObject({
      revisit: 'resume',
      // In the bar's order, once each.
      hideButtons: ['previous', 'next'],
      hideFromMenu: true,
    });
    course.setSlideNavigation(id, { revisit: null, hideButtons: [], hideFromMenu: false });
    expect(slide()?.revisit).toBeUndefined();
    expect(slide()?.hideButtons).toBeUndefined();
    expect(slide()?.hideFromMenu).toBeUndefined();
    expect([...course.slide(id).keys()]).not.toContain('hideButtons');
  });

  it('changes only what it is given', () => {
    const { doc, course } = newTestCourse();
    const id = course.addSlide();
    course.setSlideNavigation(id, { revisit: 'reset' });
    course.setSlideNavigation(id, { hideFromMenu: true });
    expect(toCourseJson(doc).slides[0]).toMatchObject({ revisit: 'reset', hideFromMenu: true });
  });
});
