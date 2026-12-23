// WOFF2 from an OpenType font with CFF outlines (stage AP, ADR 0054), with Node's own Brotli: no
// library. A CFF font has no `glyf` or `loca`, the only tables WOFF2 transforms by default, so
// every table goes in as it is (the null transform) and the font a browser decodes has exactly
// the tables of the file we pinned. `tablesOf` reads them back, for the check that it does.
//
// The format: https://www.w3.org/TR/WOFF2/ (header, table directory, one Brotli stream).
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';

/** WOFF2's table of known tags: a table's index here stands for its tag in the directory. */
const KNOWN_TAGS = [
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
const CFF_FLAVOR = 0x4f54544f; // 'OTTO'
const round4 = (n) => (n + 3) & ~3;

/** An OpenType font's tables, in the order of its directory, as [tag, bytes]. */
export function tablesOf(font) {
  const view = new DataView(font.buffer, font.byteOffset, font.byteLength);
  const flavor = view.getUint32(0);
  const count = view.getUint16(4);
  const tables = [];
  for (let index = 0; index < count; index++) {
    const at = 12 + index * 16;
    const tag = String.fromCharCode(...font.subarray(at, at + 4));
    const offset = view.getUint32(at + 8);
    const length = view.getUint32(at + 12);
    if (offset + length > font.byteLength) throw new Error(`The ${tag} table runs past the file.`);
    tables.push([tag, font.subarray(offset, offset + length)]);
  }
  return { flavor, tables };
}

/** UIntBase128: seven bits a byte, most significant first, the high bit on all but the last. */
function base128(value) {
  const bytes = [];
  let rest = value;
  do {
    bytes.unshift(rest & 0x7f);
    rest = Math.floor(rest / 128);
  } while (rest > 0);
  for (let index = 0; index < bytes.length - 1; index++) bytes[index] |= 0x80;
  return bytes;
}

/** The WOFF2 file for a CFF OpenType font. Its tables are sorted by tag, as in an sfnt. */
export function otfToWoff2(font) {
  const { flavor, tables } = tablesOf(font);
  if (flavor !== CFF_FLAVOR) throw new Error('Only fonts with CFF outlines (OTTO) are converted.');
  if (tables.some(([tag]) => tag === 'glyf' || tag === 'loca')) {
    throw new Error('A CFF font with glyf or loca tables is not expected.');
  }
  const sorted = [...tables].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const directory = [];
  for (const [tag, bytes] of sorted) {
    const known = KNOWN_TAGS.indexOf(tag);
    // Bits 6 and 7 stay 0: the null transform for every table but glyf and loca.
    if (known >= 0) directory.push(known);
    else directory.push(63, ...[...tag].map((char) => char.charCodeAt(0)));
    directory.push(...base128(bytes.length));
  }
  const stream = Buffer.concat(sorted.map(([, bytes]) => bytes));
  const compressed = brotliCompressSync(stream, {
    params: {
      [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_FONT,
      [constants.BROTLI_PARAM_QUALITY]: 11,
      [constants.BROTLI_PARAM_SIZE_HINT]: stream.length,
    },
  });
  const headerLength = 48;
  const length = round4(headerLength + directory.length + compressed.length);
  const out = new Uint8Array(length);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x774f4632); // 'wOF2'
  view.setUint32(4, flavor);
  view.setUint32(8, length);
  view.setUint16(12, sorted.length);
  view.setUint16(14, 0);
  view.setUint32(
    16,
    12 + 16 * sorted.length + sorted.reduce((sum, [, b]) => sum + round4(b.length), 0),
  );
  view.setUint32(20, compressed.length);
  // The font's version, from its head table (major.minor), as WOFF2 asks.
  const head = sorted.find(([tag]) => tag === 'head')?.[1];
  if (head) {
    view.setUint16(24, (head[4] << 8) | head[5]);
    view.setUint16(26, (head[6] << 8) | head[7]);
  }
  // No metadata and no private data: offsets and lengths 28 to 47 stay 0.
  out.set(directory, headerLength);
  out.set(compressed, headerLength + directory.length);
  return out;
}

/**
 * The tables in a WOFF2 file this module wrote (null transforms only), as [tag, bytes] in
 * directory order: what a browser's decoder rebuilds.
 */
export function woff2Tables(file) {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  if (view.getUint32(0) !== 0x774f4632) throw new Error('Not a WOFF2 file.');
  if (view.getUint32(8) !== file.byteLength) throw new Error('The WOFF2 length is wrong.');
  const count = view.getUint16(12);
  const compressedLength = view.getUint32(20);
  let at = 48;
  const readBase128 = () => {
    let value = 0;
    for (let index = 0; index < 5; index++) {
      const byte = file[at++];
      value = value * 128 + (byte & 0x7f);
      if ((byte & 0x80) === 0) return value;
    }
    throw new Error('A length is too long.');
  };
  const entries = [];
  for (let index = 0; index < count; index++) {
    const flags = file[at++];
    let tag;
    if ((flags & 0x3f) === 63) {
      tag = String.fromCharCode(...file.subarray(at, at + 4));
      at += 4;
    } else tag = KNOWN_TAGS[flags & 0x3f];
    if (flags >> 6 !== 0) throw new Error(`The ${tag} table is transformed.`);
    entries.push([tag, readBase128()]);
  }
  const stream = brotliDecompressSync(file.subarray(at, at + compressedLength));
  let offset = 0;
  return entries.map(([tag, length]) => {
    const bytes = new Uint8Array(stream.subarray(offset, offset + length));
    offset += length;
    return [tag, bytes];
  });
}
