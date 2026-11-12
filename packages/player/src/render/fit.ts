export interface Size {
  width: number;
  height: number;
}

export interface Fit {
  scale: number;
  /** Offsets that center the scaled stage, leaving equal bars on both sides. */
  x: number;
  y: number;
}

/**
 * Scales the fixed-size stage to fit the available area, keeping its aspect ratio.
 *
 * With `keepScale` the stage keeps that scale instead: zoomed in (stage X), it stays the size
 * that fitted before the zoom, larger than what is available now. It is centred where it
 * still fits, and starts at the top left, to scroll, where it doesn't.
 */
export function fitStage(available: Size, stage: Size, keepScale?: number): Fit {
  if (available.width <= 0 || available.height <= 0 || stage.width <= 0 || stage.height <= 0) {
    return { scale: 1, x: 0, y: 0 };
  }
  const scale =
    keepScale && keepScale > 0
      ? keepScale
      : Math.min(available.width / stage.width, available.height / stage.height);
  return {
    scale,
    x: Math.max(0, (available.width - stage.width * scale) / 2),
    y: Math.max(0, (available.height - stage.height * scale) / 2),
  };
}
