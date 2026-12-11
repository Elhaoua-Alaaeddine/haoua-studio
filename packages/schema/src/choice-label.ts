import type { Language } from '@haoua/course-format';

/**
 * A choice's label (Session 3, ADR 0048): the letter or number a script writes before each
 * choice, "A. ", "b) ", "(C) ", "1. ", "أ- ", "(ب) ", "١) ". Choices are shown without it, so
 * they can be shuffled and the player's own order holds. What is left is still a passage of
 * the script, so the verbatim rule holds.
 */
const LATIN = '[A-Ha-h]';
const ARABIC = '(?:هـ|[أابجدهوزح])';
const DIGITS = '(?:[0-9]{1,2}|[٠-٩]{1,2})';
const SEPARATOR = '[.)\\-–:]';

const LABELS: Record<Language, RegExp> = {
  // A Latin letter or a number needs a space after its mark, so "A-list" and "1.5" stay.
  en: new RegExp(
    `^\\s*(?:\\(\\s*(?:${LATIN}|${DIGITS})\\s*\\)\\s*|(?:${LATIN}|${DIGITS})\\s?${SEPARATOR}\\s+)`,
  ),
  // Arabic scripts write "أ-قبول" as often as "أ- قبول"; digits still need the space.
  ar: new RegExp(
    `^\\s*(?:\\(\\s*(?:${ARABIC}|${DIGITS}|${LATIN})\\s*\\)\\s*|${ARABIC}\\s*${SEPARATOR}\\s*|(?:${DIGITS}|${LATIN})\\s?${SEPARATOR}\\s+)`,
  ),
};

/** How many characters the choice's label takes at its start; 0 when it has none. */
export function choiceLabelLength(text: string, language: Language): number {
  const match = LABELS[language].exec(text);
  // A label alone is a choice's words, not a label.
  if (!match || match[0].length >= text.trimEnd().length) return 0;
  return match[0].length;
}

/** The choice without its label. */
export function withoutChoiceLabel(text: string, language: Language): string {
  return text.slice(choiceLabelLength(text, language));
}
