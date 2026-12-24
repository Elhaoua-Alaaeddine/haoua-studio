import type { Course, CourseObject } from '@haoua/course-format';
import { afterEach, describe, expect, it } from 'vitest';
import { Player } from './player';
import { customFontRules } from './render/font-files';
import { testCourse, textObject } from './test-course';

// Custom fonts (stage AQ, ADR 0060): fonts the author picked, carried in the package.

const mounted: Player[] = [];
afterEach(() => {
  for (const player of mounted.splice(0)) player.destroy();
  document.body.replaceChildren();
});

function mount(value: Course) {
  const root = document.createElement('div');
  document.body.append(root);
  const player = new Player(root, value, { chrome: true });
  mounted.push(player);
  return { root, player };
}

const BRAND = {
  family: 'Brand Sans',
  faces: [
    { asset: 'r.woff2', weight: 400 },
    { asset: 'b.woff2', weight: 700 },
    { asset: 'i.woff2', weight: 400, italic: true as const },
  ],
};

describe('custom fonts', () => {
  it('give each face its weight and style, so bold and italic use the real ones', () => {
    const rules = customFontRules(
      [BRAND, { family: 'Flex', faces: [{ asset: 'f.woff2', weight: 100, maxWeight: 900 }] }],
      (key) => `assets/${key}`,
    ).split('\n');
    expect(rules).toEqual([
      '@font-face { font-family: "Brand Sans"; src: url("assets/r.woff2") format("woff2"); font-weight: 400; font-style: normal; font-display: block; }',
      '@font-face { font-family: "Brand Sans"; src: url("assets/b.woff2") format("woff2"); font-weight: 700; font-style: normal; font-display: block; }',
      '@font-face { font-family: "Brand Sans"; src: url("assets/i.woff2") format("woff2"); font-weight: 400; font-style: italic; font-display: block; }',
      // A variable font: its whole range in one face.
      '@font-face { font-family: "Flex"; src: url("assets/f.woff2") format("woff2"); font-weight: 100 900; font-style: normal; font-display: block; }',
    ]);
  });

  it('are loaded from the package by the player, and removed with it', () => {
    const value = testCourse([textObject('hello', 'Hello', 'مرحبا')]);
    value.settings.customFonts = [BRAND];
    const { player } = mount(value);
    const style = document.head.querySelector('style[data-haoua-fonts]');
    expect(style?.textContent).toContain('font-family: "Brand Sans"; src: url("assets/b.woff2")');
    player.destroy();
    expect(document.head.querySelector('style[data-haoua-fonts]')).toBeNull();
  });

  it("draw a text's own font, then the box's fonts for letters it lacks", () => {
    const object = textObject('hello', 'Hello', 'مرحبا') as Extract<CourseObject, { type: 'text' }>;
    object.content.en = [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Hello', marks: { font: 'Brand Sans' } }],
      },
    ];
    const value = testCourse([object]);
    value.settings.customFonts = [BRAND];
    const { root } = mount(value);
    const run = root.querySelector<HTMLElement>('[data-object-id="hello"] .haoua-p span');
    expect(run?.style.fontFamily).toBe(
      '"Brand Sans", Raleway, Tajawal, "Segoe UI", Tahoma, sans-serif',
    );
  });
});
