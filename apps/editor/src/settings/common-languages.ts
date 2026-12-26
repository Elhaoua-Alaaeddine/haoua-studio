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

/**
 * Regional versions of a language (ADR 0062), such as Arabic (United Arab Emirates): offered
 * with the common languages, and based on their language when the course has it.
 */
const REGIONAL: ReadonlyArray<readonly [code: string, fileWord: string]> = [
  ['ar-AE', 'EMI'],
  ['ar-SA', 'KSA'],
  ['ar-QA', 'QAT'],
  ['ar-KW', 'KUW'],
  ['ar-BH', 'BAH'],
  ['ar-OM', 'OMA'],
  ['ar-EG', 'EGY'],
  ['ar-JO', 'JOR'],
  ['ar-LB', 'LEB'],
  ['ar-IQ', 'IRQ'],
  ['ar-MA', 'MOR'],
  ['en-GB', 'GBR'],
  ['en-US', 'USA'],
  ['en-IN', 'INE'],
  ['en-AU', 'AUS'],
  ['ur-IN', 'URI'],
  ['fr-CA', 'FRC'],
  ['es-MX', 'MEX'],
  ['pt-BR', 'BRA'],
  ['zh-Hant', 'CHT'],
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

/** "Arabic (United Arab Emirates)" for a region, "Simplified Chinese" for a script. */
const namesIn = (locale: string, tag: string) =>
  new Intl.DisplayNames([locale], {
    type: 'language',
    languageDisplay: /-[a-z]{2}$/i.test(tag) ? 'standard' : 'dialect',
  });

/** A language's name in English, from the browser; the code when it doesn't know it. */
export function englishName(tag: string): string {
  try {
    return namesIn('en', tag).of(tag) ?? tag;
  } catch {
    return tag;
  }
}

/** A language's name in itself, capitalised where its script has capitals: "Français". */
export function ownName(tag: string): string {
  try {
    const name = namesIn(tag, tag).of(tag) ?? '';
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

/**
 * The common languages and the regional ones, as adding one offers them, but those the course
 * already has. A regional English or Arabic is offered only when the course has that language,
 * as it is always based on it.
 */
export function commonLanguages(taken: readonly string[]): LanguageSuggestion[] {
  const ids = new Set(taken.map((id) => id.toLowerCase()));
  const regional = REGIONAL.filter(
    ([code]) => !/^(ar|en)-/.test(code) || regionalParent(code, taken) !== null,
  );
  return [...COMMON, ...regional]
    .filter(([code]) => !ids.has(code.toLowerCase()))
    .map(([code, word]) => suggestionFor(code, word));
}

/** The course language a code is a regional version of: `ar` for `ar-AE`; null for none. */
export function regionalParent(tag: string, languages: readonly string[]): string | null {
  const code = tag.trim().toLowerCase();
  return (
    languages
      .filter((id) => code.startsWith(`${id.toLowerCase()}-`) && code.length > id.length + 1)
      // zh-hant-HK is a version of zh-hant before zh.
      .sort((a, b) => b.length - a.length)[0] ?? null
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
