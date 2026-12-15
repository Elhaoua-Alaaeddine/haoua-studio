import { type Caption, clipCaptions, plainText } from '@haoua/course-format';
import type { ClipSource, StoredClip } from './clips';
import { clipSegmentStarts, segmentText } from './clips';
import type { CourseDoc } from './course-doc';
import type { Segment } from './script';

/**
 * Pauses in recordings, and cutting a recording into parts (Session 3 on 0.8.6, ADR 0052).
 * FFmpeg's silencedetect finds each voiceover's pauses when it is converted; they are kept with
 * its file as `[from, to]` in milliseconds. A script part's start snaps to the middle of the
 * nearest pause, and a recording can be cut there into parts, each a clip of the same file
 * played from its own point, so the file never changes.
 */

/** A pause in a recording: from and to, in milliseconds from the start of its file. */
export type Pause = readonly [number, number];

/** How far a script part's start may move to reach a pause. */
export const SNAP_MS = 1500;
/** How far a cut at the playhead may move to reach a pause. */
export const CUT_SNAP_MS = 500;
/** Split at pauses offers every pause at least this long when the recording has one part. */
export const LONG_PAUSE_MS = 600;

const middle = (pause: Pause) => Math.round((pause[0] + pause[1]) / 2);

/**
 * The pauses inside a stretch of a file, from `fromMs` for `durationMs`, timed from its start.
 * Silence at either end of the stretch isn't between two things said, so it is left out.
 */
export function pausesWithin(
  pauses: readonly Pause[],
  fromMs: number,
  durationMs: number,
): Pause[] {
  const end = fromMs + durationMs;
  return pauses
    .filter((pause) => pause[0] > fromMs && pause[1] < end)
    .map((pause) => [pause[0] - fromMs, pause[1] - fromMs] as const);
}

/** The middle of the pause nearest `atMs`, within `withinMs`, or null when none is close. */
export function nearestPause(
  atMs: number,
  pauses: readonly Pause[],
  withinMs: number,
  used: ReadonlySet<number> = new Set(),
  after = 0,
): number | null {
  let best: number | null = null;
  for (const pause of pauses) {
    const at = middle(pause);
    if (at <= after || used.has(at) || Math.abs(at - atMs) > withinMs) continue;
    if (best === null || Math.abs(at - atMs) < Math.abs(best - atMs)) best = at;
  }
  return best;
}

/**
 * Marks moved to the middle of the nearest pause, each within `SNAP_MS`, each pause used once,
 * in order; a mark with no pause close stays where it was. Returns how many moved.
 */
export function snapMarks(
  marks: readonly number[],
  pauses: readonly Pause[],
  durationMs: number,
): { marks: number[]; snapped: number } {
  const inside = pauses.filter((pause) => pause[0] > 0 && pause[1] < durationMs);
  const used = new Set<number>();
  let previous = 0;
  let snapped = 0;
  const result = marks.map((mark) => {
    const found = nearestPause(mark, inside, SNAP_MS, used, previous);
    let at = mark;
    if (found !== null) {
      used.add(found);
      at = found;
      snapped++;
    }
    // Still after the one before it.
    at = Math.min(Math.max(at, previous + 1), Math.max(previous + 1, durationMs - 1));
    previous = at;
    return at;
  });
  return { marks: result, snapped };
}

// Cutting --------------------------------------------------------------------------------------

/** Where in its file a clip starts: 0 unless it is a part of a cut recording. */
export const fromOf = (clip: StoredClip) => clip.fromMs ?? 0;

/** The other parts of a cut recording, and the clip itself, in the file's order. */
export function recordingParts(course: CourseDoc, clip: StoredClip): StoredClip[] {
  if (!clip.part) return [clip];
  return course
    .clips(clip.slideId)
    .filter((other) => other.part === clip.part && other.language === clip.language)
    .sort((a, b) => fromOf(a) - fromOf(b));
}

/** A clip's captions: the author's, or its script parts' timed by their starts. */
function captionsOf(clip: StoredClip, segments: readonly Segment[]): Caption[] {
  if (clip.captions) return clip.captions;
  const starts = clipSegmentStarts(clip, segments);
  const text = (code: string) => {
    const segment = segments.find((each) => each.code === code);
    return segment ? plainText(segmentText(segment, clip.language)) : '';
  };
  return clipCaptions(
    starts.map((start) => ({ ...start, text: text(start.code) })),
    clip.durationMs,
  );
}

/**
 * The cut points Split at pauses offers, from the clip's start: the pause nearest each script
 * part's start after the first, or, with one part or none, every pause of `LONG_PAUSE_MS` or more.
 */
export function proposedCuts(
  clip: StoredClip,
  segments: readonly Segment[],
  pauses: readonly Pause[],
): number[] {
  const inside = pausesWithin(pauses, fromOf(clip), clip.durationMs);
  const starts = clipSegmentStarts(clip, segments).slice(1);
  if (starts.length === 0) {
    return inside.filter((pause) => pause[1] - pause[0] >= LONG_PAUSE_MS).map(middle);
  }
  const used = new Set<number>();
  return starts.flatMap((start) => {
    const found = nearestPause(start.atMs, inside, SNAP_MS, used);
    if (found === null) return [];
    used.add(found);
    return [found];
  });
}

/** Split at playhead's cut: at the playhead, or the nearest pause within `CUT_SNAP_MS`. */
export function cutAt(clip: StoredClip, atMs: number, pauses: readonly Pause[]): number {
  const inside = pausesWithin(pauses, fromOf(clip), clip.durationMs);
  return nearestPause(atMs, inside, CUT_SNAP_MS) ?? Math.round(atMs);
}

/**
 * Cuts a clip at `cuts` (from its start), in one step: it keeps the first part, and each other
 * part becomes a clip of the same file from its own point, where it was on the timeline. Its
 * script parts go with the part their start is in, their marks timed from it, and captions the
 * author edited are cut too. Returns the parts' IDs, in order.
 */
export function splitClip(course: CourseDoc, clipId: string, cuts: readonly number[]): string[] {
  return course.transact(() => {
    const clip = course.clip(clipId);
    const points = [...new Set(cuts.map(Math.round))]
      .filter((cut) => cut > 0 && cut < clip.durationMs)
      .sort((a, b) => a - b);
    if (points.length === 0) return [clip.id];
    const segments = course.segments(clip.slideId);
    const starts = clipSegmentStarts(clip, segments);
    const edges = [0, ...points, clip.durationMs];
    const part = clip.part ?? clip.id;
    const ids: string[] = [];
    for (let index = 0; index < edges.length - 1; index++) {
      const from = edges[index] as number;
      const to = edges[index + 1] as number;
      // Each script part goes with the part its start is in; the first always with the first.
      const mine = starts.filter((start, i) =>
        i === 0 ? index === 0 : start.atMs >= from && start.atMs < to,
      );
      const codes = mine.map((start) => start.code);
      const marks = codes.length > 1 ? mine.slice(1).map((start) => start.atMs - from) : null;
      const captions = clip.captions
        ? clip.captions
            .filter((caption) => caption.atMs >= from && caption.atMs < to)
            .map((caption) => ({
              ...caption,
              atMs: caption.atMs - from,
              endMs: Math.min(caption.endMs, to) - from,
            }))
        : undefined;
      const fields = {
        durationMs: to - from,
        codes,
        marks,
        fromMs: fromOf(clip) + from,
        part,
      };
      if (index === 0) {
        course.updateClip(clip.id, { ...fields, ...(captions ? { captions } : {}) });
        ids.push(clip.id);
      } else {
        const { id: _id, captions: _captions, ...rest } = clip;
        ids.push(
          course.addClip({
            ...rest,
            ...fields,
            startMs: clip.startMs + from,
            ...(captions ? { captions } : {}),
          }),
        );
      }
    }
    return ids;
  });
}

/** The next part of the same recording, on the same layer, that Join with next joins to. */
export function nextPart(course: CourseDoc, clip: StoredClip): StoredClip | null {
  const following = recordingParts(course, clip).find(
    (other) => other.id !== clip.id && fromOf(other) === fromOf(clip) + clip.durationMs,
  );
  return following && following.layerId === clip.layerId ? following : null;
}

/**
 * Join with next: the part and the one after it in the same recording become one clip, where
 * the first one is, in one step. Its script parts, marks and captions follow. A recording
 * whole again is no longer a part.
 */
export function joinWithNext(course: CourseDoc, clipId: string): boolean {
  return course.transact(() => {
    const clip = course.clip(clipId);
    const next = nextPart(course, clip);
    if (!next) return false;
    const segments = course.segments(clip.slideId);
    const first = clipSegmentStarts(clip, segments);
    const second = clipSegmentStarts(next, segments).map((start) => ({
      ...start,
      atMs: start.atMs + clip.durationMs,
    }));
    const starts = [...first, ...second];
    const captions =
      clip.captions || next.captions
        ? [
            ...captionsOf(clip, segments),
            ...captionsOf(next, segments).map((caption) => ({
              ...caption,
              atMs: caption.atMs + clip.durationMs,
              endMs: caption.endMs + clip.durationMs,
            })),
          ]
        : null;
    course.removeClip(next.id);
    course.updateClip(clip.id, {
      durationMs: clip.durationMs + next.durationMs,
      codes: starts.map((start) => start.code),
      marks: starts.length > 1 ? starts.slice(1).map((start) => start.atMs) : null,
      captions,
    });
    if (recordingParts(course, course.clip(clip.id)).length === 1) {
      course.updateClip(clip.id, { fromMs: null, part: null });
    }
    return true;
  });
}

/** Move to layer…: a part onto one of its slide's layers, with its script parts. */
export function moveClipToLayer(course: CourseDoc, clipId: string, layerId: string): void {
  course.transact(() => {
    const clip = course.clip(clipId);
    course.putClipOnLayer(clipId, layerId);
    const base = course.baseLayerId(clip.slideId);
    for (const segment of course.segments(clip.slideId)) {
      if (clip.codes.includes(segment.code)) {
        course.setSegmentLayer(segment.id, layerId === base ? null : layerId);
      }
    }
  });
}

export interface ReplacedRecording {
  parts: number;
  /** Parts, from 1, whose start found no pause in the new file: to check by ear. */
  toCheck: number[];
  /** How much longer (below 0, shorter) the new file is than the old. */
  deltaMs: number;
}

/**
 * Replace audio… on a part of a cut recording: the whole recording takes the new file. Each cut
 * moves to the same place in it, scaled by its new length, then to the nearest pause within
 * `SNAP_MS`; a cut that finds none stays scaled and its part is listed to check. Each part's
 * marks and edited captions stretch to its new length, and what came after a part on its layer
 * moves by the difference.
 */
export function replaceCutRecording(
  course: CourseDoc,
  clipId: string,
  file: { asset: string; name: string; durationMs: number; source?: ClipSource },
  pauses: readonly Pause[],
): ReplacedRecording {
  return course.transact(() => {
    const parts = recordingParts(course, course.clip(clipId));
    const first = parts[0] as StoredClip;
    const last = parts.at(-1) as StoredClip;
    const oldTotal = fromOf(last) + last.durationMs - fromOf(first);
    const ratio = oldTotal > 0 ? file.durationMs / oldTotal : 1;
    const inside = pauses.filter((pause) => pause[0] > 0 && pause[1] < file.durationMs);
    const used = new Set<number>();
    const toCheck: number[] = [];
    const cuts = parts.slice(1).map((part, index) => {
      const scaled = Math.round((fromOf(part) - fromOf(first)) * ratio);
      const found = nearestPause(scaled, inside, SNAP_MS, used);
      if (found === null) {
        toCheck.push(index + 2);
        return scaled;
      }
      used.add(found);
      return found;
    });
    const edges = [0, ...cuts, file.durationMs];
    // What moves after each part: clips on its layer, in its language, that started after it.
    const all = course.clips(first.slideId).filter((other) => other.language === first.language);
    const shift = new Map<string, number>();
    parts.forEach((part, index) => {
      const length = Math.max(1, (edges[index + 1] as number) - (edges[index] as number));
      const delta = length - part.durationMs;
      if (delta === 0) return;
      const end = part.startMs + part.durationMs;
      for (const other of all) {
        if (other.id !== part.id && other.layerId === part.layerId && other.startMs >= end - 1) {
          shift.set(other.id, (shift.get(other.id) ?? 0) + delta);
        }
      }
    });
    parts.forEach((part, index) => {
      const from = edges[index] as number;
      const length = Math.max(1, (edges[index + 1] as number) - from);
      const stretch = (ms: number) => Math.round((ms * length) / Math.max(1, part.durationMs));
      course.updateClip(part.id, {
        asset: file.asset,
        name: file.name,
        fromMs: from,
        durationMs: length,
        ...(file.source ? { source: file.source } : {}),
        ...(part.marks ? { marks: part.marks.map(stretch) } : {}),
        ...(part.captions
          ? {
              captions: part.captions.map((caption) => ({
                ...caption,
                atMs: stretch(caption.atMs),
                endMs: stretch(caption.endMs),
              })),
            }
          : {}),
      });
    });
    for (const [id, by] of shift) {
      const other = course.clip(id);
      course.updateClip(id, { startMs: other.startMs + by });
    }
    return { parts: parts.length, toCheck, deltaMs: file.durationMs - oldTotal };
  });
}
