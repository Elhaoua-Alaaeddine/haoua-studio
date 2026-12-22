import { DIGIT_SYSTEMS, type TextDirection } from '@haoua/course-format';

/**
 * Added languages (ADR 0053): the languages offered when adding one, the common ones for our
 * clients' staff first. Names come from the browser's own language names (`Intl.DisplayNames`),
 * in English for authors and in the language itself for learners; direction and digits from
 * the browser where it knows them. Only the word in audio file names, which browsers don't
 * have, is listed here. Every value can be changed before and after adding.
 */
const COMMON: ReadonlyArray<readonly [code: string, fileWord: string]> = [
  ['ur', 'URD'],
  ['hi', 'HIN'],
  ['bn', 'BEN'],
  ['ml', 'MAL'],
  ['ta', 'TAM'],
  ['te', 'TEL'],
  ['fil', 'FIL'],
  ['fr', 'FRA'],
  ['ru', 'RUS'],
  ['zh-Hans', 'CHI'],
  ['ne', 'NEP'],
  ['si', 'SIN'],
  ['ps', 'PUS'],
  ['fa', 'PER'],
  ['id', 'IND'],
  ['ms', 'MAY'],
  ['sw', 'SWA'],
  ['am', 'AMH'],
  ['so', 'SOM'],
  ['es', 'SPA'],
  ['pt', 'POR'],
  ['de', 'GER'],
  ['it', 'ITA'],
  ['tr', 'TUR'],
  ['ko', 'KOR'],
  ['ja', 'JPN'],
  ['th', 'THA'],
  ['vi', 'VIE'],
  ['mr', 'MAR'],
  ['gu', 'GUJ'],
  ['pa', 'PAN'],
  ['kn', 'KAN'],
  ['my', 'BUR'],
  ['uz', 'UZB'],
  ['kk', 'KAZ'],
  ['ckb', 'CKB'],
  ['he', 'HEB'],
];

/** Right-to-left scripts, for a browser that can't say a language's direction. */
const RIGHT_TO_LEFT = new Set([
  'ar',
  'ur',
  'fa',
  'ps',
  'ckb',
  'he',
  'yi',
  'dv',
  'sd',
  'ug',
  'ku-arab',
]);

/** What adding a language fills in, all editable. */
export interface LanguageSuggestion {
  tag: string;
  name: string;
  learnerName: string;
  direction: TextDirection;
  digits: string;
  fileWord: string;
}

/** A language's name in English, from the browser; the code when it doesn't know it. */
export function englishName(tag: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(tag) ?? tag;
  } catch {
    return tag;
  }
}

/** A language's name in itself, capitalised where its script has capitals: "Français". */
export function ownName(tag: string): string {
  try {
    const name = new Intl.DisplayNames([tag], { type: 'language' }).of(tag) ?? '';
    if (!name || name === tag) return '';
    return name.charAt(0).toLocaleUpperCase(tag) + name.slice(1);
  } catch {
    return '';
  }
}

/** Right to left or left to right, from the browser where it can say. */
export function directionOf(tag: string): TextDirection {
  try {
    const locale = new Intl.Locale(tag) as Intl.Locale & {
      getTextInfo?(): { direction?: string };
      textInfo?: { direction?: string };
    };
    const info = locale.getTextInfo?.() ?? locale.textInfo;
    if (info?.direction === 'rtl' || info?.direction === 'ltr') return info.direction;
  } catch {
    // An unknown tag: the list below decides.
  }
  return RIGHT_TO_LEFT.has(tag.toLowerCase()) ||
    RIGHT_TO_LEFT.has(tag.toLowerCase().split('-')[0] ?? '')
    ? 'rtl'
    : 'ltr';
}

/** The digits the browser writes numbers in for a language, if Haoua offers them. */
export function digitsOf(tag: string): string {
  try {
    const system = new Intl.NumberFormat(tag).resolvedOptions().numberingSystem;
    return (DIGIT_SYSTEMS as readonly string[]).includes(system) ? system : 'latn';
  } catch {
    return 'latn';
  }
}

/** What adding a language with this code fills in. */
export function suggestionFor(tag: string, fileWord = ''): LanguageSuggestion {
  return {
    tag,
    name: englishName(tag),
    learnerName: ownName(tag),
    direction: directionOf(tag),
    digits: digitsOf(tag),
    fileWord: fileWord || tag.split('-')[0]?.toUpperCase() || '',
  };
}

/** The common languages, as adding one offers them, but those the course already has. */
export function commonLanguages(taken: readonly string[]): LanguageSuggestion[] {
  const ids = new Set(taken.map((id) => id.toLowerCase()));
  return COMMON.filter(([code]) => !ids.has(code.toLowerCase())).map(([code, word]) =>
    suggestionFor(code, word),
  );
}

/** Whether a suggestion matches what the author typed in the search: its names or code. */
export function matchesSearch(language: LanguageSuggestion, search: string): boolean {
  const wanted = search.trim().toLocaleLowerCase();
  if (!wanted) return true;
  return [language.name, language.learnerName, language.tag].some((text) =>
    text.toLocaleLowerCase().includes(wanted),
  );
}

/** Names for each digit system, shown with an example. */
export const DIGIT_EXAMPLES: Record<string, string> = Object.fromEntries(
  DIGIT_SYSTEMS.map((system) => {
    try {
      return [system, new Intl.NumberFormat(`en-u-nu-${system}`).format(123)];
    } catch {
      return [system, system];
    }
  }),
);
