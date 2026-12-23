import {
  type AddedLanguage,
  DIGIT_SYSTEMS,
  type FontFile,
  isBaseLanguage,
  LANGUAGE_TAG,
  type Language,
  languageIdOf,
  type TextDirection,
} from '@haoua/course-format';
import type { YEntity } from './roots';

/**
 * Added languages (ADR 0053, 22 Dec 2026): languages beyond English and Arabic, kept in the
 * course settings with their font files. A course without any has neither field, so it exports
 * exactly as before.
 */

const DIRECTIONS: readonly TextDirection[] = ['ltr', 'rtl'];

function readAddedLanguage(value: unknown): AddedLanguage | null {
  if (!value || typeof value !== 'object') return null;
  const { id, tag, name, direction, digits, fileWord, labels, font } = value as Record<
    string,
    unknown
  >;
  if (typeof id !== 'string' || typeof tag !== 'string' || typeof name !== 'string') return null;
  if (isBaseLanguage(id) || !LANGUAGE_TAG.test(tag)) return null;
  return {
    id,
    tag,
    name,
    direction: DIRECTIONS.includes(direction as TextDirection)
      ? (direction as TextDirection)
      : 'ltr',
    digits: typeof digits === 'string' && digits ? digits : 'latn',
    fileWord: typeof fileWord === 'string' ? fileWord : '',
    labels: labels === 'ar' ? 'ar' : 'en',
    ...(typeof font === 'string' && font ? { font } : {}),
  };
}

function readFontFile(value: unknown): FontFile | null {
  if (!value || typeof value !== 'object') return null;
  const { asset, family } = value as Record<string, unknown>;
  return typeof asset === 'string' && typeof family === 'string' ? { asset, family } : null;
}

/** The added languages and font files a course has; neither field when it has none. */
export function readLanguageSettings(settings: YEntity): {
  addedLanguages?: AddedLanguage[];
  fontFiles?: Record<string, FontFile>;
} {
  const stored = settings.get('addedLanguages');
  const addedLanguages = (Array.isArray(stored) ? (stored as unknown[]) : [])
    .map(readAddedLanguage)
    .filter((language): language is AddedLanguage => language !== null);
  const files = settings.get('fontFiles');
  const fontFiles: Record<string, FontFile> = {};
  if (files && typeof files === 'object') {
    for (const [id, value] of Object.entries(files as Record<string, unknown>)) {
      const file = readFontFile(value);
      if (file) fontFiles[id] = file;
    }
  }
  return {
    ...(addedLanguages.length ? { addedLanguages } : {}),
    ...(Object.keys(fontFiles).length ? { fontFiles } : {}),
  };
}

/** What the author gives to add a language. */
export interface AddedLanguageInit {
  tag: string;
  name: string;
  direction: TextDirection;
  digits: string;
  fileWord: string;
  labels: Language;
  /** Its name for learners, in itself: "اردو". */
  learnerName?: string;
  /** Stage AP: a font Haoua ships, such as Noto Nastaliq Urdu; none for the course font. */
  font?: string;
}

/** Why a language can't be added or changed as asked, in words; null when it can. */
export function languageProblem(
  taken: readonly string[],
  language: Pick<AddedLanguageInit, 'tag' | 'name' | 'digits'>,
): string | null {
  const tag = language.tag.trim();
  if (!language.name.trim()) return 'Give the language a name, such as "Urdu".';
  if (!LANGUAGE_TAG.test(tag)) {
    return 'Give a language code such as ur, hi or fil: two or three letters, then a region or script if needed (pt-BR, zh-Hans).';
  }
  if (
    isBaseLanguage(languageIdOf(tag)) ||
    ['en', 'ar'].includes(languageIdOf(tag).split('-')[0] ?? '')
  ) {
    return 'English and Arabic are already course languages. For a regional English or Arabic, add a dialect instead.';
  }
  if (taken.includes(languageIdOf(tag))) {
    return `The course already has a language or dialect with the code ${tag}.`;
  }
  if (!(DIGIT_SYSTEMS as readonly string[]).includes(language.digits)) {
    return 'Choose the digits learners read numbers in.';
  }
  return null;
}

/** The family a language's font file is drawn in. */
export function fontFamilyFor(id: string): string {
  return `Haoua ${id}`;
}
