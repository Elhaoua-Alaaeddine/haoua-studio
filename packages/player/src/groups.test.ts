import type { CourseObject } from '@haoua/course-format';
import { afterEach, describe, expect, it } from 'vitest';
import { Player } from './player';
import { testCourse, textObject } from './test-course';

// Groups (Phase 5, stage 5A3, ADR 0041): members are drawn inside their group, so showing,
// hiding and animating the group does it to them all.

const mounted: Player[] = [];
afterEach(() => {
  for (const player of mounted.splice(0)) player.destroy();
});

function grouped(hidden = false) {
  const group = {
    id: 'group1',
    name: 'Group 1',
    type: 'group',
    geometry: { base: { x: 100, y: 50, width: 500, height: 300, rotation: 0 } },
    altText: { en: '', ar: '' },
    decorative: true,
    tabOrder: null,
    timeline: { startMs: 0, endMs: null },
    animations: [],
    hiddenAtStart: hidden,
  } as CourseObject;
  const member = (id: string, x: number, y: number): CourseObject => ({
    ...textObject(id, id, id),
    geometry: { base: { x, y, width: 200, height: 100, rotation: 0 } },
    groupId: 'group1',
  });
  const course = testCourse([
    member('first', 100, 50),
    member('second', 400, 250),
    group,
    textObject('show', 'Show', 'إظهار'),
  ]);
  const base = course.slides[0]?.base;
  if (!base) throw new Error('fixture');
  base.triggers = [
    {
      id: 't1',
      enabled: true,
      event: { type: 'click', target: { kind: 'object', objectId: 'show' } },
      conditions: [],
      actions: [{ type: 'showObject', objectId: 'group1' }],
    },
  ];
  const root = document.createElement('div');
  document.body.append(root);
  const player = new Player(root, course, {});
  mounted.push(player);
  return root;
}

describe('groups in the player', () => {
  it('draws the members inside the group, placed from its top-left', () => {
    const root = grouped();
    const group = root.querySelector<HTMLElement>('[data-object-id="group1"]');
    expect(group?.classList.contains('haoua-group')).toBe(true);
    const first = group?.querySelector<HTMLElement>('[data-object-id="first"]');
    const second = group?.querySelector<HTMLElement>('[data-object-id="second"]');
    expect([first?.style.left, first?.style.top]).toEqual(['0px', '0px']);
    expect([second?.style.left, second?.style.top]).toEqual(['300px', '200px']);
  });

  it('shows its members when a trigger shows the group', () => {
    const root = grouped(true);
    const group = root.querySelector<HTMLElement>('[data-object-id="group1"]');
    expect(group?.hidden || group?.style.visibility === 'hidden').toBe(true);
    root.querySelector<HTMLElement>('[data-object-id="show"]')?.click();
    expect(group?.hidden).toBe(false);
    expect(group?.style.visibility).not.toBe('hidden');
  });
});
