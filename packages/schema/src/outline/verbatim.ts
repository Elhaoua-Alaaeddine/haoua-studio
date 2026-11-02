/**
 * The verbatim rule (user, 21 Oct; ADR 0016). Finding a passage is lenient: an on-screen
 * string is looked up in its slide's script ignoring whitespace, tatweel, bidi and other
 * invisible marks, diacritics, the letter variants أ/إ/آ/ا, ى/ي and ة/ه, and quote styles.
 * What lands on the slide is always the script's: the exact span that matched.
 */

// Code points, never the characters themselves: invisible and bidi characters in source code
// can hide what it does, and the formatter would turn escapes into them.
const char = (code: number) => String.fromCodePoint(code);
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => char(from + i));

/** Bidi controls, zero-width characters, the soft hyphen and the byte-order mark. */
const INVISIBLE = new Set([
  char(0x00ad),
  char(0x061c),
  char(0x180e),
  ...range(0x200b, 0x200f),
  ...range(0x202a, 0x202e),
  ...range(0x2060, 0x2069),
  char(0xfeff),
]);
const TATWEEL = char(0x0640);
const ALEF = char(0x0627);
const YEH = char(0x064a);
const HEH = char(0x0647);
const FOLD = new Map<string, string>([
  // Alef variants with hamza or madda decompose to alef and a mark; these don't.
  [char(0x0671), ALEF], // alef wasla
  [char(0x0649), YEH], // alef maksura
  [char(0x0629), HEH], // taa marbuta
]);
/** Quote marks of every style, which the finder leaves out: their style or absence never matters. */
const QUOTES = new Set(
  [
    0x22, 0x27, 0x60, 0x2018, 0x2019, 0x201a, 0x201b, 0x02bc, 0x2032, 0x201c, 0x201d, 0x201e,
    0x201f, 0x00ab, 0x00bb, 0x2033,
  ].map(char),
);

export interface Normalised {
  text: string;
  /** For each character of `text`, where it came from in the original. */
  from: number[];
}

/** The text as the finder compares it, with a map back to the original. */
export function normalise(original: string): Normalised {
  let text = '';
  const from: number[] = [];
  let index = 0;
  for (const character of original) {
    const at = index;
    index += character.length;
    if (/\s/u.test(character) || INVISIBLE.has(character) || character === TATWEEL) continue;
    if (QUOTES.has(character)) continue;
    for (const part of character.normalize('NFD')) {
      if (/\p{M}/u.test(part)) continue;
      text += FOLD.get(part) ?? part;
      from.push(at);
    }
  }
  return { text, from };
}

/** Where `needle` is in `haystack`, as a span of the original haystack, or null. */
export function findSpan(needle: string, haystack: string): { start: number; end: number } | null {
  const wanted = normalise(needle).text;
  if (!wanted) return null;
  const hay = normalise(haystack);
  const at = hay.text.indexOf(wanted);
  if (at < 0) return null;
  const start = hay.from[at] ?? 0;
  const lastFrom = hay.from[at + wanted.length - 1] ?? start;
  // The span ends after the whole last character, with any marks (harakat) on it.
  let end = lastFrom + ([...haystack.slice(lastFrom)][0]?.length ?? 1);
  while (end < haystack.length && /\p{M}|ـ/u.test(haystack[end] ?? '')) end++;
  // Quote marks around the words belong to them.
  let first = start;
  while (first > 0 && QUOTES.has(haystack[first - 1] ?? '')) first--;
  while (end < haystack.length && QUOTES.has(haystack[end] ?? '')) end++;
  return { start: first, end };
}

/** How alike two strings are, 0 to 1, by their pairs of letters (Dice). */
export function likeness(a: string, b: string): number {
  const pairs = (text: string) => {
    const normal = normalise(text).text;
    const counts = new Map<string, number>();
    for (let i = 0; i < normal.length - 1; i++) {
      const pair = normal.slice(i, i + 2);
      counts.set(pair, (counts.get(pair) ?? 0) + 1);
    }
    return counts;
  };
  const left = pairs(a);
  const right = pairs(b);
  let shared = 0;
  let total = 0;
  for (const [pair, count] of left) {
    shared += Math.min(count, right.get(pair) ?? 0);
    total += count;
  }
  for (const count of right.values()) total += count;
  return total === 0 ? 0 : (2 * shared) / total;
}

/** The sentence or line of `texts` most like `needle`: the closest passage, for a miss. */
export function closestPassage(needle: string, texts: readonly string[]): string | null {
  let best: { text: string; score: number } | null = null;
  for (const text of texts) {
    for (const piece of text.split(/\n+|(?<=[.!?؟…])\s+/u)) {
      const trimmed = piece.trim();
      if (!trimmed) continue;
      const score = likeness(needle, trimmed);
      if (!best || score > best.score) best = { text: trimmed, score };
    }
  }
  return best && best.score > 0.2 ? best.text : null;
}
