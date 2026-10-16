import type { Course, Language, Slide } from '@haoua/course-format';
import { renderSlide } from '@haoua/player/render';
import { useEffect, useMemo, useRef } from 'react';
import { editorRenderContext } from '../editor/render-context';

interface SlideThumbnailProps {
  course: Course;
  slide: Slide;
  language: Language;
  width: number;
  assetUrl(key: string): string;
}

/**
 * A slide as learners first see it (base layer only), drawn by the player's renderers and
 * scaled down. It is a picture: nothing in it can be focused or clicked.
 */
export function SlideThumbnail({ course, slide, language, width, assetUrl }: SlideThumbnailProps) {
  const host = useRef<HTMLDivElement>(null);
  const { stage } = course.settings;
  const scale = width / stage.width;
  // Redraw only when something the drawing depends on changed.
  const drawing = useMemo(
    () => JSON.stringify([slide, course.settings, course.variables, language]),
    [slide, course.settings, course.variables, language],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: `drawing` stands for its inputs
  useEffect(() => {
    if (!host.current) return;
    const view = renderSlide(slide, editorRenderContext(course, language, assetUrl, slide));
    host.current.replaceChildren(view.element);
  }, [drawing, assetUrl]);

  return (
    <div
      className="relative overflow-hidden rounded-sm border bg-white"
      style={{ width, height: stage.height * scale }}
      aria-hidden="true"
    >
      <div
        ref={host}
        inert
        dir="ltr"
        className="absolute top-0 left-0 origin-top-left"
        style={{ width: stage.width, height: stage.height, transform: `scale(${scale})` }}
      />
    </div>
  );
}
