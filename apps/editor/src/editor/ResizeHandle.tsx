import {
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { cn } from '../lib/utils';
import { clampSize, type PanelName } from './panel-size';

interface ResizeHandleProps {
  panel: PanelName;
  /** The panel's edge it sits on: the end of the slide list, the start of the right panel,
   * the top of the bottom panel. */
  edge: 'start' | 'end' | 'top';
  size: number;
  /** The least the panel can be, such as the width its tabs need. */
  floor?: number | undefined;
  label: string;
  onResize(size: number): void;
  onReset(): void;
}

const STEP = 16;

/**
 * A panel's edge, dragged to resize it (Session 3 finding 7). A double-click puts the panel
 * back to its first size. From the keyboard it is a separator: Tab to it, then the arrow
 * keys (Shift for bigger steps), Home and End, and Enter to reset.
 */
export function ResizeHandle({
  panel,
  edge,
  size,
  floor = 0,
  label,
  onResize,
  onReset,
}: ResizeHandleProps) {
  const drag = useRef<{ from: number; size: number } | null>(null);
  const vertical = edge !== 'top';
  // Moving the pointer right or down grows the panel by this much per pixel.
  const sign = edge === 'end' ? 1 : -1;
  const least = clampSize(panel, 0, floor);
  const most = clampSize(panel, Number.POSITIVE_INFINITY, floor);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { from: vertical ? event.clientX : event.clientY, size };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start) return;
    const moved = (vertical ? event.clientX : event.clientY) - start.from;
    onResize(clampSize(panel, start.size + moved * sign, floor));
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? STEP * 4 : STEP;
    // The arrows move the edge itself, the way it is drawn.
    const moves: Record<string, number> = vertical
      ? { ArrowLeft: -step * sign, ArrowRight: step * sign }
      : { ArrowUp: step, ArrowDown: -step };
    let next: number | null = null;
    if (event.key in moves) next = size + (moves[event.key] ?? 0);
    else if (event.key === 'Home') next = least;
    else if (event.key === 'End') next = most;
    else if (event.key === 'Enter') {
      event.preventDefault();
      onReset();
      return;
    }
    if (next === null) return;
    event.preventDefault();
    onResize(clampSize(panel, next, floor));
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: an <hr> can't be focused or dragged; a focusable separator is the ARIA pattern for a splitter
    <div
      role="separator"
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      aria-label={label}
      aria-valuenow={size}
      aria-valuemin={least}
      aria-valuemax={most}
      tabIndex={0}
      title={label}
      data-resize={panel}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onReset}
      onKeyDown={onKeyDown}
      className={cn(
        'group absolute z-20 touch-none outline-none',
        vertical ? 'inset-y-0 w-2 cursor-col-resize' : 'inset-x-0 h-2 cursor-row-resize',
        edge === 'end' && '-end-1',
        edge === 'start' && '-start-1',
        edge === 'top' && '-top-1',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute bg-primary opacity-0 transition-opacity group-hover:opacity-60 group-focus-visible:opacity-100',
          vertical ? 'inset-y-0 start-[3px] w-0.5' : 'inset-x-0 top-[3px] h-0.5',
        )}
      />
    </div>
  );
}

/**
 * The width an element needs for its content, such as a row of tabs, plus `extra` (margins,
 * a border). Measured after every render and when fonts load or the window changes, so a
 * tab that appears, like Question on a quiz slide, widens the least the panel can be.
 */
export function useContentWidth(ref: RefObject<HTMLElement | null>, extra = 0): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const next = Math.ceil(element.scrollWidth + extra);
    if (next !== width) setWidth(next);
  });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setWidth(Math.ceil(element.scrollWidth + extra));
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    void document.fonts?.ready.then(measure);
    return () => observer.disconnect();
  }, [ref, extra]);
  return width;
}
