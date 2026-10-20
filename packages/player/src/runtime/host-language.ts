/**
 * The language of the page hosting the course: the `lang` of the top-most page above it that
 * the course may read (same origin). An LMS that knows the learner's language usually sets
 * it there, even when it doesn't pass it to the course (Moodle doesn't). Pages of another
 * origin can't be read: the search stops there, quietly, so other LMSs are unaffected.
 *
 * The course's own page never counts: its `lang` is the package template's, not the learner's.
 */
export function hostPageLanguage(start: Window): string | null {
  let found: string | null = null;
  let current = start;
  for (let depth = 0; depth < 10; depth++) {
    try {
      const parent = current.parent;
      if (!parent || parent === current) break;
      const lang = parent.document.documentElement.lang.trim();
      if (lang) found = lang;
      current = parent;
    } catch {
      break; // Another origin: nothing above it can be read either.
    }
  }
  return found;
}
