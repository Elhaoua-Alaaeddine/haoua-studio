import type { Course, Language } from './types';
import { LANGUAGES } from './types';

/**
 * Dialects (ADR 0053, accepted for dialects 15 Dec 2026). A dialect is a variant of a course
 * language, such as Emirati Arabic under Arabic. It always has its own recordings; each text can
 * be left empty, to use its parent's, or given its own. It uses its parent's player labels,
 * fonts, direction, digits and layout.
 *
 * In the course file a variant's values sit beside English and Arabic, under the variant's id,
 * in the same per-language maps, only where the author gave its own; its recordings are clips in
 * its id. A course without variants is exactly as before. A published package offers one
 * flavour of each language: `forLanguages` puts the chosen variant in its parent's place, so the
 * player keeps playing English and Arabic.
 */

/** A course language: English, Arabic, or a variant's id, such as `ar-ae`. */
export type LanguageId = string;

export interface LanguageVariant {
  /** The key its values sit under, lower case: `ar-ae`. Never changes. */
  id: string;
  /** The course language it varies. */
  parent: Language;
  /** Its language tag for the LMS and the page (BCP 47): `ar-AE`. */
  tag: string;
  /** Its name for authors: "Emirati Arabic". */
  name: string;
  /** The word in audio file names that means it: `EMI`, `UAE`. */
  fileWord: string;
}

/** A variant's id, from the tag the author typed: `ar-AE` → `ar-ae`. */
export function variantIdOf(tag: string): string {
  return tag.trim().toLowerCase();
}

/** A language tag such as `ar-AE`, `ar-AE-x-gulf` or `en-GB`: letters, digits and hyphens. */
export const VARIANT_TAG = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})+$/i;

/** The course language a language or variant id belongs to: a variant's code starts with it. */
export function baseOf(id: LanguageId): Language {
  const first = id.split('-')[0] ?? id;
  return isBaseLanguage(first) ? first : 'en';
}

/** A language id a recording or text can be in: English, Arabic, or a variant's code. */
export function isLanguageId(id: unknown): id is LanguageId {
  return typeof id === 'string' && (isBaseLanguage(id) || VARIANT_TAG.test(id));
}

export function isBaseLanguage(id: LanguageId): id is Language {
  return (LANGUAGES as readonly string[]).includes(id);
}

/** The course's variants, in order. */
export function courseVariants(course: { settings: { variants?: LanguageVariant[] } }) {
  return course.settings.variants ?? [];
}

/** The course language a language id plays as: itself, or a variant's parent. */
export function parentLanguage(
  course: { settings: { variants?: LanguageVariant[] } },
  id: LanguageId,
): Language {
  if (isBaseLanguage(id)) return id;
  return courseVariants(course).find((variant) => variant.id === id)?.parent ?? 'en';
}

/** A per-language value's own value in a variant, or undefined where it uses its parent's. */
export function ownValue<T>(values: object | undefined, id: LanguageId): T | undefined {
  return (values as Record<string, T | undefined> | undefined)?.[id];
}

/** A per-language value in a language: the variant's own, else its parent's. */
export function valueIn<T>(values: Record<Language, T>, id: LanguageId, parent: Language): T {
  const own = ownValue<T>(values, id);
  return own === undefined || isEmptyValue(own) ? values[parent] : own;
}

/** An empty text, rich text with no words, or nothing at all. */
export function isEmptyValue(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return true;
  if (Array.isArray(value)) return JSON.stringify(value).match(/"text":"[^"]/) === null;
  return false;
}

/** Every course language and variant, in order: English, its variants, Arabic, its variants. */
export function allLanguageIds(course: {
  settings: { variants?: LanguageVariant[]; languages?: string };
}): LanguageId[] {
  const set = course.settings.languages;
  const bases = set === 'en' || set === 'ar' ? [set] : [...LANGUAGES];
  return bases.flatMap((base) => [
    base,
    ...courseVariants(course)
      .filter((variant) => variant.parent === base)
      .map((variant) => variant.id),
  ]);
}

/**
 * The course as a package offers it: one flavour of each offered language. Each offered
 * variant's own values take its parent's place, its recordings replace its parent's on every
 * layer where it has some, and its tag and learner-facing name go with it; other variants'
 * values and recordings are left out. With the course's own languages and no names set, the
 * course comes back exactly as it was.
 */
export function forLanguages(course: Course, offered: readonly LanguageId[]): Course {
  const settings = course.settings;
  const variants = courseVariants(course);
  const names = settings.languageNames ?? {};
  const bases = allLanguageIds(course).filter(isBaseLanguage);
  const plain =
    variants.length === 0 &&
    Object.keys(names).length === 0 &&
    offered.length === bases.length &&
    offered.every((id) => bases.includes(id as Language));
  if (plain) return course;

  // The flavour each language plays: itself, or the variant chosen for it.
  const chosen = new Map<Language, LanguageId>();
  for (const id of offered) {
    const parent = parentLanguage(course, id);
    if (!chosen.has(parent)) chosen.set(parent, id);
  }
  const variantIds = new Set(variants.map((variant) => variant.id));
  const out = JSON.parse(JSON.stringify(course)) as Course;

  // Every per-language value: the chosen variant's own in its parent's place; no variant keys.
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }
    if (!value || typeof value !== 'object') return;
    const record = value as Record<string, unknown>;
    for (const [parent, id] of chosen) {
      if (id !== parent && id in record) {
        const own = record[id];
        if (!isEmptyValue(own)) record[parent] = own;
      }
    }
    for (const key of Object.keys(record)) {
      if (variantIds.has(key)) delete record[key];
      else walk(record[key]);
    }
  };

  for (const slide of out.slides) {
    for (const layer of [slide.base, ...slide.layers]) {
      if (!layer.audio) continue;
      const audio = layer.audio;
      layer.audio = audio.flatMap((clip) => {
        const parent = parentLanguage(course, clip.language);
        const flavour = chosen.get(parent);
        if (flavour === undefined || clip.language !== flavour) {
          // A parent's recording stays only where the chosen variant has none on this layer.
          const fallback =
            clip.language === parent &&
            flavour !== undefined &&
            !audio.some((other) => other.language === flavour);
          return fallback ? [clip] : [];
        }
        return [{ ...clip, language: parent }];
      });
    }
  }
  const {
    variants: _v,
    languageNames: _n,
    publishLanguages: _p,
    fileWords: _f,
    ...rest
  } = out.settings;
  out.settings = rest;
  walk(out);

  const [only, ...others] = [...chosen.keys()];
  if (only && others.length === 0) out.settings.languages = only;
  const tags: Partial<Record<Language, string>> = {};
  for (const [parent, id] of chosen) {
    const variant = variants.find((each) => each.id === id);
    if (variant) tags[parent] = variant.tag;
    const name = names[id] ?? variant?.name;
    if (name) {
      out.settings.labels = {
        ...out.settings.labels,
        [parent]: { ...out.settings.labels[parent], languageName: name },
      };
      renameLanguageButtons(out, parent, name);
    }
  }
  if (Object.keys(tags).length) out.settings.languageTags = tags;
  return out;
}

/** The language choice slide's buttons for `language` say its name as learners see it. */
function renameLanguageButtons(course: Course, language: Language, name: string): void {
  for (const slide of course.slides) {
    for (const layer of [slide.base, ...slide.layers]) {
      const buttons = new Set(
        layer.triggers.flatMap((trigger) =>
          trigger.event.type === 'click' &&
          trigger.event.target.kind === 'object' &&
          trigger.actions.some(
            (action) => action.type === 'changeLanguage' && action.language === language,
          )
            ? [trigger.event.target.objectId]
            : [],
        ),
      );
      for (const object of layer.objects) {
        if (!buttons.has(object.id) || !('content' in object)) continue;
        for (const each of LANGUAGES) {
          // The name in place of the words, keeping the first words' formatting.
          const first = object.content[each]
            .flatMap((block) => (block.type === 'paragraph' ? block.content : []))
            .find((inline) => inline.type === 'text');
          const marks = first?.type === 'text' ? first.marks : undefined;
          object.content[each] = [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: name, ...(marks ? { marks } : {}) }],
            },
          ];
        }
      }
    }
  }
}

/** The language tag a course language plays under: its variant's, or the language itself. */
export function languageTag(
  course: { settings: { languageTags?: Partial<Record<Language, string>> } },
  language: Language,
): string {
  return course.settings.languageTags?.[language] ?? language;
}
