import {
  addedLanguages,
  type Course,
  type CourseSettings,
  courseVariants,
  isBaseLanguage,
  isLanguageId,
  LANGUAGES,
  type Language,
  type LanguageVariant,
  ownValue,
  VARIANT_TAG,
  variantIdOf,
} from '@haoua/course-format';
import type { Issue } from './check';
import type { CourseDoc } from './course-doc';
import type { YEntity } from './roots';

/**
 * Dialects (ADR 0053): the course's variants, the names learners see, the words in audio file
 * names and the languages last chosen to publish, kept in the course settings. A course without
 * any of them has none of these fields, so it exports exactly as before.
 */

function readVariant(value: unknown): LanguageVariant | null {
  if (!value || typeof value !== 'object') return null;
  const { id, parent, tag, name, fileWord } = value as Record<string, unknown>;
  // A dialect of English, Arabic or an added language (ADR 0053).
  if (
    typeof id !== 'string' ||
    !isLanguageId(parent) ||
    typeof tag !== 'string' ||
    typeof name !== 'string'
  ) {
    return null;
  }
  return {
    id,
    parent,
    tag,
    name,
    fileWord: typeof fileWord === 'string' ? fileWord : '',
  };
}

const stringRecord = (value: unknown): Record<string, string> =>
  value && typeof value === 'object'
    ? Object.fromEntries(
        Object.entries(value).filter(
          (entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1] !== '',
        ),
      )
    : {};

/** The dialect settings a course has; none of the fields when it has none. */
export function readVariantSettings(
  settings: YEntity,
): Pick<CourseSettings, 'variants' | 'languageNames' | 'fileWords' | 'publishLanguages'> {
  const stored = settings.get('variants');
  const variants = (Array.isArray(stored) ? (stored as unknown[]) : [])
    .map(readVariant)
    .filter((variant: LanguageVariant | null): variant is LanguageVariant => variant !== null);
  const names = stringRecord(settings.get('languageNames'));
  const words = stringRecord(settings.get('fileWords'));
  const fileWords = Object.fromEntries(
    Object.entries(words).filter(([key]) => isBaseLanguage(key)),
  ) as Partial<Record<Language, string>>;
  const publish = settings.get('publishLanguages');
  return {
    ...(variants.length ? { variants } : {}),
    ...(Object.keys(names).length ? { languageNames: names } : {}),
    ...(Object.keys(fileWords).length ? { fileWords } : {}),
    ...(Array.isArray(publish) && publish.length
      ? { publishLanguages: publish.filter((id): id is string => typeof id === 'string') }
      : {}),
  };
}

/** Why a new variant can't be made as asked, in words; null when it can. */
export function variantProblem(
  existing: readonly LanguageVariant[],
  variant: { parent: string; tag: string; name: string },
  /** The name of the language it varies, for an added language (ADR 0053). */
  parentName?: string,
): string | null {
  const tag = variant.tag.trim();
  if (!variant.name.trim()) return 'Give the language a name, such as "Emirati Arabic".';
  if (!VARIANT_TAG.test(tag)) {
    return `Give a language code such as ${variant.parent}-AE.\n\nThe language, a hyphen, then the region.`;
  }
  if (!variantIdOf(tag).startsWith(`${variant.parent}-`)) {
    const name =
      parentName ??
      (variant.parent === 'ar' ? 'Arabic' : variant.parent === 'en' ? 'English' : variant.parent);
    return `A language based on ${name} needs a code starting "${variant.parent}-".\n\nSuch as ${variant.parent}-AE. For any other code, choose None under Based on.`;
  }
  if (existing.some((other) => other.id === variantIdOf(tag))) {
    return `The course already has a language with the code ${tag}.`;
  }
  return null;
}

/** The languages a course publishes by default: its own, without variants. */
export function defaultPublishLanguages(settings: CourseSettings): string[] {
  const set = settings.languages;
  return set === 'en' || set === 'ar' ? [set] : [...LANGUAGES];
}

/**
 * Dialects (ADR 0053), before publishing: for each dialect chosen, the slides where its parent
 * language has a recording and it has none (the parent's plays there), and the slides whose
 * dialect recordings show its parent's words as captions, which may not match what is said.
 * Neither stops Publish.
 */
export function dialectIssues(course: Course, chosen: readonly string[]): Issue[] {
  const issues: Issue[] = [];
  for (const variant of courseVariants(course)) {
    if (!chosen.includes(variant.id)) continue;
    for (const slide of course.slides) {
      const clips = [slide.base, ...slide.layers].flatMap((layer) => layer.audio ?? []);
      const mine = clips.filter((clip) => clip.language === variant.id);
      if (mine.length === 0 && clips.some((clip) => clip.language === variant.parent)) {
        issues.push({
          severity: 'warning',
          code: 'dialectRecordingMissing',
          slideId: slide.id,
          detail: variant.name,
        });
      }
    }
  }
  // Stage AP: a dialect's own video with sound but its language's captions.
  for (const variant of courseVariants(course)) {
    if (!chosen.includes(variant.id)) continue;
    for (const slide of course.slides) {
      for (const layer of [slide.base, ...slide.layers]) {
        for (const object of layer.objects) {
          if (object.type !== 'video' || object.muted) continue;
          const ownFile = ownValue<string>(object.media, variant.id);
          const ownCaptions = ownValue<unknown[]>(object.captions, variant.id);
          if (ownFile && !(Array.isArray(ownCaptions) && ownCaptions.length > 0)) {
            issues.push({
              severity: 'warning',
              code: 'dialectVideoCaptionsFromParent',
              slideId: slide.id,
              layerId: layer.id,
              objectId: object.id,
              detail: variant.name,
            });
          }
        }
      }
    }
  }
  // Added languages: a slide where another language has a recording and it has none, so
  // nothing plays there in it.
  for (const language of addedLanguages(course)) {
    if (!chosen.includes(language.id)) continue;
    for (const slide of course.slides) {
      const clips = [slide.base, ...slide.layers].flatMap((layer) => layer.audio ?? []);
      if (
        !clips.some((clip) => clip.language === language.id) &&
        clips.some((clip) => clip.language !== language.id)
      ) {
        issues.push({
          severity: 'warning',
          code: 'languageRecordingMissing',
          slideId: slide.id,
          detail: language.name,
        });
      }
    }
  }
  return issues;
}

/**
 * The slides where a dialect's recordings show its parent's words as captions: a part they
 * cover has no words of its own in the dialect, and the captions weren't edited.
 */
export function dialectCaptionIssues(course: CourseDoc, chosen: readonly string[]): Issue[] {
  const issues: Issue[] = [];
  for (const variant of course.variants()) {
    if (!chosen.includes(variant.id)) continue;
    for (const slideId of course.slideIds()) {
      const segments = course.segments(slideId);
      const fromParent = course
        .clips(slideId)
        .filter((clip) => clip.language === variant.id && !clip.captions)
        .some((clip) =>
          clip.codes.some((code) => {
            const segment = segments.find((each) => each.code === code);
            return segment !== undefined && ownValue(segment.text, variant.id) === undefined;
          }),
        );
      if (fromParent) {
        issues.push({
          severity: 'warning',
          code: 'dialectCaptionsFromParent',
          slideId,
          detail: variant.name,
        });
      }
    }
  }
  return issues;
}
