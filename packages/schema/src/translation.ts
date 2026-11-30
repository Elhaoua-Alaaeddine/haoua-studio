import {
  type Course,
  type CourseObject,
  LANGUAGES,
  type Language,
  type LocalizedText,
  plainText,
  type RichText,
} from '@haoua/course-format';
import { BACKGROUND_ID } from './background';

/** What kind of content is missing in one language. */
export type GapField = 'courseTitle' | 'slideTitle' | 'text' | 'altText' | 'choice' | 'picture';

/**
 * Content one language has and the other doesn't yet: text typed in English only, alt text
 * written only in Arabic, an English-only picture. Empty in both languages is not a gap.
 */
export interface TranslationGap {
  field: GapField;
  /** The language that still needs it. */
  missing: Language;
  slideId?: string;
  objectId?: string;
  choiceId?: string;
  /** Phase 5: a table cell. */
  cellId?: string;
}

function other(language: Language): Language {
  return LANGUAGES.find((l) => l !== language) ?? language;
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

/** The languages that lack something the other language has. */
function lacking(has: (language: Language) => boolean): Language[] {
  return LANGUAGES.filter((language) => !has(language) && has(other(language)));
}

const filled = (text: LocalizedText) => (language: Language) => text[language].trim() !== '';

function objectGaps(object: CourseObject, slideId: string): TranslationGap[] {
  const at = { slideId, objectId: object.id };
  const gaps: TranslationGap[] = [];
  if (object.type === 'text' || object.type === 'shape' || object.type === 'button') {
    for (const missing of lacking((l) => richTextHasContent(object.content[l]))) {
      gaps.push({ field: 'text', missing, ...at });
    }
  }
  // Phase 5: a table cell with text in one language only.
  if (object.type === 'table') {
    for (const cell of object.rows.flatMap((row) => row.cells)) {
      for (const missing of lacking((l) => richTextHasContent(cell.content[l]))) {
        gaps.push({ field: 'text', missing, ...at, cellId: cell.id });
      }
    }
  }
  if (!object.decorative) {
    for (const missing of lacking(filled(object.altText))) {
      gaps.push({ field: 'altText', missing, ...at });
    }
  }
  if (object.type === 'image') {
    // A picture made for one language (decision 24): the other falls back to the shared one,
    // so only a picture with no shared version is missing in a language (stage AC: a logo with
    // an Arabic version was reported as missing its English one).
    for (const missing of lacking((l) => !!object.media[l] || !!object.media.base)) {
      gaps.push({ field: 'picture', missing, ...at });
    }
  }
  return gaps;
}

/** Every translation gap in the course, slide by slide, in course order. */
export function translationGaps(course: Course): TranslationGap[] {
  const gaps: TranslationGap[] = lacking(filled(course.title)).map((missing) => ({
    field: 'courseTitle',
    missing,
  }));
  for (const slide of course.slides) {
    for (const missing of lacking(filled(slide.title))) {
      gaps.push({ field: 'slideTitle', missing, slideId: slide.id });
    }
    for (const layer of [slide.base, ...slide.layers]) {
      for (const object of layer.objects) gaps.push(...objectGaps(object, slide.id));
    }
    for (const choice of [...(slide.question?.choices ?? []), ...(slide.question?.targets ?? [])]) {
      for (const missing of lacking(filled(choice.text))) {
        gaps.push({ field: 'choice', missing, slideId: slide.id, choiceId: choice.id });
      }
    }
  }
  // The course background's objects (stage Q), under its own ID.
  for (const object of course.background?.objects ?? []) {
    gaps.push(...objectGaps(object, BACKGROUND_ID));
  }
  return gaps;
}
