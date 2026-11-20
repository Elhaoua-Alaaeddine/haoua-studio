import {
  type Course,
  courseLanguages,
  type Language,
  type Layer,
  type Slide,
} from '@haoua/course-format';

/**
 * A one-language course (decision 59, ADR 0034) never offers the other language: the learner
 * is always in the course's language, and a button that would switch to the other one (the
 * language choice slide's) isn't there.
 */
export function playableLanguage(
  course: Course,
  wanted: Language | undefined,
): Language | undefined {
  const languages = courseLanguages(course);
  if (languages.length === 1) return languages[0];
  return wanted;
}

/** The course as a one-language course plays it; a bilingual course is returned as it is. */
export function forCourseLanguages(course: Course): Course {
  const languages = courseLanguages(course);
  if (languages.length > 1) return course;
  const allowed = new Set<Language>(languages);
  const strip = (layer: Layer): Layer => {
    // Objects a click on which switches to a language the course isn't in.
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
  const slides = course.slides.map(
    (slide): Slide => ({ ...slide, base: strip(slide.base), layers: slide.layers.map(strip) }),
  );
  const language = languages[0] as Language;
  return { ...course, slides, settings: { ...course.settings, defaultLanguage: language } };
}
