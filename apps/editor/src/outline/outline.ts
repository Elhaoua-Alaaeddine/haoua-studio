import type { Course, IconGlyph } from '@haoua/course-format';
import {
  authoringGuide,
  type CourseDoc,
  type OutlineAssets,
  type OutlineContext,
  type OutlinePlan,
} from '@haoua/schema';
import { t } from '../i18n';
import { glyphFor, loadGlyphs, loadIconList } from '../icons/icons';
import { ILLUSTRATIONS, illustrationContent } from '../illustrations/library';
import { textMeasure } from './measure';

/**
 * The editor's side of course outlines (stage O, ADR 0016): what the validator may name (the
 * icon and illustration libraries) and what the builder draws them with.
 */
export async function outlineContext(course: CourseDoc): Promise<OutlineContext> {
  const icons = new Set((await loadIconList()).map(([name]) => name));
  return { course, icons, illustrations: new Set(ILLUSTRATIONS.map((entry) => entry.id)) };
}

/**
 * The icons and illustrations an outline names, ready to draw; with `measuring`, the text
 * measure its layouts size their points by (Session 3, ADR 0049).
 */
export async function outlineAssets(
  plan: OutlinePlan,
  measuring?: { current: Course; assetUrl: (key: string) => string },
): Promise<OutlineAssets> {
  const named = new Set(
    plan.slides.flatMap((slide) => slide.texts.flatMap((text) => (text.icon ? [text.icon] : []))),
  );
  const glyphs = new Map<string, IconGlyph>();
  if (named.size) {
    const regular = await loadGlyphs('regular');
    for (const name of named) {
      const glyph = glyphFor(name, 'regular', regular);
      if (glyph) glyphs.set(name, glyph);
    }
  }
  return {
    ...(measuring ? { measure: textMeasure(measuring.current, measuring.assetUrl) } : {}),
    glyph: (name) => glyphs.get(name) ?? null,
    illustration: (id) => {
      const entry = ILLUSTRATIONS.find((candidate) => candidate.id === id);
      return entry ? { ...illustrationContent(entry), name: t(entry.title) } : null;
    },
  };
}

/** The AI authoring guide, with this course's colours (the client profile's, never its name). */
export function guideFor(course: CourseDoc): string {
  return authoringGuide({
    palette: course.palette(),
    illustrations: ILLUSTRATIONS.map((entry) => ({
      id: entry.id,
      title: t(entry.title),
      ...(entry.use ? { use: t(entry.use) } : {}),
      placeholder: entry.placeholder,
    })),
  });
}
