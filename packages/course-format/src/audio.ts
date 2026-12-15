import type { LanguageId } from './variants';

/**
 * Voiceovers and captions (stage N, ADR 0020). A clip is a recording of one segment of the
 * script, a range of them, or a whole slide, in one language, on a layer's timeline. Haoua
 * never makes audio: the voice studio records it from the recording list.
 */
export interface ClipSegment {
  /** The segment's code, such as `S04_03`. */
  code: string;
  /** When the segment starts, from the start of the clip. */
  atMs: number;
}

/** One caption: a line or two of the clip's script text, timed within the clip. */
export interface Caption {
  atMs: number;
  endMs: number;
  /** One or two rows. */
  lines: string[];
}

export interface AudioClip {
  id: string;
  /** The recording's file name, as the studio delivered it. */
  name: string;
  /** English, Arabic, or in the editor a dialect's code (ADR 0053). */
  language: LanguageId;
  /** The asset key of the audio file. */
  asset: string;
  /** On its layer's timeline. */
  startMs: number;
  durationMs: number;
  /**
   * Session 3 on 0.8.6 (ADR 0052): a part of a cut recording, played from this point in its
   * file for `durationMs`. Absent: the whole file.
   */
  fromMs?: number;
  /** The segments it covers, in order; the first at 0. */
  segments: ClipSegment[];
  captions: Caption[];
}

/** Captions follow common subtitling practice: rows of about 42 characters, two at most. */
export const CAPTION_ROW_CHARS = 42;
export const CAPTION_ROWS = 2;

const SENTENCE_END = /[.!?؟…:;]["'”’»)]*$/;

/**
 * A segment's text as captions: rows of at most `CAPTION_ROW_CHARS` (a longer word gets a
 * row of its own), two rows to a caption, and a sentence's end closing its caption.
 */
export function captionLines(text: string): string[][] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const rows: string[] = [];
  for (const word of words) {
    const last = rows[rows.length - 1];
    if (
      last !== undefined &&
      last.length + 1 + word.length <= CAPTION_ROW_CHARS &&
      !SENTENCE_END.test(last)
    ) {
      rows[rows.length - 1] = `${last} ${word}`;
    } else {
      rows.push(word);
    }
  }
  const captions: string[][] = [];
  for (const row of rows) {
    const current = captions[captions.length - 1];
    const ended = current && SENTENCE_END.test(current[current.length - 1] ?? '');
    if (current && current.length < CAPTION_ROWS && !ended) current.push(row);
    else captions.push([row]);
  }
  return captions;
}

/** Shares `durationMs` among parts by their weights: the start of each, from 0. */
export function shareByLength(weights: readonly number[], durationMs: number): number[] {
  const safe = weights.map((weight) => Math.max(1, weight));
  const total = safe.reduce((sum, weight) => sum + weight, 0);
  let before = 0;
  return safe.map((weight) => {
    const at = Math.round((durationMs * before) / total);
    before += weight;
    return at;
  });
}

/**
 * The captions of a clip: each segment's text split into captions, which share the
 * segment's time by their length.
 */
export function clipCaptions(
  segments: ReadonlyArray<ClipSegment & { text: string }>,
  durationMs: number,
): Caption[] {
  return segments.flatMap((segment, index) => {
    const end = segments[index + 1]?.atMs ?? durationMs;
    const lines = captionLines(segment.text);
    const starts = shareByLength(
      lines.map((rows) => rows.join(' ').length),
      end - segment.atMs,
    );
    return lines.map((rows, i) => ({
      atMs: segment.atMs + (starts[i] ?? 0),
      endMs: segment.atMs + (starts[i + 1] ?? end - segment.atMs),
      lines: rows,
    }));
  });
}
