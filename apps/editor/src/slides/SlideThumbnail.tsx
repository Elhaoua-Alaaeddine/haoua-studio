import type { Course, Language, Slide } from '@haoua/course-format';
import { renderSlide } from '@haoua/player/render';
import { BACKGROUND_ID } from '@haoua/schema';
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
 * A slide as learners first see it (base layer and the course background), drawn by the player's renderers and
 * scaled down. It is a picture: nothing in it can be focused or clicked.
 */
export function SlideThumbnail({ course, slide, language, width, assetUrl }: SlideThumbnailProps) {
  const host = useRef<HTMLDivElement>(null);
  const { stage } = course.settings;
  const scale = width / stage.width;
  // Redraw only when something the drawing depends on changed.
  const drawing = useMemo(
    () => JSON.stringify([slide, course.settings, course.variables, course.background, language]),
    [slide, course.settings, course.variables, course.background, language],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: `drawing` stands for its inputs
  useEffect(() => {
    if (!host.current) return;
    // The course background behind the slide, as learners see it (stage Q).
    const view = renderSlide(
      slide,
      editorRenderContext(course, language, assetUrl, slide),
      slide.id === BACKGROUND_ID ? undefined : course.background,
    );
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
