import type { Course, CourseObject, Language, RichText, Slide } from '@haoua/course-format';
import { addRevealLayer, type CourseDoc } from '@haoua/schema';
import { t } from '../i18n';
import { measureOverflows } from './overflow';

/**
 * One-click fixes for text that doesn't fit its box (stage AC): shrink it until it fits, or
 * move what doesn't fit to a click-to-reveal or to a new slide after this one. Each fits every
 * language the course is in, since the two languages' texts differ in length.
 */

type Boxed = Extract<CourseObject, { type: 'text' | 'shape' | 'button' }>;

function withObject(slide: Slide, objectId: string, change: (object: Boxed) => Boxed): Slide {
  const layers = [slide.base, ...slide.layers].map((layer) => ({
    ...layer,
    objects: layer.objects.map((object) =>
      object.id === objectId && 'content' in object ? change(object as Boxed) : object,
    ),
  }));
  return { ...slide, base: layers[0] as Slide['base'], layers: layers.slice(1) };
}

function overflows(
  course: Course,
  slide: Slide,
  objectId: string,
  languages: readonly Language[],
  assetUrl: (key: string) => string,
): boolean {
  return measureOverflows(course, languages, assetUrl, [slide]).some(
    (found) => found.objectId === objectId,
  );
}

/** The largest text size, down to 12, at which the box's text fits in every language. */
export function fittingSize(
  course: Course,
  slide: Slide,
  object: Boxed,
  languages: readonly Language[],
  assetUrl: (key: string) => string,
): number | null {
  for (let size = object.style.text.size - 1; size >= 12; size--) {
    const tried = withObject(slide, object.id, (o) => ({
      ...o,
      style: { ...o.style, text: { ...o.style.text, size } },
    }));
    if (!overflows(course, tried, object.id, languages, assetUrl)) return size;
  }
  return null;
}

/** How many of the text's top-level paragraphs and lists fit the box, in `language`. */
export function blocksThatFit(
  course: Course,
  slide: Slide,
  object: Boxed,
  language: Language,
  assetUrl: (key: string) => string,
): number {
  const blocks = object.content[language];
  for (let count = blocks.length - 1; count >= 1; count--) {
    const tried = withObject(slide, object.id, (o) => ({
      ...o,
      content: { ...o.content, [language]: blocks.slice(0, count) },
    }));
    if (!overflows(course, tried, object.id, [language], assetUrl)) return count;
  }
  return Math.min(1, blocks.length);
}

/** What stays in the box and what moves, per language. */
function split(
  course: Course,
  slide: Slide,
  object: Boxed,
  languages: readonly Language[],
  assetUrl: (key: string) => string,
): { keep: Record<Language, RichText>; rest: Record<Language, RichText> } {
  const keep = { ...object.content };
  const rest = { en: [], ar: [] } as Record<Language, RichText>;
  for (const language of languages) {
    const count = blocksThatFit(course, slide, object, language, assetUrl);
    keep[language] = object.content[language].slice(0, count);
    rest[language] = object.content[language].slice(count);
  }
  return { keep, rest };
}

export function shrinkToFit(
  doc: CourseDoc,
  course: Course,
  slide: Slide,
  layerId: string,
  object: Boxed,
  languages: readonly Language[],
  assetUrl: (key: string) => string,
): number | null {
  const size = fittingSize(course, slide, object, languages, assetUrl);
  if (size !== null) {
    doc.setStyle({ slideId: slide.id, layerId, objectId: object.id }, { text: { size } });
  }
  return size;
}

/** What doesn't fit goes onto a layer that a "More" button on the slide opens. */
export function moveRestToReveal(
  doc: CourseDoc,
  course: Course,
  slide: Slide,
  layerId: string,
  object: Boxed,
  languages: readonly Language[],
  assetUrl: (key: string) => string,
): void {
  const { keep, rest } = split(course, slide, object, languages, assetUrl);
  doc.transact(() => {
    for (const language of languages) {
      doc.setRichText(
        { slideId: slide.id, layerId, objectId: object.id },
        language,
        keep[language],
      );
    }
    addRevealLayer(doc, slide.id, {
      name: t('overflow.revealName'),
      button: { en: t('overflow.moreEnglish'), ar: t('overflow.moreArabic') },
      content: rest,
    });
  });
}

/** What doesn't fit goes to the same box on a copy of the slide, right after it. */
export function moveRestToNewSlide(
  doc: CourseDoc,
  course: Course,
  slide: Slide,
  layerId: string,
  object: Boxed,
  languages: readonly Language[],
  assetUrl: (key: string) => string,
): string {
  const { keep, rest } = split(course, slide, object, languages, assetUrl);
  return doc.transact(() => {
    const copy = doc.duplicateSlide(slide.id);
    // The same box on the copy: the same place in the same layer.
    const layers = [slide.base, ...slide.layers];
    const layerIndex = layers.findIndex((layer) => layer.id === layerId);
    const objectIndex = layers[layerIndex]?.objects.findIndex((o) => o.id === object.id) ?? -1;
    const copyLayers = [doc.baseLayerId(copy), ...doc.layerIds(copy)];
    const copyLayer = copyLayers[layerIndex] as string;
    const copyObject = doc.objectIds(copy, copyLayer)[objectIndex] as string;
    for (const language of languages) {
      doc.setRichText(
        { slideId: slide.id, layerId, objectId: object.id },
        language,
        keep[language],
      );
      doc.setRichText(
        { slideId: copy, layerId: copyLayer, objectId: copyObject },
        language,
        rest[language],
      );
    }
    return copy;
  });
}
