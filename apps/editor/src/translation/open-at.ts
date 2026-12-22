import type { LanguageId } from '@haoua/course-format';
import type { TranslationField } from '@haoua/schema';

/** A row of the translation table: what the check's Fix link for a missing language opens. */
export interface TranslationTarget {
  field: TranslationField;
  slideId?: string;
  objectId?: string;
  choiceId?: string;
  /** Phase 5: a table cell. */
  cellId?: string;
  /** The language still to write. */
  language?: LanguageId;
}

const listeners = new Set<(target: TranslationTarget) => void>();

/**
 * Opens the translation table at a row (stage AC, decision 59): a text missing in one language
 * blocks Publish, and its Fix link goes straight to where it is translated.
 */
export function openTranslationTable(target: TranslationTarget): void {
  for (const listener of listeners) listener(target);
}

export function onOpenTranslationTable(listener: (target: TranslationTarget) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** True when the row is the one the target names. */
export function isTarget(
  row: { field: string; slideId?: string; objectId?: string; choiceId?: string; cellId?: string },
  target: TranslationTarget,
): boolean {
  return (
    row.field === target.field &&
    (row.slideId ?? null) === (target.slideId ?? null) &&
    (row.objectId ?? null) === (target.objectId ?? null) &&
    (row.choiceId ?? null) === (target.choiceId ?? null) &&
    (row.cellId ?? null) === (target.cellId ?? null)
  );
}
