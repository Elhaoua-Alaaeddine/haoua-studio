import {
  type CourseSettings,
  isBaseLanguage,
  LANGUAGES,
  type Language,
  type LanguageVariant,
  VARIANT_TAG,
  variantIdOf,
} from '@haoua/course-format';
import type { YEntity } from './roots';

/**
 * Dialects (ADR 0053): the course's variants, the names learners see, the words in audio file
 * names and the languages last chosen to publish, kept in the course settings. A course without
 * any of them has none of these fields, so it exports exactly as before.
 */

function readVariant(value: unknown): LanguageVariant | null {
  if (!value || typeof value !== 'object') return null;
  const { id, parent, tag, name, fileWord } = value as Record<string, unknown>;
  if (
    typeof id !== 'string' ||
    !isBaseLanguage(String(parent)) ||
    typeof tag !== 'string' ||
    typeof name !== 'string'
  ) {
    return null;
  }
  return {
    id,
    parent: parent as Language,
    tag,
    name,
    fileWord: typeof fileWord === 'string' ? fileWord : '',
  };
}

const stringRecord = (value: unknown): Record<string, string> =>
  value && typeof value === 'object'
    ? Object.fromEntries(
        Object.entries(value).filter(
          (entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1] !== '',
        ),
      )
    : {};

/** The dialect settings a course has; none of the fields when it has none. */
export function readVariantSettings(
  settings: YEntity,
): Pick<CourseSettings, 'variants' | 'languageNames' | 'fileWords' | 'publishLanguages'> {
  const stored = settings.get('variants');
  const variants = (Array.isArray(stored) ? (stored as unknown[]) : [])
    .map(readVariant)
    .filter((variant: LanguageVariant | null): variant is LanguageVariant => variant !== null);
  const names = stringRecord(settings.get('languageNames'));
  const words = stringRecord(settings.get('fileWords'));
  const fileWords = Object.fromEntries(
    Object.entries(words).filter(([key]) => isBaseLanguage(key)),
  ) as Partial<Record<Language, string>>;
  const publish = settings.get('publishLanguages');
  return {
    ...(variants.length ? { variants } : {}),
    ...(Object.keys(names).length ? { languageNames: names } : {}),
    ...(Object.keys(fileWords).length ? { fileWords } : {}),
    ...(Array.isArray(publish) && publish.length
      ? { publishLanguages: publish.filter((id): id is string => typeof id === 'string') }
      : {}),
  };
}

/** Why a new variant can't be made as asked, in words; null when it can. */
export function variantProblem(
  existing: readonly LanguageVariant[],
  variant: { parent: Language; tag: string; name: string },
): string | null {
  const tag = variant.tag.trim();
  if (!variant.name.trim()) return 'Give the dialect a name, such as "Emirati Arabic".';
  if (!VARIANT_TAG.test(tag)) {
    return `Give a language code such as ${variant.parent}-AE: the language, a hyphen, then the region or dialect.`;
  }
  if (variantIdOf(tag).split('-')[0] !== variant.parent) {
    const name = variant.parent === 'ar' ? 'Arabic' : 'English';
    return `A dialect of ${name} has a code starting with "${variant.parent}-", such as ${variant.parent}-AE.`;
  }
  if (existing.some((other) => other.id === variantIdOf(tag))) {
    return `The course already has a dialect with the code ${tag}.`;
  }
  return null;
}

/** The languages a course publishes by default: its own, without variants. */
export function defaultPublishLanguages(settings: CourseSettings): string[] {
  const set = settings.languages;
  return set === 'en' || set === 'ar' ? [set] : [...LANGUAGES];
}
