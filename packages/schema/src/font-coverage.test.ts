import { describe, expect, it } from 'vitest';
import {
  type Coverage,
  cmapTable,
  coverageOf,
  covers,
  intersect,
  merge,
  missingLetters,
  unicodeRange,
} from './font-coverage';
import coverageFile from './font-coverage.json';

const families = coverageFile as unknown as Record<string, Coverage>;

/** A cmap table with one Windows Unicode subtable of format 4: A–C, and é mapped to glyph 0. */
function format4(): Uint8Array {
  // Segments: 0x41–0x43 (delta to glyphs 1–3), 0xE9–0xE9 (to glyph 0: missing), 0xFFFF end.
  const segments = [
    { start: 0x41, end: 0x43, delta: 1 - 0x41 },
    { start: 0xe9, end: 0xe9, delta: -0xe9 },
    { start: 0xffff, end: 0xffff, delta: 1 },
  ];
  const n = segments.length;
  const sub = new DataView(new ArrayBuffer(16 + n * 8));
  sub.setUint16(0, 4);
  sub.setUint16(2, sub.byteLength);
  sub.setUint16(6, n * 2);
  segments.forEach((segment, i) => {
    sub.setUint16(14 + i * 2, segment.end);
    sub.setUint16(16 + n * 2 + i * 2, segment.start);
    sub.setInt16(16 + n * 4 + i * 2, segment.delta);
    sub.setUint16(16 + n * 6 + i * 2, 0);
  });
  return cmapWith(3, 1, new Uint8Array(sub.buffer));
}

/** A cmap table with a format 12 subtable: Urdu's ٹ and an emoji. */
function format12(): Uint8Array {
  const groups: Array<[number, number, number]> = [
    [0x0679, 0x0679, 5],
    [0x1f600, 0x1f601, 6],
  ];
  const sub = new DataView(new ArrayBuffer(16 + groups.length * 12));
  sub.setUint16(0, 12);
  sub.setUint32(4, sub.byteLength);
  sub.setUint32(12, groups.length);
  groups.forEach(([start, end, glyph], i) => {
    sub.setUint32(16 + i * 12, start);
    sub.setUint32(20 + i * 12, end);
    sub.setUint32(24 + i * 12, glyph);
  });
  return cmapWith(3, 10, new Uint8Array(sub.buffer));
}

function cmapWith(platform: number, encoding: number, subtable: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + subtable.length);
  const view = new DataView(out.buffer);
  view.setUint16(2, 1);
  view.setUint16(4, platform);
  view.setUint16(6, encoding);
  view.setUint32(8, 12);
  out.set(subtable, 12);
  return out;
}

/** A TrueType file holding only a cmap table. */
function trueType(cmap: Uint8Array): Uint8Array {
  const out = new Uint8Array(28 + cmap.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 1);
  out.set([0x63, 0x6d, 0x61, 0x70], 12);
  view.setUint32(20, 28);
  view.setUint32(24, cmap.length);
  out.set(cmap, 28);
  return out;
}

const noUnpack = {
  inflate: () => {
    throw new Error('not used');
  },
  brotli: () => {
    throw new Error('not used');
  },
};

describe('font coverage (ADR 0053)', () => {
  it('reads the letters a font maps from format 4 and format 12 subtables', async () => {
    const table = await cmapTable(trueType(format4()), noUnpack);
    expect(table).not.toBeNull();
    expect(coverageOf(table as Uint8Array)).toEqual([[0x41, 0x43]]);
    expect(coverageOf(format12())).toEqual([
      [0x0679, 0x0679],
      [0x1f600, 0x1f601],
    ]);
  });

  it('is not fooled by a file that is not a font', async () => {
    expect(
      await cmapTable(
        Uint8Array.from('not a font at all', (c) => c.charCodeAt(0)),
        noUnpack,
      ),
    ).toBeNull();
  });

  it('lists each missing letter once, ignoring spaces and joiners', () => {
    const latin: Coverage = [[0x20, 0x7e]];
    expect(missingLetters('Hello ٹیسٹ\u200c ٹ 😀!', latin)).toEqual(['ٹ', 'ی', 'س', '😀']);
    expect(missingLetters('Plain text, 100%.', latin)).toEqual([]);
  });

  it('reads CSS unicode ranges and intersects them', () => {
    const range = unicodeRange('U+0600-06FF, U+200C, U+4??');
    expect(range).toEqual([
      [0x400, 0x4ff],
      [0x600, 0x6ff],
      [0x200c, 0x200c],
    ]);
    expect(intersect([[0x5f0, 0x610]], range)).toEqual([[0x600, 0x610]]);
    expect(
      merge([
        [5, 6],
        [1, 3],
        [4, 4],
      ]),
    ).toEqual([[1, 6]]);
    expect(covers(range, 0x627)).toBe(true);
    expect(covers(range, 0x700)).toBe(false);
  });

  it('knows the course fonts: Tajawal shows Arabic but not every Urdu letter', () => {
    const tajawal = families.Tajawal as Coverage;
    expect(missingLetters('مرحبا بكم', tajawal)).toEqual([]);
    expect(missingLetters('ٹیسٹ اور ڈیٹا', tajawal)).toContain('ٹ');
    const openSans = families['Open Sans'] as Coverage;
    // The course fonts ship Latin only: French shows, Russian and Hindi need a font file.
    expect(missingLetters('Ça va? Très bien.', openSans)).toEqual([]);
    expect(missingLetters('Привет', openSans)).toHaveLength(6);
    expect(missingLetters('नमस्ते', openSans)).toHaveLength(6);
  });
});
