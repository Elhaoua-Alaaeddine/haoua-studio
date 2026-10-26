import type { PointerEvent as ReactPointerEvent } from 'react';

/**
 * Dragging a script segment onto the stage. It uses pointer events, not HTML drag and drop,
 * which the desktop app keeps for files dragged in from Explorer. A label follows the pointer;
 * letting go sends `haoua-segment-drop` with where, and the stage decides what it means.
 * The "Put on slide" button does the same from the keyboard.
 */
export const SEGMENT_DROP = 'haoua-segment-drop';

export interface SegmentDrop {
  segmentId: string;
  clientX: number;
  clientY: number;
}

/** Pointer travel before a press becomes a drag, so a click stays a click. */
const THRESHOLD = 6;

export function startSegmentDrag(
  event: ReactPointerEvent<HTMLElement>,
  segmentId: string,
  label: string,
): void {
  if (event.button !== 0) return;
  const start = { x: event.clientX, y: event.clientY };
  let ghost: HTMLDivElement | null = null;

  const move = (moved: PointerEvent) => {
    if (!ghost) {
      if (Math.hypot(moved.clientX - start.x, moved.clientY - start.y) < THRESHOLD) return;
      ghost = document.createElement('div');
      ghost.textContent = label;
      ghost.setAttribute('aria-hidden', 'true');
      ghost.className =
        'pointer-events-none fixed z-50 max-w-60 truncate rounded-md border bg-background px-2 py-1 text-sm shadow-md';
      document.body.append(ghost);
    }
    ghost.style.left = `${moved.clientX + 12}px`;
    ghost.style.top = `${moved.clientY + 12}px`;
  };
  const end = (ended: PointerEvent) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', cancel);
    if (!ghost) return;
    ghost.remove();
    window.dispatchEvent(
      new CustomEvent<SegmentDrop>(SEGMENT_DROP, {
        detail: { segmentId, clientX: ended.clientX, clientY: ended.clientY },
      }),
    );
  };
  const cancel = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', cancel);
    ghost?.remove();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', cancel);
}
