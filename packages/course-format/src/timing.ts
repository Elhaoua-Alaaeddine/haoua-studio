import type { CourseObject, Layer, Slide } from './types';
import { fallbackLanguage, type LanguageId } from './variants';

/**
 * Timing tied to recordings (stage N, ADR 0020), worked out for one language. The player and
 * the editor's timeline both use these, so each language's timeline follows its own audio.
 */

/** When a segment is heard on the layer's timeline in `language`, or null without a clip. */
export function segmentStartMs(layer: Layer, code: string, language: LanguageId): number | null {
  for (const clip of layer.audio ?? []) {
    if (clip.language !== language) continue;
    const segment = clip.segments.find((candidate) => candidate.code === code);
    if (segment) return clip.startMs + segment.atMs;
  }
  return null;
}

/** The segment being heard at `atMs` in `language`: the last one started by then. */
export function segmentAt(layer: Layer, atMs: number, language: LanguageId): string | null {
  let found: { code: string; at: number } | null = null;
  for (const clip of layer.audio ?? []) {
    if (clip.language !== language) continue;
    for (const segment of clip.segments) {
      const at = clip.startMs + segment.atMs;
      if (at <= atMs && (!found || at >= found.at)) found = { code: segment.code, at };
    }
  }
  return found?.code ?? null;
}

/**
 * The object as it plays in `language`: started with its segment, ending as long after as it
 * did, and its points, when they enter by segment, each delayed until its segment is heard.
 */
export function resolveObjectTiming(
  object: CourseObject,
  layer: Layer,
  language: LanguageId,
): CourseObject {
  let timeline = object.timeline;
  const tied = object.startsWith;
  const heard = tied ? segmentStartMs(layer, tied.segment, language) : null;
  if (tied && heard !== null) {
    const startMs = Math.max(0, heard + tied.offsetMs);
    const { endMs } = object.timeline;
    timeline = {
      startMs,
      endMs: endMs === null ? null : startMs + Math.max(0, endMs - object.timeline.startMs),
    };
  }
  const animations = object.animations.map((spec) => {
    const parts = spec.byParagraph;
    if (spec.kind !== 'entrance' || !parts?.bySegment) return spec;
    // A dialect's points enter with its parent's parts, an added language's with its own
    // (ADR 0053).
    const segments = parts.segments as
      | Partial<Record<LanguageId, Array<string | null>>>
      | undefined;
    const codes = segments?.[fallbackLanguage(language) ?? language] ?? [];
    const delaysMs: number[] = [];
    codes.forEach((code, index) => {
      const at = code ? segmentStartMs(layer, code, language) : null;
      const previous = delaysMs[index - 1];
      delaysMs.push(
        at !== null
          ? Math.max(0, at - timeline.startMs)
          : previous === undefined
            ? 0
            : previous + parts.stepMs,
      );
    });
    return { ...spec, byParagraph: { ...parts, delaysMs } };
  });
  return { ...object, timeline, animations };
}

/** How long a layer's timeline runs in `language`: long enough for its audio and objects. */
export function timelineDurationMs(layer: Layer, storedMs: number, language: LanguageId): number {
  let end = storedMs;
  for (const clip of layer.audio ?? []) {
    if (clip.language === language) end = Math.max(end, clip.startMs + clip.durationMs);
  }
  for (const object of layer.objects) {
    const { endMs } = resolveObjectTiming(object, layer, language).timeline;
    if (endMs !== null) end = Math.max(end, endMs);
  }
  return end;
}

/** The layer with every object's timing, and its own length, for `language`. */
export function resolveLayerTiming(layer: Layer, language: LanguageId, storedMs?: number): Layer {
  const durationMs = timelineDurationMs(layer, storedMs ?? layer.durationMs ?? 5000, language);
  return {
    ...layer,
    durationMs,
    objects: layer.objects.map((object) => resolveObjectTiming(object, layer, language)),
  };
}

/** The slide as it plays in `language`: its base layer and every layer resolved. */
export function resolveSlideTiming(slide: Slide, language: LanguageId): Slide {
  const base = resolveLayerTiming(slide.base, language, slide.durationMs);
  return {
    ...slide,
    durationMs: base.durationMs ?? slide.durationMs,
    base,
    layers: slide.layers.map((layer) => resolveLayerTiming(layer, language)),
  };
}
