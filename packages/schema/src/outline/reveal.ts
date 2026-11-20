import { LANGUAGES, type Language, plainText } from '@haoua/course-format';
import type { CourseDoc } from '../course-doc';
import { OUTLINE_FORMAT, OUTLINE_VERSION } from './format';

/** The most reveals a slide's row of buttons holds, as the outline allows. */
export const MAX_REVEALS = 4;

/** Paragraphs of a segment's text in a language, without empty ones. */
function paragraphs(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

export type RevealOutline =
  | { outline: unknown; reveals: number }
  | { problem: 'notContent' | 'scenario' | 'noHeadings' | 'tooMany'; count?: number };

/**
 * "Make a reveal from this slide's script" (stage AC): a part of the script that is a heading
 * over its explanation, in both languages, becomes a button with the heading and a layer with
 * the explanation; the slide's other parts stay on the slide. It is written as an outline for
 * this one slide, so the outline's builder makes it (layers with their panel and Close, the
 * triggers, Next once every reveal is opened, narration heard on each layer, the Arabic
 * mirrored) and every text keeps its link to the script. The dry run found the same reveal
 * by hand took about 40 actions.
 */
export function revealOutline(course: CourseDoc, slideId: string): RevealOutline {
  const slide = course.slide(slideId);
  if (slide.get('kind') !== 'content') return { problem: 'notContent' };
  const segments = course.segments(slideId);
  if (segments.some((segment) => segment.kind === 'outcome')) return { problem: 'scenario' };
  const lines = (segment: (typeof segments)[number]) =>
    Object.fromEntries(
      LANGUAGES.map((language) => [language, paragraphs(plainText(segment.text[language]))]),
    ) as Record<Language, string[]>;
  // A heading: a short first line that isn't a sentence, over at least one more line, in both
  // languages. Scripts mark these as points or as text, so the shape decides, not the kind.
  const heading = (line: string) => line.length <= 70 && !/[.!?؟。:]$/.test(line);
  const headed = segments.filter((segment) => {
    if (segment.kind !== 'point' && segment.kind !== 'text') return false;
    const text = lines(segment);
    return LANGUAGES.every(
      (language) => text[language].length >= 2 && heading(text[language][0] ?? ''),
    );
  });
  if (headed.length === 0) return { problem: 'noHeadings' };
  if (headed.length > MAX_REVEALS) return { problem: 'tooMany', count: headed.length };

  const points = segments
    .filter((segment) => !headed.includes(segment))
    .flatMap((segment) => {
      const text = lines(segment);
      if (LANGUAGES.some((language) => text[language].length === 0)) return [];
      return [{ en: text.en.join('\n'), ar: text.ar.join('\n'), source: segment.code }];
    });
  const layers = headed.map((segment) => {
    const text = lines(segment);
    const [headingEn = '', ...restEn] = text.en;
    const [headingAr = '', ...restAr] = text.ar;
    // The explanation's paragraphs, paired when both languages have as many; else as one.
    const paired = restEn.length === restAr.length && restEn.length <= 6;
    const body = paired
      ? restEn.map((en, index) => ({ en, ar: restAr[index] ?? '', source: segment.code }))
      : [{ en: restEn.join('\n'), ar: restAr.join('\n'), source: segment.code }];
    return {
      name: headingEn.slice(0, 60),
      button: { en: headingEn, ar: headingAr, source: segment.code },
      points: body,
    };
  });
  return {
    reveals: layers.length,
    outline: {
      format: OUTLINE_FORMAT,
      version: OUTLINE_VERSION,
      slides: [
        {
          id: slideId,
          layout: 'titleAndBody',
          ...(points.length ? { points } : {}),
          narration: true,
          layers,
          next: { when: layers.map((layer) => ({ opened: layer.name })) },
        },
      ],
    },
  };
}
