/**
 * Text as find and replace (Phase 5) and text-entry answers compare it (ADR 0041): case aside,
 * Arabic diacritics and tatweel aside, the alef forms (أ إ آ ٱ ا), taa marbuta and haa (ة ه),
 * and yaa and alef maksura (ي ى) the same letter, Arabic-Indic and Persian digits as Western
 * ones, invisible marks left out, and any run of spaces as one. Unlike the verbatim check's
 * finder, spaces and punctuation count: "the cat" never matches "thecat".
 */

// Code points, never the characters themselves: invisible and bidi characters in source code
// can hide what it does.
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
/** Letters that fold to another; alef with hamza or madda decompose to alef and a mark. */
const LETTERS = new Map<string, string>([
  [char(0x0671), ALEF], // alef wasla
  [char(0x0649), YEH], // alef maksura
  [char(0x0629), HEH], // taa marbuta
]);

export interface FoldOptions {
  /** Upper and lower case differ. */
  matchCase?: boolean;
  /** Arabic exactly as typed: diacritics, tatweel and letter variants count. */
  exactArabic?: boolean;
}

export interface Folded {
  text: string;
  /** For each character of `text`, where it came from in the original. */
  from: number[];
}

/** The text as it is compared, with a map back to the original. */
export function foldText(original: string, options: FoldOptions = {}): Folded {
  let text = '';
  const from: number[] = [];
  let index = 0;
  let space = false;
  for (const character of original) {
    const at = index;
    index += character.length;
    if (INVISIBLE.has(character)) continue;
    if (/\s/u.test(character)) {
      if (!space) {
        text += ' ';
        from.push(at);
      }
      space = true;
      continue;
    }
    space = false;
    if (options.exactArabic) {
      const one = options.matchCase ? character : character.toLowerCase();
      text += one;
      for (let k = 0; k < one.length; k++) from.push(at);
      continue;
    }
    if (character === TATWEEL) continue;
    for (const part of character.normalize('NFD')) {
      if (/\p{M}/u.test(part)) continue;
      const code = part.codePointAt(0) ?? 0;
      let folded = LETTERS.get(part) ?? part;
      if (code >= 0x0660 && code <= 0x0669) folded = String(code - 0x0660);
      else if (code >= 0x06f0 && code <= 0x06f9) folded = String(code - 0x06f0);
      if (!options.matchCase) folded = folded.toLowerCase();
      text += folded;
      for (let k = 0; k < folded.length; k++) from.push(at);
    }
  }
  return { text, from };
}

/** The text as compared, trimmed: two answers that read the same are equal. */
export function foldedEqual(a: string, b: string, options: FoldOptions = {}): boolean {
  return foldText(a, options).text.trim() === foldText(b, options).text.trim();
}

export interface FoundSpan {
  start: number;
  end: number;
}

const WORD = /[\p{L}\p{N}_]/u;

/**
 * Every place `needle` is in `haystack`, as spans of the original haystack, left to right and
 * not overlapping. With `wholeWord`, only where letters or digits don't continue either side.
 */
export function findAll(
  needle: string,
  haystack: string,
  options: FoldOptions & { wholeWord?: boolean } = {},
): FoundSpan[] {
  const wanted = foldText(needle, options).text;
  if (wanted.trim() === '') return [];
  const hay = foldText(haystack, options);
  const spans: FoundSpan[] = [];
  let at = hay.text.indexOf(wanted);
  while (at >= 0) {
    const last = at + wanted.length - 1;
    const start = hay.from[at] ?? 0;
    const lastFrom = hay.from[last] ?? start;
    // The span ends after the whole last character, with any marks on it.
    let end = lastFrom + ([...haystack.slice(lastFrom)][0]?.length ?? 1);
    while (end < haystack.length && /\p{M}/u.test(haystack[end] ?? '')) end++;
    const before = hay.text[at - 1] ?? '';
    const after = hay.text[last + 1] ?? '';
    if (!options.wholeWord || (!WORD.test(before) && !WORD.test(after))) {
      spans.push({ start, end });
      at = hay.text.indexOf(wanted, last + 1);
    } else {
      at = hay.text.indexOf(wanted, at + 1);
    }
  }
  return spans;
}
