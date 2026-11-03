import { describe, expect, it } from 'vitest';
import { glyphFor, iconTitle, loadGlyphs, loadIconList, searchIcons } from './icons';

// The icon library is read from @phosphor-icons/core at build time (apps/editor/phosphor-icons.ts),
// as soon as the test server starts. On a cold disk its 3,000 files can still take a while.
const SLOW = 120_000;

describe('the icon library', () => {
  it(
    'has Phosphor’s icons in outline and filled, without brand logos',
    async () => {
      const list = await loadIconList();
      const names = list.map(([name]) => name);
      expect(names.length).toBeGreaterThan(1300);
      expect(names).toContain('lightbulb');
      expect(names).not.toContain('facebook-logo');
      const [regular, fill] = await Promise.all([loadGlyphs('regular'), loadGlyphs('fill')]);
      // One comparison, not one per icon: under a busy test run, 3,000 checks were slow.
      const missing = names.filter((name) => !regular[name]?.length || !fill[name]?.length);
      expect(missing).toEqual([]);
    },
    SLOW,
  );

  it(
    'finds icons by name and by tag, the name first',
    async () => {
      const list = await loadIconList();
      expect(searchIcons(list, 'lightbulb')[0]).toBe('lightbulb');
      expect(searchIcons(list, 'Light bulb')[0]).toBe('lightbulb');
      // "idea" is one of the light bulb's tags.
      expect(searchIcons(list, 'idea')).toContain('lightbulb');
      expect(searchIcons(list, 'lock open')).toContain('lock-open');
      expect(searchIcons(list, 'zzzz nothing')).toEqual([]);
      expect(searchIcons(list, '  ')).toHaveLength(list.length);
    },
    SLOW,
  );

  it(
    'gives a course its glyph as a drawing on Phosphor’s 256 grid',
    async () => {
      const glyph = glyphFor('lightbulb', 'fill', await loadGlyphs('fill'));
      expect(glyph?.weight).toBe('fill');
      expect(glyph?.drawing.viewBox).toEqual([0, 0, 256, 256]);
      expect(glyph?.drawing.nodes[0]?.tag).toBe('path');
      expect(glyphFor('no-such-icon', 'fill', {})).toBeNull();
      expect(iconTitle('arrow-circle-right')).toBe('Arrow circle right');
    },
    SLOW,
  );
});
