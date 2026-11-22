import type { RichText } from '@haoua/course-format';
import type { CourseDoc, Outline } from '@haoua/schema';

/** A script part's text as paragraphs, one per line. */
function paragraphs(text: string): RichText {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => ({
      type: 'paragraph' as const,
      content: [{ type: 'text' as const, text: line }],
    }));
}

/**
 * A new project's slides from an AI app's outline (stage P): one slide per content slide that
 * carries its "script", with that script's parts and the slide's title. Returns the outline
 * with each slide's "id" set to its new slide, ready for the usual check and review, and how
 * many slides were left out for having no script. Questions and results aren't made this way.
 */
export function seedFromOutline(
  course: CourseDoc,
  outline: Outline,
): { outline: Outline; skipped: number } {
  let skipped = 0;
  const slides = course.transact(() =>
    outline.slides.flatMap((slide) => {
      const script = Array.isArray(slide.script) ? slide.script : [];
      if ((slide.kind ?? 'content') !== 'content' || script.length === 0) {
        skipped += 1;
        return [];
      }
      const title = slide.slideTitle ?? slide.title;
      const id = course.addSlide(
        title ? { title: { en: title.en ?? '', ar: title.ar ?? '' } } : {},
      );
      for (const part of script) {
        course.addSegment(id, {
          text: { en: paragraphs(part.en ?? ''), ar: paragraphs(part.ar ?? '') },
        });
      }
      return [{ ...slide, id }];
    }),
  );
  return { outline: { ...outline, slides }, skipped };
}
