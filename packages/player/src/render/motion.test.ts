import type { IconObject, IllustrationObject, Motion } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { objectCommon } from '../test-course';
import { applyPoseAt, clearPose } from './animation';
import { MOTION_REST, motionPoseAt } from './motion';
import { renderObject } from './objects';

const motion = (preset: Motion['preset'], loop = true): Motion => ({
  preset,
  durationMs: 1000,
  delayMs: 200,
  loop,
});

function icon(extra: Partial<IconObject> = {}): IconObject {
  return {
    ...objectCommon('icon'),
    type: 'icon',
    glyph: {
      name: 'lock',
      weight: 'regular',
      drawing: { viewBox: [0, 0, 256, 256], nodes: [{ tag: 'path', attrs: { d: 'M0 0 H256' } }] },
    },
    colour: '#1E40AF',
    motion: null,
    swapTo: null,
    ...extra,
  };
}

function illustration(): IllustrationObject {
  return {
    ...objectCommon('picture'),
    type: 'illustration',
    altText: { en: 'An idea', ar: 'فكرة' },
    illustration: {
      id: 'placeholder-idea',
      placeholder: true,
      drawing: {
        viewBox: [0, 0, 800, 600],
        nodes: [
          {
            tag: 'g',
            part: 'rays',
            attrs: {},
            children: [
              {
                tag: 'path',
                attrs: { d: 'M0 0 L10 10', fill: 'none', stroke: '#B91C1C', onclick: 'x' } as never,
              },
            ],
          },
          { tag: 'script' as never, attrs: {} },
        ],
      },
    },
    parts: [{ name: 'rays', pivot: [400, 480], motion: motion('drawOn', false) }],
  };
}

const context = {
  language: 'en' as const,
  numerals: 'latn' as const,
  textDirection: 'ltr' as const,
  font: 'Raleway',
  assetUrl: (key: string) => key,
  variable: () => undefined,
};
const pose = { stage: { width: 1280, height: 720 }, language: 'en' as const, rtl: false };

describe('motion', () => {
  it('waits for its delay, then sways, pulses, floats and spins in cycles', () => {
    expect(motionPoseAt(motion('sway'), 100, 256, false)).toEqual(MOTION_REST);
    expect(motionPoseAt(motion('sway'), 450, 256, false).rotate).toBeCloseTo(10);
    expect(motionPoseAt(motion('sway'), 1450, 256, false).rotate).toBeCloseTo(10);
    expect(motionPoseAt(motion('pulse'), 700, 256, false).scale).toBeCloseTo(1.12);
    expect(motionPoseAt(motion('float'), 700, 256, false).dy).toBeCloseTo(-0.06 * 256);
    expect(motionPoseAt(motion('spin'), 450, 256, false).rotate).toBeCloseTo(90);
    // A blink stays open, then closes at the end of each cycle.
    expect(motionPoseAt(motion('blink'), 700, 256, false).squash).toBe(1);
    expect(motionPoseAt(motion('blink'), 1150, 256, false).squash).toBeCloseTo(0.1);
  });

  it('runs once when it doesn’t loop, then rests', () => {
    expect(motionPoseAt(motion('sway', false), 5000, 256, false).rotate).toBeCloseTo(0);
    expect(motionPoseAt(motion('drawOn', false), 0, 256, false).draw).toBe(0);
    expect(motionPoseAt(motion('drawOn', false), 700, 256, false).draw).toBeCloseTo(0.5);
    expect(motionPoseAt(motion('drawOn', false), 5000, 256, false).draw).toBe(1);
    const swap = motionPoseAt(motion('swap', false), 700, 256, false);
    expect(swap.swap).toBeCloseTo(0.5);
    expect(swap.scale).toBeLessThan(1);
  });

  it('never moves under reduced motion: drawn at once, and a swap changes halfway', () => {
    for (const preset of ['sway', 'pulse', 'float', 'spin', 'blink', 'drawOn'] as const) {
      expect(motionPoseAt(motion(preset), 650, 256, true)).toEqual(MOTION_REST);
    }
    expect(motionPoseAt(motion('swap', false), 650, 256, true).swap).toBe(0);
    expect(motionPoseAt(motion('swap', false), 750, 256, true)).toEqual({
      ...MOTION_REST,
      swap: 1,
    });
  });
});

describe('icons and illustrations', () => {
  it('draw an icon in its colour as a picture with its alt text', () => {
    const element = renderObject(icon({ altText: { en: 'Locked', ar: 'مقفل' } }), {
      ...context,
      language: 'ar',
    });
    expect(element.classList.contains('haoua-icon')).toBe(true);
    expect(element.style.color).toMatch(/^#1e40af$/i);
    expect(element.getAttribute('role')).toBe('img');
    expect(element.getAttribute('aria-label')).toBe('مقفل');
    expect(element.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 256 256');
    expect(element.querySelector('.haoua-motion path')?.getAttribute('d')).toBe('M0 0 H256');
  });

  it('hide a decorative one from screen readers', () => {
    const element = renderObject(icon({ decorative: true }), context);
    expect(element.getAttribute('aria-hidden')).toBe('true');
  });

  it('keep a swap’s second icon waiting, transparent', () => {
    const second = icon().glyph;
    const element = renderObject(
      icon({ motion: motion('swap', false), swapTo: { ...second, name: 'lock-open' } }),
      context,
    );
    expect(element.querySelector<SVGElement>('.haoua-glyph-swap')?.style.opacity).toBe('0');
  });

  it('build only the allowed shapes and attributes, and mark the parts', () => {
    const element = renderObject(illustration(), context);
    expect(element.querySelector('script')).toBeNull();
    const path = element.querySelector('[data-part="rays"] path');
    expect(path?.getAttribute('onclick')).toBeNull();
    expect(path?.getAttribute('data-draw')).toBe('stroke');
    expect(path?.getAttribute('data-trace')).toBe('#B91C1C');
  });

  it('show the playhead’s motion, and take it off again', () => {
    const object = illustration();
    const element = renderObject(object, context);
    const rays = element.querySelector<SVGElement>('[data-part="rays"]');
    const path = element.querySelector<SVGElement>('[data-part="rays"] path');
    // 200 ms delay, then half of a 1 s draw-on.
    applyPoseAt(element, object, 700, { ...pose, reducedMotion: false });
    expect(rays?.style.transformOrigin).toBe('400px 480px');
    expect(path?.getAttribute('pathLength')).toBe('1');
    expect(Number(path?.style.strokeDashoffset)).toBeGreaterThan(0);
    applyPoseAt(element, object, 5000, { ...pose, reducedMotion: false });
    expect(Number(path?.style.strokeDashoffset)).toBe(0);
    clearPose(element, object, 'en');
    expect(path?.getAttribute('pathLength')).toBeNull();
    expect(path?.style.strokeDashoffset).toBe('');
  });
});
