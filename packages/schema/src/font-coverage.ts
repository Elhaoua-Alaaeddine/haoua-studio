/**
 * Added languages (ADR 0053, 22 Dec 2026): the letters a font can show, read from its character
 * map, so the check before publishing can list letters a language's text uses that its font
 * would show as empty boxes in the LMS. TrueType and OpenType files are read as they are; WOFF
 * and WOFF2 need their tables unpacked, which the caller does (zlib and Brotli), since this
 * module uses nothing but the language itself: `scripts/font-coverage.mjs` runs it in Node.
 *
 * Coverage is a sorted list of inclusive code point ranges.
 */
export type Coverage = Array<[number, number]>;

/** Unpacks WOFF tables (zlib) and the WOFF2 table stream (Brotli). */
export interface Unpack {
  inflate(bytes: Uint8Array): Uint8Array | Promise<Uint8Array>;
  brotli(bytes: Uint8Array): Uint8Array | Promise<Uint8Array>;
}

const tag = (view: DataView, at: number) =>
  String.fromCharCode(
    view.getUint8(at),
    view.getUint8(at + 1),
    view.getUint8(at + 2),
    view.getUint8(at + 3),
  );

/** The bytes of a font file's `cmap` table, or null when it has none or isn't a font. */
export async function cmapTable(bytes: Uint8Array, unpack: Unpack): Promise<Uint8Array | null> {
  if (bytes.length < 12) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const signature = tag(view, 0);
  if (signature === 'wOFF') return wofftable(bytes, view, unpack);
  if (signature === 'wOF2') return woff2Table(bytes, view, unpack);
  if (signature === 'true' || signature === 'OTTO' || view.getUint32(0) === 0x00010000) {
    const count = view.getUint16(4);
    for (let i = 0; i < count; i++) {
      const at = 12 + i * 16;
      if (at + 16 > bytes.length) return null;
      if (tag(view, at) === 'cmap') {
        const offset = view.getUint32(at + 8);
        const length = view.getUint32(at + 12);
        return offset + length <= bytes.length ? bytes.subarray(offset, offset + length) : null;
      }
    }
  }
  return null;
}

async function wofftable(
  bytes: Uint8Array,
  view: DataView,
  unpack: Unpack,
): Promise<Uint8Array | null> {
  const count = view.getUint16(12);
  for (let i = 0; i < count; i++) {
    const at = 44 + i * 20;
    if (at + 20 > bytes.length) return null;
    if (tag(view, at) !== 'cmap') continue;
    const offset = view.getUint32(at + 4);
    const compressed = view.getUint32(at + 8);
    const length = view.getUint32(at + 12);
    const data = bytes.subarray(offset, offset + compressed);
    return compressed === length ? data : await unpack.inflate(data);
  }
  return null;
}

/** WOFF2's known table tags, by their index in the table directory (WOFF2 spec, 5.1). */
const WOFF2_TAGS = [
  'cmap',
  'head',
  'hhea',
  'hmtx',
  'maxp',
  'name',
  'OS/2',
  'post',
  'cvt ',
  'fpgm',
  'glyf',
  'loca',
  'prep',
  'CFF ',
  'VORG',
  'EBDT',
  'EBLC',
  'gasp',
  'hdmx',
  'kern',
  'LTSH',
  'PCLT',
  'VDMX',
  'vhea',
  'vmtx',
  'BASE',
  'GDEF',
  'GPOS',
  'GSUB',
  'EBSC',
  'JSTF',
  'MATH',
  'CBDT',
  'CBLC',
  'COLR',
  'CPAL',
  'SVG ',
  'sbix',
  'acnt',
  'avar',
  'bdat',
  'bloc',
  'bsln',
  'cvar',
  'fdsc',
  'feat',
  'fmtx',
  'fvar',
  'gvar',
  'hsty',
  'just',
  'lcar',
  'mort',
  'morx',
  'opbd',
  'prop',
  'trak',
  'Zapf',
  'Silf',
  'Glat',
  'Gloc',
  'Feat',
  'Sill',
];

async function woff2Table(
  bytes: Uint8Array,
  view: DataView,
  unpack: Unpack,
): Promise<Uint8Array | null> {
  if (tag(view, 4) === 'ttcf') return null;
  const count = view.getUint16(12);
  const compressedSize = view.getUint32(20);
  let at = 48;
  const base128 = () => {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      const byte = view.getUint8(at++);
      value = value * 128 + (byte & 0x7f);
      if ((byte & 0x80) === 0) return value;
    }
    throw new Error('A WOFF2 length is too long.');
  };
  let offset = 0;
  let cmap: { offset: number; length: number } | null = null;
  for (let i = 0; i < count; i++) {
    const flags = view.getUint8(at++);
    const index = flags & 0x3f;
    let name = WOFF2_TAGS[index] ?? '';
    if (index === 63) {
      name = tag(view, at);
      at += 4;
    }
    const version = flags >> 6;
    const original = base128();
    const transformed = name === 'glyf' || name === 'loca' ? version === 0 : version !== 0;
    const length = transformed ? base128() : original;
    if (name === 'cmap' && !transformed) cmap = { offset, length };
    offset += length;
  }
  if (!cmap) return null;
  const stream = await unpack.brotli(bytes.subarray(at, at + compressedSize));
  return stream.subarray(cmap.offset, cmap.offset + cmap.length);
}

/** The code points a `cmap` table maps to a real glyph, from its best Unicode subtable. */
export function coverageOf(cmap: Uint8Array): Coverage {
  const view = new DataView(cmap.buffer, cmap.byteOffset, cmap.byteLength);
  const count = view.getUint16(2);
  const tables: Array<{ platform: number; encoding: number; offset: number; format: number }> = [];
  for (let i = 0; i < count; i++) {
    const at = 4 + i * 8;
    if (at + 8 > cmap.length) break;
    const offset = view.getUint32(at + 4);
    if (offset + 2 > cmap.length) continue;
    tables.push({
      platform: view.getUint16(at),
      encoding: view.getUint16(at + 2),
      offset,
      format: view.getUint16(offset),
    });
  }
  const unicode = (table: (typeof tables)[number]) =>
    table.platform === 0 ||
    (table.platform === 3 && (table.encoding === 1 || table.encoding === 10));
  const best =
    tables.find((table) => unicode(table) && table.format === 12) ??
    tables.find((table) => unicode(table) && table.format === 4);
  if (!best) return [];
  return best.format === 12 ? format12(view, best.offset) : format4(view, best.offset);
}

function format12(view: DataView, offset: number): Coverage {
  const groups = view.getUint32(offset + 12);
  const out: Coverage = [];
  for (let i = 0; i < groups; i++) {
    const at = offset + 16 + i * 12;
    if (at + 12 > view.byteLength) break;
    const start = view.getUint32(at);
    const end = view.getUint32(at + 4);
    const glyph = view.getUint32(at + 8);
    // A group starting at glyph 0 maps its first code point to "missing".
    const from = glyph === 0 ? start + 1 : start;
    if (from <= end) out.push([from, end]);
  }
  return merge(out);
}

function format4(view: DataView, offset: number): Coverage {
  const segments = view.getUint16(offset + 6) / 2;
  const ends = offset + 14;
  const starts = ends + segments * 2 + 2;
  const deltas = starts + segments * 2;
  const ranges = deltas + segments * 2;
  const points: Coverage = [];
  for (let i = 0; i < segments; i++) {
    const end = view.getUint16(ends + i * 2);
    const start = view.getUint16(starts + i * 2);
    const delta = view.getInt16(deltas + i * 2);
    const rangeAt = ranges + i * 2;
    const rangeOffset = view.getUint16(rangeAt);
    if (start === 0xffff) continue;
    for (let code = start; code <= end; code++) {
      let glyph: number;
      if (rangeOffset === 0) glyph = (code + delta) & 0xffff;
      else {
        const at = rangeAt + rangeOffset + (code - start) * 2;
        if (at + 2 > view.byteLength) continue;
        glyph = view.getUint16(at);
        if (glyph !== 0) glyph = (glyph + delta) & 0xffff;
      }
      if (glyph !== 0) points.push([code, code]);
    }
  }
  return merge(points);
}

/** Ranges sorted and joined where they touch or overlap. */
export function merge(ranges: Coverage): Coverage {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  const out: Coverage = [];
  for (const [start, end] of sorted) {
    const last = out[out.length - 1];
    if (last && start <= last[1] + 1) last[1] = Math.max(last[1], end);
    else out.push([start, end]);
  }
  return out;
}

/** The part of `coverage` inside `within`. */
export function intersect(coverage: Coverage, within: Coverage): Coverage {
  const out: Coverage = [];
  for (const [a, b] of coverage) {
    for (const [c, d] of within) {
      const start = Math.max(a, c);
      const end = Math.min(b, d);
      if (start <= end) out.push([start, end]);
    }
  }
  return merge(out);
}

/** A CSS `unicode-range` as coverage: `U+0600-06FF, U+200C`. */
export function unicodeRange(css: string): Coverage {
  const out: Coverage = [];
  for (const part of css.split(',')) {
    const match = /U\+([0-9A-F?]+)(?:-([0-9A-F]+))?/i.exec(part.trim());
    if (!match?.[1]) continue;
    if (match[1].includes('?')) {
      out.push([
        parseInt(match[1].replace(/\?/g, '0'), 16),
        parseInt(match[1].replace(/\?/g, 'F'), 16),
      ]);
    } else {
      const start = parseInt(match[1], 16);
      out.push([start, match[2] ? parseInt(match[2], 16) : start]);
    }
  }
  return merge(out);
}

/** Whether a code point is covered. */
export function covers(coverage: Coverage, code: number): boolean {
  let low = 0;
  let high = coverage.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const range = coverage[middle] as [number, number];
    if (code < range[0]) high = middle - 1;
    else if (code > range[1]) low = middle + 1;
    else return true;
  }
  return false;
}

/**
 * Letters a font never needs to draw itself: spaces, line breaks, joiners, direction and other
 * invisible marks, which browsers handle without a glyph.
 */
const INVISIBLE: Coverage = [
  [0x00ad, 0x00ad],
  [0x034f, 0x034f],
  [0x061c, 0x061c],
  [0x115f, 0x1160],
  [0x17b4, 0x17b5],
  [0x180e, 0x180e],
  [0x200b, 0x200f],
  [0x202a, 0x202e],
  [0x2060, 0x206f],
  [0x3164, 0x3164],
  [0xfe00, 0xfe0f],
  [0xfeff, 0xfeff],
  [0xffa0, 0xffa0],
];

/** The distinct letters of `text` that `coverage` doesn't show, in the order they first appear. */
export function missingLetters(text: string, coverage: Coverage): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const letter of text) {
    if (seen.has(letter)) continue;
    seen.add(letter);
    const code = letter.codePointAt(0) ?? 0;
    if (/\s/u.test(letter) || covers(INVISIBLE, code)) continue;
    if (!covers(coverage, code)) out.push(letter);
  }
  return out;
}

/**
 * Stage AQ (ADR 0060): a WOFF file as the font it packs, every table unpacked with `inflate`
 * (zlib) and laid out as in a .ttf or .otf, so Haoua can read it and write it as WOFF2. Null
 * when the bytes aren't a WOFF file.
 */
export async function woffToFont(
  bytes: Uint8Array,
  inflate: Unpack['inflate'],
): Promise<Uint8Array | null> {
  if (bytes.length < 44) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (tag(view, 0) !== 'wOFF') return null;
  const flavor = view.getUint32(4);
  const count = view.getUint16(12);
  const tables: Array<{ tag: string; checksum: number; data: Uint8Array }> = [];
  for (let i = 0; i < count; i++) {
    const at = 44 + i * 20;
    if (at + 20 > bytes.length) return null;
    const offset = view.getUint32(at + 4);
    const compressed = view.getUint32(at + 8);
    const length = view.getUint32(at + 12);
    if (offset + compressed > bytes.length) return null;
    const packed = bytes.subarray(offset, offset + compressed);
    const data = compressed === length ? packed : await inflate(packed);
    if (data.length !== length) return null;
    tables.push({ tag: tag(view, at), checksum: view.getUint32(at + 16), data });
  }
  tables.sort((a, b) => (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));
  const pad = (length: number) => (length + 3) & ~3;
  const size = 12 + 16 * count + tables.reduce((sum, table) => sum + pad(table.data.length), 0);
  const out = new Uint8Array(size);
  const write = new DataView(out.buffer);
  const power = count > 0 ? 2 ** Math.floor(Math.log2(count)) : 0;
  write.setUint32(0, flavor);
  write.setUint16(4, count);
  write.setUint16(6, power * 16);
  write.setUint16(8, power > 0 ? Math.log2(power) : 0);
  write.setUint16(10, count * 16 - power * 16);
  let offset = 12 + 16 * count;
  tables.forEach((table, index) => {
    const at = 12 + 16 * index;
    for (let i = 0; i < 4; i++) write.setUint8(at + i, table.tag.charCodeAt(i));
    write.setUint32(at + 4, table.checksum);
    write.setUint32(at + 8, offset);
    write.setUint32(at + 12, table.data.length);
    out.set(table.data, offset);
    offset += pad(table.data.length);
  });
  return out;
}
