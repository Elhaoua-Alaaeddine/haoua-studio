import type { CourseObject, Language, MotionPath, Rect } from '@haoua/course-format';
import { pathIn, pathMirrored, pointOnPath } from '@haoua/player/render';
import { type PointerEvent, useState } from 'react';
import { t } from '../i18n';

type Shape = Pick<MotionPath, 'shape' | 'dx' | 'dy' | 'bend'>;

interface Dragging {
  pathId: string;
  handle: 'end' | 'bend';
  from: { x: number; y: number };
  /** The path as it runs in this language when the drag began. */
  shape: Shape;
}

/**
 * The selected object's motion paths on the stage (stage R, ADR 0022), in screen pixels: each
 * path from the object's middle, a dashed outline where it ends, a handle to drag the end and,
 * on an arc, one to drag its curve. In Arabic a mirrored path shows mirrored and is dragged as
 * it shows. The handles are for the mouse; the Motion paths group has the same as fields.
 */
export function PathOverlay({
  object,
  rect,
  language,
  scale,
  onChange,
}: {
  object: CourseObject;
  rect: Rect;
  language: Language;
  scale: number;
  onChange(pathId: string, patch: Pick<MotionPath, 'dx' | 'dy' | 'bend'>): void;
}) {
  const [dragging, setDragging] = useState<Dragging | null>(null);
  const [preview, setPreview] = useState<{ pathId: string; shape: Shape } | null>(null);
  const paths = object.paths ?? [];
  if (paths.length === 0) return null;
  const origin = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  const screen = (offset: { dx: number; dy: number }) => ({
    x: (origin.x + offset.dx) * scale,
    y: (origin.y + offset.dy) * scale,
  });

  const start = (
    event: PointerEvent<HTMLDivElement>,
    path: MotionPath,
    handle: Dragging['handle'],
  ) => {
    if (event.button !== 0) return;
    // The stage's own dragging (select, move) stays out of it.
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging({
      pathId: path.id,
      handle,
      from: { x: event.clientX, y: event.clientY },
      shape: pathIn(object, path, language),
    });
  };
  const moved = (event: PointerEvent<HTMLDivElement>): Shape | null => {
    if (!dragging) return null;
    const dx = (event.clientX - dragging.from.x) / scale;
    const dy = (event.clientY - dragging.from.y) / scale;
    const shape = dragging.shape;
    if (dragging.handle === 'end') return { ...shape, dx: shape.dx + dx, dy: shape.dy + dy };
    // The curve: how far the dragged middle is from the straight line, to the left of the way.
    const middle = pointOnPath(shape, 0.5);
    const length = Math.hypot(shape.dx, shape.dy) || 1;
    const normal = { x: shape.dy / length, y: -shape.dx / length };
    const at = { x: middle.dx + dx - shape.dx / 2, y: middle.dy + dy - shape.dy / 2 };
    return { ...shape, bend: at.x * normal.x + at.y * normal.y };
  };
  const finish = (event: PointerEvent<HTMLDivElement>) => {
    const shape = moved(event);
    const path = paths.find((candidate) => candidate.id === dragging?.pathId);
    setDragging(null);
    setPreview(null);
    if (!shape || !path) return;
    // Stored as the English layout has it: undo the mirroring a mirrored path shows with.
    const flip = pathMirrored(object, path, language);
    onChange(path.id, {
      dx: Math.round(flip ? -shape.dx : shape.dx),
      dy: Math.round(shape.dy),
      bend: path.shape === 'arc' ? Math.round(flip ? -shape.bend : shape.bend) : 0,
    });
  };

  return (
    <>
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 size-full overflow-visible"
      >
        {paths.map((path) => {
          const shape =
            preview?.pathId === path.id ? preview.shape : pathIn(object, path, language);
          const points = Array.from({ length: 25 }, (_, index) =>
            screen(pointOnPath(shape, index / 24)),
          );
          const end = screen(pointOnPath(shape, 1));
          return (
            <g key={path.id} data-path={path.id}>
              <polyline
                points={points.map((point) => `${point.x},${point.y}`).join(' ')}
                fill="none"
                stroke="#16a34a"
                strokeWidth={2}
                strokeDasharray="6 4"
              />
              <rect
                x={end.x - (rect.width * scale) / 2}
                y={end.y - (rect.height * scale) / 2}
                width={rect.width * scale}
                height={rect.height * scale}
                fill="none"
                stroke="#16a34a"
                strokeOpacity={0.6}
                strokeDasharray="3 3"
              />
              <circle cx={points[0]?.x} cy={points[0]?.y} r={4} fill="#16a34a" />
            </g>
          );
        })}
      </svg>
      {paths.map((path) => {
        const shape = preview?.pathId === path.id ? preview.shape : pathIn(object, path, language);
        const end = screen(pointOnPath(shape, 1));
        const middle = screen(pointOnPath(shape, 0.5));
        const handlers = (handle: Dragging['handle']) => ({
          onPointerDown: (event: PointerEvent<HTMLDivElement>) => start(event, path, handle),
          onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
            const next = moved(event);
            if (next && dragging?.pathId === path.id) setPreview({ pathId: path.id, shape: next });
          },
          onPointerUp: finish,
          onPointerCancel: () => {
            setDragging(null);
            setPreview(null);
          },
        });
        return (
          <div key={path.id}>
            <div
              data-path-end={path.id}
              title={t('paths.endHandle', { name: path.name })}
              className="absolute size-3 -translate-x-1/2 -translate-y-1/2 cursor-move rounded-full border-2 border-white bg-red-600 shadow"
              style={{ left: end.x, top: end.y }}
              {...handlers('end')}
            />
            {path.shape === 'arc' && (
              <div
                data-path-bend={path.id}
                title={t('paths.bendHandle', { name: path.name })}
                className="absolute size-3 -translate-x-1/2 -translate-y-1/2 cursor-move rounded-sm border-2 border-white bg-green-600 shadow"
                style={{ left: middle.x, top: middle.y }}
                {...handlers('bend')}
              />
            )}
          </div>
        );
      })}
    </>
  );
}
