import type { Caption } from './audio';
import { DEFAULT_PLAYER_LABELS } from './labels';
import {
  type AddedLanguage,
  addedLanguages,
  LANGUAGE_TAG,
  type PackageLanguage,
  slotFor,
} from './languages';
import type { Course, Language, MediaRef, Rect, VideoObject } from './types';
import { LANGUAGES, resolveGeometry } from './types';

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

/**
 * A course language: English, Arabic, an added language's id (`ur`) or a variant's, such as
 * `ar-ae` (ADR 0053).
 */
export type LanguageId = string;

export interface LanguageVariant {
  /** The key its values sit under, lower case: `ar-ae`. Never changes. */
  id: string;
  /** The course language it varies: English, Arabic or an added language (ADR 0053). */
  parent: LanguageId;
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

/**
 * A language id a recording or text can be in: English, Arabic, an added language's code or a
 * variant's (ADR 0053).
 */
export function isLanguageId(id: unknown): id is LanguageId {
  return typeof id === 'string' && id !== 'base' && LANGUAGE_TAG.test(id);
}

/**
 * The language a language id belongs to: a dialect's language (English, Arabic or an added
 * one), else the id itself.
 */
export function languageOf(
  course: { settings: { variants?: LanguageVariant[] } },
  id: LanguageId,
): LanguageId {
  return courseVariants(course).find((variant) => variant.id === id)?.parent ?? id;
}

export function isBaseLanguage(id: LanguageId): id is Language {
  return (LANGUAGES as readonly string[]).includes(id);
}

/** The course's variants, in order. */
export function courseVariants(course: { settings: { variants?: LanguageVariant[] } }) {
  return course.settings.variants ?? [];
}

/**
 * The layout a language id plays in: English or Arabic itself; an added language's by its
 * direction (Arabic for right to left); a variant's language's.
 */
export function parentLanguage(
  course: { settings: { variants?: LanguageVariant[]; addedLanguages?: AddedLanguage[] } },
  id: LanguageId,
): Language {
  if (isBaseLanguage(id)) return id;
  const added = addedLanguages(course).find((language) => language.id === id);
  if (added) return slotFor(added.direction);
  const parent = courseVariants(course).find((variant) => variant.id === id)?.parent;
  return parent && parent !== id ? parentLanguage(course, parent) : 'en';
}

/** Whether a language id is one of the course's added languages (ADR 0053). */
export function isAddedLanguage(
  course: { settings: { addedLanguages?: AddedLanguage[] } },
  id: LanguageId,
): boolean {
  return addedLanguages(course).some((language) => language.id === id);
}

/** A per-language value's own value in a variant, or undefined where it uses its parent's. */
export function ownValue<T>(values: object | undefined, id: LanguageId): T | undefined {
  return (values as Record<string, T | undefined> | undefined)?.[id];
}

/** A per-language value in a language: the variant's own, else its parent's. */
/**
 * The language a dialect of English or Arabic falls back to, read from its code; null for an
 * added language, whose words are only its own (ADR 0053). A dialect of an added language needs
 * the course to know its language: `languageOf`.
 */
export function fallbackLanguage(id: LanguageId): Language | null {
  const first = id.split('-')[0] ?? id;
  return isBaseLanguage(first) ? first : null;
}

export function valueIn<T>(values: Record<Language, T>, id: LanguageId, parent: Language): T {
  const own = ownValue<T>(values, id);
  return own === undefined || isEmptyValue(own) ? values[parent] : own;
}

/**
 * An empty text, rich text with no words, an empty list (a video's captions), or nothing at all.
 * Stage AP: a list that isn't rich text, such as captions, counts by its length; it used to be
 * read as rich text, so a dialect's own captions were taken for empty.
 */
export function isEmptyValue(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return true;
  if (Array.isArray(value)) {
    if (value.length === 0) return true;
    return isRichTextList(value) && JSON.stringify(value).match(/"text":"[^"]/) === null;
  }
  return false;
}

/** Rich text's blocks: paragraphs and lists, each with its `type`. */
export function isRichTextList(value: readonly unknown[]): boolean {
  return value.every(
    (block) =>
      !!block &&
      typeof block === 'object' &&
      ((block as { type?: unknown }).type === 'paragraph' ||
        (block as { type?: unknown }).type === 'list'),
  );
}

/**
 * The file a picture or video plays in a language (stage AP): its own version; else, for a
 * dialect, its language's; else the shared one. English and Arabic as `resolveMedia`; an added
 * language never plays English's or Arabic's own version.
 */
export function mediaIn(
  course: { settings: { variants?: LanguageVariant[] } },
  media: MediaRef,
  id: LanguageId,
): string | null {
  const own = ownValue<string>(media, id);
  if (typeof own === 'string' && own) return own;
  const language = languageOf(course, id);
  if (language !== id) return mediaIn(course, media, language);
  return media.base;
}

/** Where a language's file comes from: its own version, its language's, the shared one, or none. */
export function mediaSource(
  course: { settings: { variants?: LanguageVariant[] } },
  media: MediaRef,
  id: LanguageId,
): 'own' | LanguageId | 'base' | null {
  const own = ownValue<string>(media, id);
  if (typeof own === 'string' && own) return 'own';
  const language = languageOf(course, id);
  if (language !== id) {
    const parent = mediaSource(course, media, language);
    return parent === 'own' ? language : parent;
  }
  return media.base ? 'base' : null;
}

/**
 * A video's captions in a language (stage AP): its own; else, for a dialect, its language's;
 * an added language has only its own.
 */
export function captionsIn(
  course: { settings: { variants?: LanguageVariant[] } },
  video: VideoObject,
  id: LanguageId,
): Caption[] {
  const own = ownValue<Caption[]>(video.captions, id);
  if (Array.isArray(own) && own.length > 0) return own;
  const language = languageOf(course, id);
  return language !== id ? captionsIn(course, video, language) : [];
}

/**
 * Every course language and variant, in order: English, its variants, Arabic, its variants,
 * then each added language and its variants (ADR 0053).
 */
export function allLanguageIds(course: {
  settings: { variants?: LanguageVariant[]; languages?: string; addedLanguages?: AddedLanguage[] };
}): LanguageId[] {
  const set = course.settings.languages;
  const bases: LanguageId[] = set === 'en' || set === 'ar' ? [set] : [...LANGUAGES];
  for (const language of addedLanguages(course)) bases.push(language.id);
  return bases.flatMap((base) => [
    base,
    ...courseVariants(course)
      .filter((variant) => variant.parent === base)
      .map((variant) => variant.id),
  ]);
}

/**
 * The course as a package offers it: one flavour of each offered language. Each offered
 * variant's own values take its language's place, its recordings replace its language's on
 * every layer where it has some, and its tag and learner-facing name go with it; other
 * variants' values and recordings are left out. With the course's own languages and no names
 * set, the course comes back exactly as it was.
 *
 * Added languages (ADR 0053, 22 Dec 2026): a package with one keeps each offered language's
 * values under its own id and lists them in `settings.packageLanguages`, which the player plays
 * from; a package without one is as before, with no trace of the added languages. Buttons that
 * choose a language the package doesn't offer are left out, and the others spaced again.
 */
export function forLanguages(course: Course, offered: readonly LanguageId[]): Course {
  const settings = course.settings;
  const variants = courseVariants(course);
  const added = addedLanguages(course);
  const names = settings.languageNames ?? {};
  const bases = allLanguageIds(course).filter(isBaseLanguage);
  const plain =
    variants.length === 0 &&
    added.length === 0 &&
    Object.keys(names).length === 0 &&
    offered.length === bases.length &&
    offered.every((id) => bases.includes(id as Language));
  if (plain) return course;

  // The flavour each language plays: itself, or the variant chosen for it.
  const chosen = new Map<LanguageId, LanguageId>();
  for (const id of offered) {
    const language = languageOf(course, id);
    if (!chosen.has(language)) chosen.set(language, id);
  }
  const addedIds = new Set(added.map((language) => language.id));
  const withAdded = [...chosen.keys()].some((id) => addedIds.has(id));
  const variantIds = new Set(variants.map((variant) => variant.id));
  const knownIds = new Set<string>([...LANGUAGES, ...addedIds, ...variantIds]);
  const isPerLanguage = (record: Record<string, unknown>) => {
    const keys = Object.keys(record);
    return keys.length > 0 && keys.every((key) => knownIds.has(key) || key === 'base');
  };
  // Keys no package value keeps: variants (put in their language's place first), and added
  // languages the package doesn't offer.
  const dropped = (key: string) => variantIds.has(key) || (addedIds.has(key) && !chosen.has(key));
  const out = JSON.parse(JSON.stringify(course)) as Course;
  out.slides = withoutOtherLanguageButtons(out, chosen);

  // Every per-language value: the chosen variant's own in its language's place.
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }
    if (!value || typeof value !== 'object') return;
    const record = value as Record<string, unknown>;
    if (isPerLanguage(record)) {
      for (const [language, id] of chosen) {
        if (id !== language && id in record) {
          const own = record[id];
          if (!isEmptyValue(own)) record[language] = own;
        }
      }
      for (const key of Object.keys(record)) {
        if (dropped(key)) delete record[key];
        else walk(record[key]);
      }
      return;
    }
    // A text size of an added language the package doesn't offer.
    if (record.sizes && typeof record.sizes === 'object' && !Array.isArray(record.sizes)) {
      const sizes = record.sizes as Record<string, unknown>;
      for (const key of Object.keys(sizes)) if (!chosen.has(key)) delete sizes[key];
      if (Object.keys(sizes).length === 0) delete record.sizes;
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
        const language = languageOf(course, clip.language);
        const flavour = chosen.get(language);
        if (flavour === undefined || clip.language !== flavour) {
          // A language's recording stays only where the chosen variant has none on this layer.
          const fallback =
            clip.language === language &&
            flavour !== undefined &&
            !audio.some((other) => other.language === flavour);
          return fallback ? [clip] : [];
        }
        return [{ ...clip, language }];
      });
    }
  }
  const {
    variants: _v,
    languageNames: _n,
    publishLanguages: _p,
    fileWords: _f,
    addedLanguages: _a,
    ...rest
  } = out.settings;
  out.settings = rest;
  walk(out);
  if (out.settings.fontFiles && Object.keys(out.settings.fontFiles).length === 0) {
    delete out.settings.fontFiles;
  }
  // The font files of languages the package leaves out stay out of it too.
  const keptFonts = new Set(Object.values(out.settings.fontFiles ?? {}).map((file) => file.asset));
  const droppedFonts = new Set(
    Object.values(course.settings.fontFiles ?? {})
      .map((file) => file.asset)
      .filter((asset) => !keptFonts.has(asset)),
  );
  if (droppedFonts.size) out.assets = out.assets.filter((asset) => !droppedFonts.has(asset.key));

  if (withAdded) {
    out.settings.packageLanguages = [...chosen].map(([language, id]) =>
      packageLanguage(course, language, id),
    );
    return out;
  }

  const [only, ...others] = [...chosen.keys()];
  if (only && others.length === 0 && isBaseLanguage(only)) out.settings.languages = only;
  const tags: Partial<Record<Language, string>> = {};
  for (const [language, id] of chosen) {
    if (!isBaseLanguage(language)) continue;
    const variant = variants.find((each) => each.id === id);
    if (variant) tags[language] = variant.tag;
    const name = names[id] ?? variant?.name;
    if (name) {
      out.settings.labels = {
        ...out.settings.labels,
        [language]: { ...out.settings.labels[language], languageName: name },
      };
      renameLanguageButtons(out, language, name);
    }
  }
  if (Object.keys(tags).length) out.settings.languageTags = tags;
  return out;
}

/** How a package plays a language: `language`, or its variant `id` in its place. */
function packageLanguage(course: Course, language: LanguageId, id: LanguageId): PackageLanguage {
  const settings = course.settings;
  const variant = courseVariants(course).find((each) => each.id === id);
  const own = addedLanguages(course).find((each) => each.id === language);
  const tag = variant?.tag ?? own?.tag ?? language;
  const fontFile = settings.fontFiles?.[language];
  if (own) {
    const name = settings.languageNames?.[id] ?? variant?.name ?? own.name;
    return {
      id: language,
      tag,
      name,
      slot: slotFor(own.direction),
      direction: own.direction,
      digits: own.digits,
      labels: own.labels,
      font: fontFile?.family ?? own.font ?? settings.fonts[slotFor(own.direction)],
    };
  }
  const base = language as Language;
  const name =
    settings.languageNames?.[id] ??
    variant?.name ??
    (settings.labels[base]?.languageName?.trim() || DEFAULT_PLAYER_LABELS[base].languageName);
  return {
    id: base,
    tag,
    name,
    slot: base,
    direction: settings.textDirection[base],
    digits: base === 'ar' ? settings.numerals : 'latn',
    labels: base,
    font: fontFile?.family ?? settings.fonts[base],
  };
}

/**
 * The slides without the buttons that choose a language the package doesn't offer, and their
 * triggers; the other buttons on each such layer spaced again, in rows (ADR 0053).
 */
function withoutOtherLanguageButtons(
  course: Course,
  chosen: ReadonlyMap<LanguageId, LanguageId>,
): Course['slides'] {
  const offered = (id: string) => chosen.has(id);
  const choosing = (layer: Course['slides'][number]['base']) =>
    new Map(
      layer.triggers.flatMap((trigger) => {
        if (trigger.event.type !== 'click' || trigger.event.target.kind !== 'object') return [];
        const action = trigger.actions.find((each) => each.type === 'changeLanguage');
        return action?.type === 'changeLanguage'
          ? [[trigger.event.target.objectId, action.language] as const]
          : [];
      }),
    );
  return course.slides.map((slide) => {
    const strip = (layer: Course['slides'][number]['base']) => {
      const buttons = choosing(layer);
      const gone = new Set([...buttons].filter(([, id]) => !offered(id)).map(([object]) => object));
      if (gone.size === 0) return layer;
      const objects = layer.objects.filter((object) => !gone.has(object.id));
      const kept = objects.filter((object) => buttons.has(object.id));
      const placed = placeChoiceButtons(
        kept.map((object) => resolveGeometry(object.geometry, 'en')),
        course.settings.stage.width,
      );
      const mirrored = kept.some((object) => object.geometry.ar?.x !== undefined);
      kept.forEach((object, index) => {
        const rect = placed[index];
        if (!rect) return;
        object.geometry = {
          ...object.geometry,
          base: rect,
          ...(mirrored
            ? {
                ar: {
                  ...object.geometry.ar,
                  x: course.settings.stage.width - rect.x - rect.width,
                  y: rect.y,
                },
              }
            : {}),
        };
      });
      return {
        ...layer,
        objects,
        triggers: layer.triggers.filter(
          (trigger) =>
            !(
              trigger.event.type === 'click' &&
              trigger.event.target.kind === 'object' &&
              gone.has(trigger.event.target.objectId)
            ),
        ),
      };
    };
    return { ...slide, base: strip(slide.base), layers: slide.layers.map(strip) };
  });
}

/**
 * The language choice slide's buttons in rows (user, 22 Dec 2026): each the size of the first,
 * as far apart as the first two (40 px when there is one), centred on the stage from the top
 * row down; a row that is full wraps onto the next instead of shrinking the buttons. Given and
 * returned in the order they are read: by row, then from the inline start.
 */
export function placeChoiceButtons(rects: readonly Rect[], stageWidth: number): Rect[] {
  const ordered = [...rects];
  const first = [...ordered].sort((a, b) => a.y - b.y || a.x - b.x)[0];
  if (!first) return [];
  const sameRow = ordered
    .filter((rect) => Math.abs(rect.y - first.y) < first.height / 2 && rect !== first)
    .sort((a, b) => a.x - b.x);
  const neighbour = sameRow.find((rect) => rect.x > first.x);
  const gap = neighbour ? Math.max(8, neighbour.x - (first.x + first.width)) : 40;
  const margin = 40;
  const perRow = Math.max(1, Math.floor((stageWidth - 2 * margin + gap) / (first.width + gap)));
  const rowGap = 24;
  return ordered.map((_, index) => {
    const row = Math.floor(index / perRow);
    const inRow = Math.min(perRow, ordered.length - row * perRow);
    const width = inRow * first.width + (inRow - 1) * gap;
    const start = Math.round((stageWidth - width) / 2);
    return {
      ...first,
      x: start + (index % perRow) * (first.width + gap),
      y: first.y + row * (first.height + rowGap),
    };
  });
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
