import {
  type DirectionOverride,
  type Geometry,
  isBaseLanguage,
  isLanguageId,
  LANGUAGES,
  type Language,
  type MediaRef,
  type Rect,
  type RichText,
} from '@haoua/course-format';
import * as Y from 'yjs';
import { plain } from './course-doc';
import { readRichText } from './rich-text';
import { getEntity, type YEntity } from './roots';
import { variantRich } from './variant-values';

const EMPTY_RECT: Rect = { x: 0, y: 0, width: 0, height: 0, rotation: 0 };
const DIRECTIONS: readonly DirectionOverride[] = ['auto', 'ltr', 'rtl'];

/** Plain readers for an object's per-language fields. Missing parts read as empty. */

export function readGeometry(object: YEntity): Geometry {
  const geometry = getEntity(object, 'geometry');
  const base = geometry?.get('base');
  const result: Geometry = { base: { ...EMPTY_RECT, ...(isObject(base) ? plain(base) : {}) } };
  for (const language of LANGUAGES) {
    const override = geometry?.get(language);
    if (isObject(override)) result[language] = plain(override) as Partial<Rect>;
  }
  return result;
}

/** An object's media reference: its file, or with `key` another one, such as a video's poster. */
export function readMedia(object: YEntity, key = 'media'): MediaRef {
  const media = getEntity(object, key);
  const base = media?.get('base');
  const result: MediaRef = { base: typeof base === 'string' ? base : null };
  for (const language of LANGUAGES) {
    const variant = media?.get(language);
    if (typeof variant === 'string') result[language] = variant;
  }
  // Stage AP: a dialect's or added language's own version, such as a video in Urdu.
  for (const [key, variant] of media?.entries() ?? []) {
    if (key !== 'base' && !isBaseLanguage(key) && isLanguageId(key) && typeof variant === 'string')
      (result as unknown as Record<string, string>)[key] = variant;
  }
  return result;
}

export function readContent(object: YEntity): Record<Language, RichText> {
  const content = getEntity(object, 'content');
  const read = (language: Language) => {
    const fragment = content?.get(language);
    return readRichText(fragment instanceof Y.XmlFragment ? fragment : undefined);
  };
  // Dialects (ADR 0053): a variant's own words, where it has them.
  return { en: read('en'), ar: read('ar'), ...variantRich(content) };
}

export function readTextDirection(object: YEntity): Partial<Record<Language, DirectionOverride>> {
  const map = getEntity(object, 'textDirection');
  const result: Partial<Record<Language, DirectionOverride>> = {};
  for (const language of LANGUAGES) {
    const direction = map?.get(language);
    if (DIRECTIONS.includes(direction as DirectionOverride)) {
      result[language] = direction as DirectionOverride;
    }
  }
  return result;
}

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}
