import { DEFAULT_PALETTE } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { toCourseJson } from './export';
import { addStarterSlides } from './templates';
import { newTestCourse } from './test-utils';

describe('the course palette', () => {
  it('starts with the default colours, and a role changed restyles everything that uses it', () => {
    const { doc, course } = newTestCourse();
    addStarterSlides(course);
    expect(course.palette()).toEqual(DEFAULT_PALETTE);
    const panels = () =>
      toCourseJson(doc)
        .slides.flatMap((slide) => slide.layers.flatMap((layer) => layer.objects))
        .filter((object) => object.name === 'Panel');
    expect(panels().length).toBeGreaterThan(0);
    expect(panels().every((p) => 'style' in p && p.style.stroke === '#1E40AF')).toBe(true);

    course.setRoleColour('primary', '#0f766e');
    course.setRoleColour('background', '#ECFDF5');
    expect(course.palette()).toMatchObject({ primary: '#0F766E', background: '#ECFDF5' });
    expect(
      panels().every(
        (p) => 'style' in p && p.style.stroke === '#0F766E' && p.style.fill === '#ECFDF5',
      ),
    ).toBe(true);
    // course.json only ever has fixed colours.
    expect(JSON.stringify(toCourseJson(doc))).not.toContain('role:');
  });

  it('refuses a colour that isn’t #RRGGBB', () => {
    const { course } = newTestCourse();
    expect(() => course.setRoleColour('accent', 'red')).toThrow('#RRGGBB');
  });
});
