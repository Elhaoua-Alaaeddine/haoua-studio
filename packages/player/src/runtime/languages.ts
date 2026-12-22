import {
  type Course,
  courseLanguages,
  type Language,
  type Layer,
  languageTag,
  type PackageLanguage,
  type Slide,
} from '@haoua/course-format';
import { label } from '../chrome/labels';
import { numberingFor } from '../render/format';

/** A slide whose buttons choose the learner's language (ADR 0014). */
export function isLanguageChoiceSlide(slide: Slide): boolean {
  return slide.base.triggers.some((trigger) =>
    trigger.actions.some((action) => action.type === 'changeLanguage'),
  );
}

/**
 * The course as the package plays it: a button that would switch to a language the package
 * doesn't offer isn't there (decision 59, ADR 0053). A package with one language skips the
 * language choice slide (user, 22 Dec 2026) and starts in that language; a package with all
 * the languages its buttons choose is returned as it is.
 */
export function forCourseLanguages(course: Course): Course {
  const offered = offeredLanguages(course);
  const allowed = new Set(offered.map((language) => language.id));
  const only = offered.length === 1 ? offered[0] : undefined;
  const strip = (layer: Layer): Layer => {
    // Objects a click on which switches to a language the package doesn't offer.
    const switching = new Set(
      layer.triggers.flatMap((trigger) =>
        trigger.event.type === 'click' &&
        trigger.event.target.kind === 'object' &&
        trigger.actions.some(
          (action) => action.type === 'changeLanguage' && !allowed.has(action.language),
        )
          ? [trigger.event.target.objectId]
          : [],
      ),
    );
    if (switching.size === 0) return layer;
    return {
      ...layer,
      objects: layer.objects.filter((object) => !switching.has(object.id)),
      triggers: layer.triggers.filter(
        (trigger) =>
          !(
            trigger.event.type === 'click' &&
            trigger.event.target.kind === 'object' &&
            switching.has(trigger.event.target.objectId)
          ),
      ),
    };
  };
  const switchesAway = course.slides.some((slide) =>
    [slide.base, ...slide.layers].some((layer) =>
      layer.triggers.some((trigger) =>
        trigger.actions.some(
          (action) => action.type === 'changeLanguage' && !allowed.has(action.language),
        ),
      ),
    ),
  );
  if (!only && !switchesAway) return course;
  const kept = only
    ? course.slides.filter((slide) => !isLanguageChoiceSlide(slide) || course.slides.length === 1)
    : course.slides;
  const slides = kept.map(
    (slide): Slide => ({ ...slide, base: strip(slide.base), layers: slide.layers.map(strip) }),
  );
  return {
    ...course,
    slides,
    settings: only ? { ...course.settings, defaultLanguage: only.slot } : course.settings,
  };
}

/**
 * The languages a package offers, as the player plays them (ADR 0053): its `packageLanguages`,
 * or English and Arabic (or the one the course is in) as before, from the course's settings.
 */
export function offeredLanguages(course: Course): PackageLanguage[] {
  if (course.settings.packageLanguages?.length) return course.settings.packageLanguages;
  return courseLanguages(course).map((language) => ({
    id: language,
    tag: languageTag(course, language),
    name: label(course, language, 'languageName'),
    slot: language,
    direction: course.settings.textDirection[language],
    digits: numberingFor(language, course.settings.numerals),
    labels: language,
    font: course.settings.fonts[language],
  }));
}

/**
 * The state in language `id`: the layout it plays in, and the language itself when it is an
 * added one. Unchanged for a language the package doesn't offer.
 */
export function inLanguage<T extends { language: Language; languageId?: string }>(
  course: Course,
  state: T,
  id: string,
): T {
  const language = offeredLanguages(course).find((each) => each.id === id);
  if (!language) return state;
  const { languageId: _old, ...rest } = state;
  return (
    language.id === language.slot
      ? { ...rest, language: language.slot }
      : { ...rest, language: language.slot, languageId: language.id }
  ) as T;
}

/** The language a state is in: an added language's id, or English or Arabic. */
export function languageIdOf(state: { language: Language; languageId?: string }): string {
  return state.languageId ?? state.language;
}

/**
 * The offered language a learner's language tag means (`ur-PK`, `ar-AE`, `eng`): the same tag,
 * else the same language, else none.
 */
export function matchOffered(course: Course, preference: string | null): string | null {
  if (!preference) return null;
  const code = preference.trim().toLowerCase().replace(/_/g, '-');
  const aliases: Record<string, string> = { ara: 'ar', arabic: 'ar', eng: 'en', english: 'en' };
  const wanted = aliases[code] ?? code;
  const offered = offeredLanguages(course);
  const exact = offered.find((each) => each.tag.toLowerCase() === wanted || each.id === wanted);
  if (exact) return exact.id;
  const primary = wanted.split('-')[0];
  const same = offered.find(
    (each) => each.id === primary || each.tag.toLowerCase().split('-')[0] === primary,
  );
  return same?.id ?? null;
}
