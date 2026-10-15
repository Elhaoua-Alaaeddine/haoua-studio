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

/** Scales the fixed-size stage to fit the available area, keeping its aspect ratio. */
export function fitStage(available: Size, stage: Size): Fit {
  if (available.width <= 0 || available.height <= 0 || stage.width <= 0 || stage.height <= 0) {
    return { scale: 1, x: 0, y: 0 };
  }
  const scale = Math.min(available.width / stage.width, available.height / stage.height);
  return {
    scale,
    x: (available.width - stage.width * scale) / 2,
    y: (available.height - stage.height * scale) / 2,
  };
}
