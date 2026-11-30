import { LANGUAGES, type LocalizedText } from '@haoua/course-format';
import type { Detail } from './details';

/**
 * Whom learners contact when something in a course doesn't work for them: the company detail
 * `AccessibilityContact`, which the accessibility statement in the player's menu names (ADR 0042,
 * 30 Nov). A client profile can carry it; Publish asks for it when it is missing.
 */
export const ACCESSIBILITY_CONTACT_DETAIL = 'AccessibilityContact';

/** The contact in each language, or null when the course has none. */
export function accessibilityContact(details: readonly Detail[]): LocalizedText | null {
  const detail = details.find(
    (candidate) => candidate.name.toLowerCase() === ACCESSIBILITY_CONTACT_DETAIL.toLowerCase(),
  );
  if (!detail) return null;
  const en = detail.value.en.trim() || detail.value.ar.trim();
  const ar = detail.value.ar.trim() || detail.value.en.trim();
  return en || ar ? { en, ar } : null;
}

/** Whether every language of the course has a contact to name. */
export function hasAccessibilityContact(details: readonly Detail[]): boolean {
  const contact = accessibilityContact(details);
  return !!contact && LANGUAGES.every((language) => contact[language] !== '');
}
