import { describe, expect, it } from 'vitest';
import { cropTo, fullPicture, isPicture, placePicture } from './pictures';

const stage = { width: 1280, height: 720 };

describe('placing a new picture', () => {
  it('keeps a small picture at its own size, in the middle of the stage', () => {
    expect(placePicture({ width: 400, height: 200 }, stage)).toEqual({
      x: 440,
      y: 260,
      width: 400,
      height: 200,
    });
  });

  it('shrinks a large picture to 80% of the stage, keeping its proportions', () => {
    const box = placePicture({ width: 4000, height: 3000 }, stage);
    expect(box.height).toBe(576);
    expect(box.width).toBe(768);
  });

  it('centres a dropped picture on the drop point, but keeps it on the stage', () => {
    expect(placePicture({ width: 200, height: 100 }, stage, { x: 300, y: 300 })).toMatchObject({
      x: 200,
      y: 250,
    });
    expect(placePicture({ width: 200, height: 100 }, stage, { x: 1270, y: 5 })).toMatchObject({
      x: 1080,
      y: 0,
    });
  });

  it('gives a picture without its own size a usable one', () => {
    expect(placePicture({ width: 0, height: 0 }, stage)).toMatchObject({ width: 400, height: 300 });
  });
});

describe('cropping', () => {
  it('finds the whole picture behind a cropped frame', () => {
    const frame = { x: 100, y: 100, width: 200, height: 100 };
    expect(fullPicture(frame, { x: 0.25, y: 0, width: 0.5, height: 1 })).toEqual({
      x: 0,
      y: 100,
      width: 400,
      height: 100,
    });
    expect(fullPicture(frame, null)).toEqual(frame);
  });

  it('turns a window on the picture into a frame and crop, kept inside the picture', () => {
    const full = { x: 0, y: 0, width: 400, height: 200 };
    expect(cropTo(full, { x: 100, y: 50, width: 200, height: 100 })).toEqual({
      frame: { x: 100, y: 50, width: 200, height: 100 },
      crop: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
    });
    expect(cropTo(full, { x: -50, y: -10, width: 500, height: 300 })).toEqual({
      frame: full,
      crop: null,
    });
  });
});

describe('picture files', () => {
  it('are the types the store accepts', () => {
    expect(isPicture('C:\\Pictures\\Logo.SVG')).toBe(true);
    expect(isPicture('D:/shots/screen.jpeg')).toBe(true);
    expect(isPicture('notes.txt')).toBe(false);
    expect(isPicture('README')).toBe(false);
  });
});
