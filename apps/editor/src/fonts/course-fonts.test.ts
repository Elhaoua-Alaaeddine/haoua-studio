import { describe, expect, it } from 'vitest';
import { MemoryPlatform } from '../platform/memory-platform';
import { courseFamily, customFontOf, groupFonts, regularFace } from './course-fonts';

// Custom fonts (stage AQ, ADR 0060): how the font menu sorts fonts, and what picking one keeps.

const LATIN: Array<[number, number]> = [[0x20, 0x7e]];
const BOTH: Array<[number, number]> = [
  [0x20, 0x7e],
  [0x600, 0x6ff],
];

describe('the font menu', () => {
  it("lists the course's fonts, then this computer's, then those lacking the letters", () => {
    const groups = groupFonts(
      [
        { family: 'Raleway', coverage: LATIN },
        { family: 'Tajawal', coverage: BOTH },
        // A custom font not read yet is listed with the course's.
        { family: 'Brand Sans', coverage: null },
      ],
      [
        { family: 'Arial', faces: 4, missing: [] },
        { family: 'Georgia', faces: 1, missing: ['ar'] },
        // Already one of the course's: listed once.
        { family: 'tajawal', faces: 1, missing: [] },
      ],
      'ar',
      'بت',
    );
    expect(groups.course.map((font) => font.family)).toEqual(['Tajawal', 'Brand Sans']);
    expect(groups.computer).toEqual([{ family: 'Arial', installed: true }]);
    expect(groups.missing).toEqual([
      { family: 'Raleway', installed: false },
      { family: 'Georgia', installed: true },
    ]);
  });

  it('gives a font its own name, unless Haoua ships one called that', () => {
    expect(courseFamily('Brand Sans')).toBe('Brand Sans');
    expect(courseFamily('Lato')).toBe('Lato (own copy)');
    expect(courseFamily('noto nastaliq urdu')).toBe('noto nastaliq urdu (own copy)');
  });

  it('keeps each face with its weight, range and style', () => {
    const asset = (key: string) => ({
      key,
      sha256: key,
      ext: 'woff2',
      mime: 'font/woff2',
      bytes: 1,
      name: key,
    });
    const font = customFontOf({
      family: 'Flex',
      faces: [
        { asset: asset('i'), style: 'Italic', weight: 400, italic: true },
        {
          asset: asset('v'),
          style: 'Regular',
          weight: 400,
          weightRange: [100, 900],
          italic: false,
        },
      ],
    });
    expect(font).toEqual({
      family: 'Flex',
      faces: [
        { asset: 'i', weight: 400, italic: true },
        { asset: 'v', weight: 100, maxWeight: 900 },
      ],
    });
    // Plain text is drawn in the upright face whose weights hold 400.
    expect(regularFace(font).asset).toBe('v');
  });
});

describe("the test platform's fonts", () => {
  it('lists each font with the languages whose letters it lacks', async () => {
    const platform = new MemoryPlatform();
    const fonts = await platform.installedFonts({ en: 'Hello', ar: 'مرحبا' });
    expect(fonts.find((font) => font.family === 'Georgia')?.missing).toEqual(['ar']);
    expect(fonts.find((font) => font.family === 'Arial')).toEqual({
      family: 'Arial',
      faces: 4,
      missing: [],
    });
  });
});
