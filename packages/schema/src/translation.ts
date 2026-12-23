import {
  type Course,
  type CourseObject,
  hasEveryLanguageText,
  isBaseLanguage,
  LANGUAGES,
  type LanguageId,
  languageButtons,
  plainText,
  type RichText,
} from '@haoua/course-format';
import { BACKGROUND_ID } from './background';

/** What kind of content is missing in one language. */
export type GapField = 'courseTitle' | 'slideTitle' | 'text' | 'altText' | 'choice' | 'picture';

/**
 * Content one language has and the other doesn't yet: text typed in English only, alt text
 * written only in Arabic, an English-only picture. Empty in both languages is not a gap. In a
 * package with an added language (ADR 0053), each language it offers that lacks what another
 * one has: an added language never borrows another's words.
 */
export interface TranslationGap {
  field: GapField;
  /** The language that still needs it. */
  missing: LanguageId;
  slideId?: string;
  objectId?: string;
  choiceId?: string;
  /** Phase 5: a table cell. */
  cellId?: string;
}

/** Rich text with anything in it: words, or a variable shown as its value. */
export function richTextHasContent(rich: RichText): boolean {
  const hasVariable = (blocks: RichText): boolean =>
    blocks.some((block) =>
      block.type === 'paragraph'
        ? block.content.some((inline) => inline.type === 'variable')
        : block.items.some(hasVariable),
    );
  return plainText(rich).trim() !== '' || hasVariable(rich);
}

/** The languages checked: those a package offers (ADR 0053), else English and Arabic. */
function checkedLanguages(course: Course): LanguageId[] {
  return course.settings.packageLanguages?.map((language) => language.id) ?? [...LANGUAGES];
}

/** A language's value of a per-language record, an added language's included. */
function valueIn<T>(record: object, language: LanguageId): T | undefined {
  return (record as Record<string, T | undefined>)[language];
}

/** The languages that lack something another of them has. */
function lacking(
  languages: readonly LanguageId[],
  has: (language: LanguageId) => boolean,
): LanguageId[] {
  return languages.filter(
    (language) => !has(language) && languages.some((other) => other !== language && has(other)),
  );
}

const filled = (text: object) => (language: LanguageId) =>
  (valueIn<string>(text, language) ?? '').trim() !== '';

const hasRich = (content: object) => (language: LanguageId) =>
  richTextHasContent(valueIn<RichText>(content, language) ?? []);

/**
 * `chooses`: the language the object chooses when clicked, on a language choice slide. Its words
 * are that language's name for learners, which an added language without words of its own shows
 * (ADR 0057), so adding a language asks for none there.
 */
function objectGaps(
  object: CourseObject,
  slideId: string,
  languages: readonly LanguageId[],
  chooses?: LanguageId,
): TranslationGap[] {
  const at = { slideId, objectId: object.id };
  const gaps: TranslationGap[] = [];
  if (object.type === 'text' || object.type === 'shape' || object.type === 'button') {
    const own = hasRich(object.content);
    const named = (language: LanguageId) =>
      own(language) || (chooses !== undefined && !isBaseLanguage(language) && own(chooses));
    for (const missing of lacking(languages, named)) {
      gaps.push({ field: 'text', missing, ...at });
    }
  }
  // Phase 5: a table cell with text in one language only.
  if (object.type === 'table') {
    for (const cell of object.rows.flatMap((row) => row.cells)) {
      for (const missing of lacking(languages, hasRich(cell.content))) {
        gaps.push({ field: 'text', missing, ...at, cellId: cell.id });
      }
    }
  }
  if (!object.decorative) {
    for (const missing of lacking(languages, filled(object.altText))) {
      gaps.push({ field: 'altText', missing, ...at });
    }
  }
  if (object.type === 'image') {
    // A picture made for one language (decision 24): the other falls back to the shared one,
    // so only a picture with no shared version is missing in a language (stage AC: a logo with
    // an Arabic version was reported as missing its English one). An added language shows its
    // layout's picture where it has none of its own.
    const media = object.media as unknown as Record<string, string | undefined>;
    for (const missing of lacking(
      languages.filter(isBaseLanguage),
      (l) => !!media[l] || !!media.base,
    )) {
      gaps.push({ field: 'picture', missing, ...at });
    }
  }
  return gaps;
}

/**
 * Every translation gap in the course, slide by slide, in course order. `languages`: the ones to
 * compare, such as the editor's English, Arabic and added languages (stage AP); else those a
 * package offers, else English and Arabic.
 */
export function translationGaps(
  course: Course,
  languages: readonly LanguageId[] = checkedLanguages(course),
): TranslationGap[] {
  const gaps: TranslationGap[] = lacking(languages, filled(course.title)).map((missing) => ({
    field: 'courseTitle',
    missing,
  }));
  for (const slide of course.slides) {
    // A slide whose title is shown in every language (ADR 0059) is named, in an added language,
    // by its line there, which is asked for once, as that text's.
    const named = hasEveryLanguageText(slide);
    for (const missing of lacking(languages, filled(slide.title))) {
      if (named && !isBaseLanguage(missing)) continue;
      gaps.push({ field: 'slideTitle', missing, slideId: slide.id });
    }
    const buttons = languageButtons(slide);
    for (const layer of [slide.base, ...slide.layers]) {
      for (const object of layer.objects) {
        gaps.push(...objectGaps(object, slide.id, languages, buttons.get(object.id)));
      }
    }
    for (const choice of [...(slide.question?.choices ?? []), ...(slide.question?.targets ?? [])]) {
      for (const missing of lacking(languages, filled(choice.text))) {
        gaps.push({ field: 'choice', missing, slideId: slide.id, choiceId: choice.id });
      }
    }
  }
  // The course background's objects (stage Q), under its own ID.
  for (const object of course.background?.objects ?? []) {
    gaps.push(...objectGaps(object, BACKGROUND_ID, languages));
  }
  return gaps;
}
