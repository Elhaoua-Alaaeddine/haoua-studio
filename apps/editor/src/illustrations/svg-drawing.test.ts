// @vitest-environment happy-dom
import { drawingColours } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import spec from '../../../../docs/guides/illustration-spec.md?raw';
import licences from '../../../../docs/licences.md?raw';
import { ILLUSTRATIONS, illustrationContent } from './library';
import { FIXED_COLOURS, parseIllustration } from './svg-drawing';

/** The worked example in the designer's spec, so the spec and the importer can't drift apart. */
function workedExample(): string {
  const svg = /```svg\n([\s\S]*?)```/.exec(spec)?.[1];
  if (!svg) throw new Error('The spec has no worked example.');
  return svg;
}

describe('the designer’s spec', () => {
  it('lists the fixed colours the importer allows, and reports any other (Session 3)', () => {
    for (const colour of [FIXED_COLOURS.outline, ...FIXED_COLOURS.skin, ...FIXED_COLOURS.hair]) {
      expect(spec).toContain(`\`${colour}\``);
    }
    const { problems } = parseIllustration(
      `<svg viewBox="0 0 800 600"><rect fill="${FIXED_COLOURS.skin[2]}" stroke="${FIXED_COLOURS.outline}" width="9" height="9"/><circle fill="#FF0000" r="5"/></svg>`,
    );
    expect(problems).toEqual([
      "The fixed colour fill=\"#FF0000\" on <circle> won't take a client's colours. Use a colour class, or one of the spec's skin, hair or outline colours.",
    ]);
  });

  it('has a worked example that imports cleanly, with its parts, pivots and motions', () => {
    const { drawing, parts, problems } = parseIllustration(workedExample());
    expect(problems).toEqual([]);
    expect(drawing.viewBox).toEqual([0, 0, 800, 600]);
    expect(parts).toEqual([
      {
        name: 'stem',
        pivot: null,
        motion: { preset: 'drawOn', durationMs: 1500, delayMs: 0, loop: false },
      },
      {
        name: 'leaf-left',
        pivot: [400, 300],
        motion: { preset: 'sway', durationMs: 2400, delayMs: 1500, loop: true },
      },
      {
        name: 'leaf-right',
        pivot: [402, 240],
        motion: { preset: 'sway', durationMs: 2400, delayMs: 1800, loop: true },
      },
    ]);
    // The colour classes became roles; the pivot markers are not drawn.
    expect(drawingColours(drawing)).toEqual(
      expect.arrayContaining(['role:primary', 'role:secondary', 'role:accent', 'none']),
    );
    expect(JSON.stringify(drawing)).not.toContain('"r":"4"');
  });

  it('lists the twelve illustrations', () => {
    const rows = spec.split('## 9.')[1]?.match(/^\| `[a-z-]+` \|/gm) ?? [];
    expect(rows).toHaveLength(12);
  });
});

describe('parseIllustration', () => {
  it('leaves out anything a drawing may not have, and says what', () => {
    const { drawing, problems } = parseIllustration(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
        <script>alert(1)</script>
        <style>path { fill: red }</style>
        <text x="0" y="10">Hello</text>
        <image href="http://example.com/a.png"/>
        <path d="M0 0 L10 10" onclick="alert(1)" style="fill:red" fill="url(#g)" class="role-pink"/>
      </svg>`);
    expect(drawing.nodes).toEqual([{ tag: 'path', attrs: { d: 'M0 0 L10 10' } }]);
    expect(problems).toEqual([
      'Left out <script>.',
      'Left out <style>.',
      'Left out <text>.',
      'Left out <image>.',
      'Left out onclick="alert(1)" on <path>.',
      'Left out style="fill:red" on <path>.',
      'Left out fill="url(#g)" on <path>.',
      'Unknown class “role-pink”: colours are role classes such as role-primary.',
    ]);
  });

  it('reports badly named parts and pivots without parts', () => {
    const { parts, problems } = parseIllustration(`
      <svg viewBox="0 0 100 100">
        <g id="part-Big Gear"><circle cx="1" cy="1" r="1"/></g>
        <path id="part-arm" d="M0 0"/>
        <g id="part-leg" data-motion="wobble"><circle cx="1" cy="1" r="1"/></g>
        <circle id="pivot-tail" cx="5" cy="5" r="1"/>
      </svg>`);
    expect(parts).toEqual([{ name: 'leg', pivot: null, motion: null }]);
    expect(problems).toHaveLength(4);
  });

  it('refuses a file that is not an SVG, or has no viewBox', () => {
    expect(() => parseIllustration('<html></html>')).toThrow(/not an SVG/);
    expect(() => parseIllustration('<svg width="10" height="10"></svg>')).toThrow(/viewBox/);
  });
});

describe('the library', () => {
  it('imports every illustration cleanly, coloured by the roles but for skin, hair and outlines', () => {
    expect(new Set(ILLUSTRATIONS.map((entry) => entry.id)).size).toBe(ILLUSTRATIONS.length);
    const fixed = new Set<string>([
      FIXED_COLOURS.white,
      FIXED_COLOURS.outline,
      ...FIXED_COLOURS.skin,
      ...FIXED_COLOURS.hair,
    ]);
    for (const entry of ILLUSTRATIONS) {
      expect(parseIllustration(entry.svg).problems, entry.id).toEqual([]);
      const { illustration, parts } = illustrationContent(entry);
      expect(illustration.placeholder).toBe(entry.placeholder);
      expect(illustration.drawing.viewBox, entry.id).toEqual([0, 0, 800, 600]);
      // Colours come from roles, so a client's colours reach them (ADR 0050).
      for (const colour of drawingColours(illustration.drawing)) {
        if (!colour.startsWith('role:') && colour !== 'none') {
          expect(fixed.has(colour), `${entry.id}: ${colour}`).toBe(true);
        }
      }
      // The spec: two to four moving parts, small files, simple shapes.
      expect(parts.length, entry.id).toBeGreaterThan(0);
      expect(parts.length, entry.id).toBeLessThanOrEqual(4);
      expect(entry.svg.length, entry.id).toBeLessThan(60_000);
    }
  });

  it('gives each starter illustration a moving part, a use and alt text in both languages', () => {
    const starter = ILLUSTRATIONS.filter((entry) => !entry.placeholder);
    expect(starter.length).toBeGreaterThanOrEqual(6);
    for (const entry of starter) {
      const { parts, altText } = illustrationContent(entry);
      expect(parts.length, entry.id).toBeGreaterThanOrEqual(2);
      expect(
        parts.every((part) => part.motion),
        entry.id,
      ).toBe(true);
      expect(entry.use, entry.id).toBeTruthy();
      expect(altText?.en, entry.id).toMatch(/\.$/);
      expect(altText?.ar, entry.id).toMatch(/\p{Script=Arabic}/u);
      expect(entry.svg, entry.id).not.toContain('PLACEHOLDER');
    }
  });

  it('says in each placeholder file that it is one', () => {
    for (const entry of ILLUSTRATIONS.filter((each) => each.placeholder)) {
      expect(entry.svg).toContain('PLACEHOLDER');
    }
  });

  it('has every illustration’s licence recorded before it is added', () => {
    for (const entry of ILLUSTRATIONS) expect(licences, entry.id).toContain(`| \`${entry.id}\` |`);
  });
});
