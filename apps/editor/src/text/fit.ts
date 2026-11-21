import {
  type Block,
  type Course,
  type CourseObject,
  type Language,
  type RichText,
  resolveGeometry,
  type Slide,
} from '@haoua/course-format';
import { addRevealLayer, type CourseDoc, toCourseJson } from '@haoua/schema';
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

/**
 * A text's pieces in reading order: each paragraph, and each item of a list (stage AC dry run:
 * counted as one block, a box's whole list moved and only its first paragraph stayed).
 */
interface Piece {
  blocks: Block[];
  list?: 'bulletList' | 'orderedList';
}

function piecesOf(rich: RichText): Piece[] {
  return rich.flatMap((block): Piece[] =>
    block.type === 'paragraph'
      ? [{ blocks: [block] }]
      : block.items.map((item) => ({ blocks: item, list: block.type })),
  );
}

/** Pieces back to rich text: neighbouring items of one kind of list make one list again. */
export function joinPieces(pieces: readonly Piece[]): RichText {
  const out: Block[] = [];
  for (const piece of pieces) {
    const last = out[out.length - 1];
    if (!piece.list) out.push(...piece.blocks);
    else if (last && last.type === piece.list) last.items.push(piece.blocks);
    else out.push({ type: piece.list, items: [piece.blocks] });
  }
  return out;
}

/** How many of the text's paragraphs and list items fit the box, in `language`. */
export function blocksThatFit(
  course: Course,
  slide: Slide,
  object: Boxed,
  language: Language,
  assetUrl: (key: string) => string,
): number {
  const pieces = piecesOf(object.content[language]);
  for (let count = pieces.length - 1; count >= 1; count--) {
    const tried = withObject(slide, object.id, (o) => ({
      ...o,
      content: { ...o.content, [language]: joinPieces(pieces.slice(0, count)) },
    }));
    if (!overflows(course, tried, object.id, [language], assetUrl)) return count;
  }
  return Math.min(1, pieces.length);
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
    const pieces = piecesOf(object.content[language]);
    const count = blocksThatFit(course, slide, object, language, assetUrl);
    keep[language] = joinPieces(pieces.slice(0, count));
    rest[language] = joinPieces(pieces.slice(count));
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

/** Where the reveal's buttons start, in 1280×720, and the gap kept above them. */
const BUTTON_ROW_Y = 584;
const ROW_GAP = 16;

/**
 * What doesn't fit goes onto a layer that a "More" button on the slide opens. A box that
 * reaches the button row ends above it, so the button doesn't sit on its text.
 */
export function moveRestToReveal(
  doc: CourseDoc,
  course: Course,
  slide: Slide,
  layerId: string,
  object: Boxed,
  languages: readonly Language[],
  assetUrl: (key: string) => string,
): void {
  const address = { slideId: slide.id, layerId, objectId: object.id };
  const limit = Math.round(((BUTTON_ROW_Y - ROW_GAP) * course.settings.stage.height) / 720);
  // The box's height in each language once it ends above the buttons (per-language places
  // keep their own).
  const heights = Object.fromEntries(
    (['base', ...languages] as const).map((variant) => {
      const rect =
        variant === 'base' ? object.geometry.base : resolveGeometry(object.geometry, variant);
      return [variant, rect.y + rect.height > limit ? Math.max(40, limit - rect.y) : null];
    }),
  ) as Record<'base' | Language, number | null>;
  const shorter: Boxed = {
    ...object,
    geometry: {
      ...object.geometry,
      base: { ...object.geometry.base, height: heights.base ?? object.geometry.base.height },
      ...Object.fromEntries(
        languages
          .filter((language) => object.geometry[language]?.height !== undefined)
          .map((language) => [
            language,
            { ...object.geometry[language], height: heights[language] ?? undefined },
          ]),
      ),
    },
  };
  const measured = withObject(slide, object.id, () => shorter);
  const { keep, rest } = split(course, measured, shorter, languages, assetUrl);
  doc.transact(() => {
    if (heights.base !== null) doc.setGeometry(address, { height: heights.base });
    for (const language of languages) {
      const own = object.geometry[language]?.height;
      const height = heights[language];
      if (own !== undefined && height !== null) doc.setGeometry(address, { height }, language);
      doc.setRichText(address, language, keep[language]);
    }
    addRevealLayer(doc, slide.id, {
      name: t('overflow.revealName'),
      button: { en: t('overflow.moreEnglish'), ar: t('overflow.moreArabic') },
      content: rest,
    });
  });
}

/**
 * Buttons whose label doesn't fit them, on `slideIds`, get the largest text size at which it
 * fits in every language (stage AC dry run: reveals made from a script, or built from an
 * outline, had Arabic headings running out of their buttons). Returns how many were shrunk.
 */
export function fitButtons(
  doc: CourseDoc,
  slideIds: readonly string[],
  languages: readonly Language[],
  assetUrl: (key: string) => string,
): number {
  let shrunk = 0;
  for (const slideId of slideIds) {
    const course = toCourseJson(doc.doc, { resolveDetails: false });
    const slide = course.slides.find((candidate) => candidate.id === slideId);
    if (!slide) continue;
    const seen = new Set<string>();
    for (const found of measureOverflows(course, languages, assetUrl, [slide])) {
      if (seen.has(found.objectId)) continue;
      seen.add(found.objectId);
      const layer = [slide.base, ...slide.layers].find((l) => l.id === found.layerId);
      const object = layer?.objects.find((o) => o.id === found.objectId);
      if (object?.type !== 'button') continue;
      const size = fittingSize(course, slide, object, languages, assetUrl);
      if (size === null) continue;
      doc.setStyle({ slideId, layerId: found.layerId, objectId: object.id }, { text: { size } });
      shrunk += 1;
    }
  }
  return shrunk;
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
