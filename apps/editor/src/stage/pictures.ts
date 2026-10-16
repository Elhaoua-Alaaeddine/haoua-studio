import type { CropRect } from '@haoua/course-format';
import type { Box, Point } from './geometry';

export interface Size {
  width: number;
  height: number;
}

/** A new picture fills at most this share of the stage, so it never arrives oversized. */
const MAX_SHARE = 0.8;

/** Pictures without a size of their own (some SVGs) arrive at this size. */
export const FALLBACK_SIZE: Size = { width: 400, height: 300 };

/**
 * Where a new picture goes: at its own size, shrunk to fit 80% of the stage with its
 * proportions kept, centred on `at` (or on the stage), and moved fully onto the stage.
 */
export function placePicture(natural: Size, stage: Size, at?: Point): Box {
  const source = natural.width > 0 && natural.height > 0 ? natural : FALLBACK_SIZE;
  const scale = Math.min(
    1,
    (stage.width * MAX_SHARE) / source.width,
    (stage.height * MAX_SHARE) / source.height,
  );
  const width = Math.round(source.width * scale);
  const height = Math.round(source.height * scale);
  const centre = at ?? { x: stage.width / 2, y: stage.height / 2 };
  const clamp = (value: number, size: number, limit: number) =>
    Math.round(Math.min(Math.max(value - size / 2, 0), limit - size));
  return {
    x: clamp(centre.x, width, stage.width),
    y: clamp(centre.y, height, stage.height),
    width,
    height,
  };
}

const WHOLE: CropRect = { x: 0, y: 0, width: 1, height: 1 };

/** The whole picture behind a (possibly cropped) frame, in stage pixels. */
export function fullPicture(frame: Box, crop: CropRect | null): Box {
  const { x, y, width, height } = crop ?? WHOLE;
  const fullWidth = frame.width / width;
  const fullHeight = frame.height / height;
  return {
    x: frame.x - x * fullWidth,
    y: frame.y - y * fullHeight,
    width: fullWidth,
    height: fullHeight,
  };
}

/**
 * The frame and crop that show `window` of the full picture `full`. The window is kept
 * inside the picture. Showing (almost) all of it removes the crop.
 */
export function cropTo(full: Box, window: Box): { frame: Box; crop: CropRect | null } {
  const left = Math.max(full.x, window.x);
  const top = Math.max(full.y, window.y);
  const right = Math.min(full.x + full.width, window.x + window.width);
  const bottom = Math.min(full.y + full.height, window.y + window.height);
  const frame = { x: left, y: top, width: right - left, height: bottom - top };
  const crop: CropRect = {
    x: (left - full.x) / full.width,
    y: (top - full.y) / full.height,
    width: frame.width / full.width,
    height: frame.height / full.height,
  };
  const whole = crop.x < 0.001 && crop.y < 0.001 && crop.width > 0.999 && crop.height > 0.999;
  return { frame, crop: whole ? null : crop };
}

const PICTURE_TYPES = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg']);

/** True for the picture files Haoua can import (the store checks again). */
export function isPicture(path: string): boolean {
  const match = /\.([^.\\/]+)$/.exec(path);
  return !!match?.[1] && PICTURE_TYPES.has(match[1].toLowerCase());
}

/** A picture's own size, as the webview decodes it. Zero when it has none (some SVGs). */
export function measurePicture(url: string): Promise<Size> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => resolve({ width: 0, height: 0 });
    image.src = url;
  });
}
