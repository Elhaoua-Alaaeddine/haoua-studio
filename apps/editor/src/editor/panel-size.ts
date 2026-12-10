import { useCallback, useEffect, useState } from 'react';

/**
 * The editor's three resizable panels (Session 3 finding 7): the slide list, the panel on
 * the right and the bottom panel. Each size is a number of CSS pixels, remembered on this
 * computer, not in the project: the same course is edited on screens of every size.
 */
export type PanelName = 'slides' | 'side' | 'bottom';

export interface PanelLimits {
  /** The size it opens at, and goes back to on a double-click. */
  initial: number;
  min: number;
  max: number;
}

export const PANEL_LIMITS: Record<PanelName, PanelLimits> = {
  slides: { initial: 224, min: 160, max: 480 },
  side: { initial: 320, min: 240, max: 640 },
  bottom: { initial: 224, min: 120, max: 560 },
};

const KEY = (name: PanelName) => `haoua.panel.${name}`;

/** A size kept within its limits; a floor (such as the width its tabs need) raises the least. */
export function clampSize(name: PanelName, size: number, floor = 0): number {
  const { min, max } = PANEL_LIMITS[name];
  const least = Math.max(min, floor);
  return Math.round(Math.min(Math.max(size, least), Math.max(max, least)));
}

/** What was remembered, if it reads as a size; anything else is the initial size. */
export function readSize(name: PanelName, stored: string | null): number {
  const value = stored === null ? Number.NaN : Number(stored);
  return Number.isFinite(value) ? clampSize(name, value) : PANEL_LIMITS[name].initial;
}

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** A panel's size, its setter (remembered) and its reset to the initial size (forgotten). */
export function usePanelSize(name: PanelName): [number, (size: number) => void, () => void] {
  const [size, setSize] = useState(() => readSize(name, storage()?.getItem(KEY(name)) ?? null));
  const set = useCallback(
    (next: number) => {
      const value = clampSize(name, next);
      setSize(value);
      storage()?.setItem(KEY(name), String(value));
    },
    [name],
  );
  const reset = useCallback(() => {
    setSize(PANEL_LIMITS[name].initial);
    storage()?.removeItem(KEY(name));
  }, [name]);
  return [size, set, reset];
}

/** Of the window, the most each panel may take, so dragging never squeezes the stage away. */
export const WINDOW_SHARE: Record<PanelName, number> = { slides: 0.3, side: 0.45, bottom: 0.55 };

/** The window's size in CSS pixels, kept up to date. */
export function useWindowSize(): { width: number; height: number } {
  const [size, setSize] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }));
  useEffect(() => {
    const update = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return size;
}

/**
 * The size a panel is drawn at: what the author chose, within the window's share for it,
 * and never less than its floor (the width its tabs need), which wins over the share.
 */
export function shownSize(name: PanelName, chosen: number, windowSize: number, floor = 0): number {
  const share = Math.round(windowSize * WINDOW_SHARE[name]);
  return Math.max(floor, Math.min(chosen, Math.max(share, PANEL_LIMITS[name].min)));
}
