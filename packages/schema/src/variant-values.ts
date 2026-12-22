import {
  isBaseLanguage,
  isEmptyValue,
  LANGUAGE_TAG,
  LANGUAGES,
  type LanguageId,
  type RichText,
} from '@haoua/course-format';
import * as Y from 'yjs';
import { readRichText, writeRichText } from './rich-text';

/**
 * Dialects (ADR 0053): a variant's own values sit in the same per-language maps as English and
 * Arabic, under its id, only where the author gave its own. Emptying one removes it, so the
 * variant uses its parent's again. English and Arabic are written as always.
 */

/** A short text in a language: English and Arabic as before; a variant's, or removed when empty. */
export function setLocalizedValue(map: Y.Map<unknown>, language: LanguageId, value: string): void {
  if (isBaseLanguage(language)) map.set(language, value);
  else if (value.trim() === '') map.delete(language);
  else map.set(language, value);
}

/**
 * Rich text in a language. English and Arabic have their fragment already; a variant's is made
 * when it first gets words, and removed when it has none.
 */
export function setRichValue(
  map: Y.Map<unknown>,
  language: LanguageId,
  rich: RichText,
  missing: string,
): void {
  if (!isBaseLanguage(language) && isEmptyValue(rich)) {
    map.delete(language);
    return;
  }
  let fragment = map.get(language);
  if (!(fragment instanceof Y.XmlFragment)) {
    if (isBaseLanguage(language)) throw new Error(missing);
    fragment = new Y.XmlFragment();
    map.set(language, fragment);
  }
  writeRichText(fragment as Y.XmlFragment, rich);
}

const isVariantKey = (key: string) => !(LANGUAGES as readonly string[]).includes(key);

/** The variants' own short texts in a map: those with words, by variant id. */
export function variantStrings(map: Y.Map<unknown> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of map?.entries() ?? []) {
    if (isVariantKey(key) && typeof value === 'string' && value.trim() !== '') out[key] = value;
  }
  return out;
}

/** The variants' own rich texts in a map: those with words, by variant id. */
export function variantRich(map: Y.Map<unknown> | undefined): Record<string, RichText> {
  const out: Record<string, RichText> = {};
  for (const [key, value] of map?.entries() ?? []) {
    if (!isVariantKey(key) || !(value instanceof Y.XmlFragment)) continue;
    const rich = readRichText(value);
    if (!isEmptyValue(rich)) out[key] = rich;
  }
  return out;
}

/**
 * A per-language map: its keys are all language ids (or `base`, for geometry and pictures).
 * An entity's own fields never are, so a language whose code is a field's name (Indonesian is
 * `id`) leaves them alone (ADR 0053).
 */
function isPerLanguage(map: Y.Map<unknown>): boolean {
  let any = false;
  for (const key of map.keys()) {
    if (key !== 'base' && !LANGUAGE_TAG.test(key)) return false;
    any = true;
  }
  return any;
}

/**
 * Removes a variant's or added language's own values everywhere under `entity`, in the
 * per-language maps only.
 */
export function removeVariantValues(entity: Y.AbstractType<unknown>, id: string): void {
  if (entity instanceof Y.Map) {
    if (entity.has(id) && isVariantKey(id) && isPerLanguage(entity)) entity.delete(id);
    for (const value of entity.values()) {
      if (value instanceof Y.AbstractType) removeVariantValues(value, id);
    }
  } else if (entity instanceof Y.Array) {
    for (const value of entity.toArray()) {
      if (value instanceof Y.AbstractType) removeVariantValues(value, id);
    }
  }
}
