import type { Course, Language, TextDirection } from './types';
import { LANGUAGES } from './types';
import { isEmptyValue } from './variants';

/**
 * Added languages (ADR 0053, accepted for full languages 22 Dec 2026): any language beyond
 * English and Arabic, such as Urdu, Hindi or French, with its own words and recordings. It never
 * falls back to another language's words: what it lacks is missing, and the check before
 * publishing lists it, as it does for Arabic. Its player labels are English or Arabic, as the
 * author picks; its layout is the Arabic one when it is written right to left, else the English
 * one, and its text is sized on its own.
 *
 * In the course file its values sit in the same per-language maps as English and Arabic, under
 * its id (`ur`), only where the author gave them; its recordings are clips in its id. A course
 * without added languages is exactly as before.
 *
 * In a package, `settings.packageLanguages` lists every language the package offers, and the
 * player plays each one in the place of the layout it uses (`languageView`), so the renderer
 * keeps drawing English and Arabic layouts.
 */
export interface AddedLanguage {
  /** The key its values sit under, lower case: `ur`, `zh-hans`. Never changes. */
  id: string;
  /** Its language tag for the LMS and the page (BCP 47): `ur`, `zh-Hans`, `fil`. */
  tag: string;
  /** Its name for authors: "Urdu". */
  name: string;
  /** Right to left (Urdu, Persian, Pashto) or left to right. */
  direction: TextDirection;
  /**
   * The digits the player writes numbers in: a Unicode numbering system as browsers name it
   * (`latn`, `arab`, `arabext`, `deva`, `beng`, `mlym`, `taml`).
   */
  digits: string;
  /** The word in audio file names that means it: `URD`. */
  fileWord: string;
  /** The player's buttons and labels for it are the English or the Arabic ones. */
  labels: Language;
  /**
   * Stage AP (ADR 0054): a font Haoua ships for its text, such as Noto Nastaliq Urdu; without
   * one, its layout's course font. A font file of the author's (`fontFiles`) comes first.
   */
  font?: string;
}

/** A font file the author chose for a language's text (an asset), with the family it defines. */
export interface FontFile {
  /** The asset key of the font file. */
  asset: string;
  /** The family name its text is drawn in: `Haoua ur`. */
  family: string;
}

/** A language a package offers, as the player plays it. Only in published packages. */
export interface PackageLanguage {
  /** The key its values sit under: `en`, `ar`, `ur`. */
  id: string;
  /** Its language tag: `ur`, or a dialect's, `ar-AE`. */
  tag: string;
  /** Its name for learners, in itself: "اردو". */
  name: string;
  /** The layout it is played in: Arabic for right to left, else English. */
  slot: Language;
  direction: TextDirection;
  digits: string;
  labels: Language;
  /**
   * The font family its text is drawn in. Stage AP: letters it lacks (Latin, digits,
   * punctuation) come from its layout's course font, which the player puts after it.
   */
  font: string;
}

/** The numbering systems the course settings offer, by what learners see. */
export const DIGIT_SYSTEMS = [
  'latn',
  'arab',
  'arabext',
  'deva',
  'beng',
  'guru',
  'gujr',
  'taml',
  'telu',
  'knda',
  'mlym',
  'sinh',
  'thai',
  'mymr',
  'khmr',
  'laoo',
  'tibt',
  'ethi',
  'hanidec',
] as const;

/** A language code as authors type it (BCP 47): `ur`, `fil`, `zh-Hans`, `pt-BR`. */
export const LANGUAGE_TAG = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/i;

/** The id an added language's values sit under, from its tag: `zh-Hans` → `zh-hans`. */
export function languageIdOf(tag: string): string {
  return tag.trim().toLowerCase();
}

/** The course's added languages, in order. */
export function addedLanguages(course: {
  settings: { addedLanguages?: AddedLanguage[] };
}): AddedLanguage[] {
  return course.settings.addedLanguages ?? [];
}

/** The layout a direction plays in. */
export function slotFor(direction: TextDirection): Language {
  return direction === 'rtl' ? 'ar' : 'en';
}

// Stage AP: captions are a list too, counted by their length, not read as rich text.
const isEmptyText = (value: unknown) => isEmptyValue(value);

/**
 * The course as the player plays it in `id`, one of `packageLanguages`: the language's own
 * values in the place of the layout it uses, never another language's words. Positions stay the
 * layout's; a picture or video uses the language's own version, else the shared one, else the
 * layout's; a text size of its own replaces the shared one. English and Arabic, and a package
 * without `packageLanguages`, come back as they are.
 */
export function languageView(course: Course, id: string): Course {
  const languages = course.settings.packageLanguages;
  const language = languages?.find((each) => each.id === id);
  if (!languages || !language || (LANGUAGES as readonly string[]).includes(id)) return course;
  const slot = language.slot;
  const ids = new Set<string>([...LANGUAGES, ...languages.map((each) => each.id)]);
  const isPerLanguage = (record: Record<string, unknown>) => {
    const keys = Object.keys(record);
    return keys.length > 0 && keys.every((key) => ids.has(key) || key === 'base');
  };
  const out = JSON.parse(JSON.stringify(course)) as Course;

  const walk = (value: unknown, key: string): void => {
    if (Array.isArray(value)) {
      for (const item of value) walk(item, '');
      return;
    }
    if (!value || typeof value !== 'object') return;
    const record = value as Record<string, unknown>;
    // A text size of its own, where its script needs one.
    if (typeof record.size === 'number' && record.sizes && typeof record.sizes === 'object') {
      const own = (record.sizes as Record<string, unknown>)[id];
      if (typeof own === 'number') record.size = own;
      delete record.sizes;
    }
    if (key === 'geometry') return;
    if (key === 'audio' && Array.isArray(value)) return;
    if (isPerLanguage(record)) {
      if ('base' in record) {
        // A picture's or video's versions: its own, else the shared one, else the layout's.
        const own = record[id];
        if (typeof own === 'string' && own) record[slot] = own;
        else if (typeof record.base === 'string' && record.base) delete record[slot];
      } else if (key === 'textDirection') {
        if (id in record) record[slot] = record[id];
        else delete record[slot];
      } else if (key === 'url') {
        if (typeof record[id] === 'string' && record[id]) record[slot] = record[id];
      } else {
        const own = record[id];
        const current = record[slot];
        record[slot] = !isEmptyText(own) ? own : Array.isArray(current) ? [] : '';
      }
      for (const other of Object.keys(record)) {
        if (other !== 'base' && !(LANGUAGES as readonly string[]).includes(other)) {
          delete record[other];
        }
      }
      return;
    }
    for (const [name, child] of Object.entries(record)) walk(child, name);
  };

  for (const slide of out.slides) {
    for (const layer of [slide.base, ...slide.layers]) {
      if (!layer.audio) continue;
      // Its own recordings only, in the layout's place; never another language's.
      layer.audio = layer.audio.flatMap((clip) =>
        clip.language === id ? [{ ...clip, language: slot }] : clip.language === slot ? [] : [clip],
      );
    }
  }
  const { settings, assets, tracking, ...rest } = out;
  for (const [name, child] of Object.entries(rest)) walk(child, name);
  if (settings.logo) walk({ logo: settings.logo }, '');

  out.settings = {
    ...settings,
    textDirection: { ...settings.textDirection, [slot]: language.direction },
    // Its own font, then its layout's course font for letters the first lacks (stage AP).
    fonts: {
      ...settings.fonts,
      [slot]:
        language.font === settings.fonts[slot]
          ? language.font
          : `${language.font}, ${settings.fonts[slot]}`,
    },
    labels: { ...settings.labels, [slot]: settings.labels[language.labels] ?? {} },
    labelLanguage: { ...settings.labelLanguage, [slot]: language.labels },
    digits: { ...settings.digits, [slot]: language.digits },
    languageTags: { ...settings.languageTags, [slot]: language.tag },
  };
  out.assets = assets;
  if (tracking) out.tracking = tracking;
  return out;
}

/** The language of the labels a layout's player shows: its own, or the one the view chose. */
export function labelLanguage(
  course: { settings: { labelLanguage?: Partial<Record<Language, Language>> } },
  slot: Language,
): Language {
  return course.settings.labelLanguage?.[slot] ?? slot;
}
