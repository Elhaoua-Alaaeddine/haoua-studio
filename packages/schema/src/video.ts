import type { Asset, Caption, Language } from '@haoua/course-format';
import { isLanguageId, LANGUAGES } from '@haoua/course-format';
import type * as Y from 'yjs';
import type { Migration } from './migrations';
import { getEntity, type YEntity } from './roots';

/**
 * Video (stage Y, ADR 0030): an object that plays an MP4, with a version per language where
 * the course has one, a poster, and captions per language read from WebVTT or SRT files.
 */

/**
 * Schema 15 (stages Y and AA): slides can hold videos, triggers can play and stop them, and
 * objects can have an emphasis. A marker: an older app would open such a course without them.
 */
export const VIDEO_MIGRATION: Migration = {
  to: 15,
  description: 'Slides can hold videos with captions, and objects can have an emphasis',
  migrate() {},
};

/**
 * A video's captions as stored: each language's whole list, replaced when a file is imported.
 * English and Arabic always; a dialect's or added language's only where it has its own (stage AP).
 */
export function readVideoCaptions(object: YEntity): Record<Language, Caption[]> {
  const stored = getEntity(object, 'captions');
  const result = { en: [], ar: [] } as Record<Language, Caption[]>;
  const read = (list: unknown[]) =>
    list.flatMap((item): Caption[] => {
      const { atMs, endMs, lines } = (item ?? {}) as Partial<Caption>;
      if (typeof atMs !== 'number' || typeof endMs !== 'number' || !Array.isArray(lines)) return [];
      return [{ atMs, endMs, lines: lines.filter((line) => typeof line === 'string') }];
    });
  for (const language of LANGUAGES) {
    const list = stored?.get(language);
    if (Array.isArray(list)) result[language] = read(list);
  }
  for (const [key, list] of stored?.entries() ?? []) {
    if ((LANGUAGES as readonly string[]).includes(key) || !isLanguageId(key)) continue;
    if (!Array.isArray(list)) continue;
    const captions = read(list);
    if (captions.length) (result as Record<string, Caption[]>)[key] = captions;
  }
  return result;
}

/** The videos registered in a project, by the file name the author imported them under. */
export function projectVideos(
  assets: Y.Map<unknown>,
): Array<{ key: string; name: string; durationMs: number }> {
  return [...assets.values()].flatMap((value) => {
    const asset = value as Partial<Asset> | null;
    return asset &&
      typeof asset === 'object' &&
      asset.mime === 'video/mp4' &&
      asset.key &&
      asset.name
      ? [{ key: asset.key, name: asset.name, durationMs: asset.durationMs ?? 0 }]
      : [];
  });
}

// Caption files ---------------------------------------------------------------------------------

export interface ParsedCaptions {
  captions: Caption[];
  /** Cues that could not be read (a broken time, an end before its start) and were left out. */
  skipped: number;
}

const TIME = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;
const TIMING = new RegExp(`^\\s*(${TIME.source})\\s+-->\\s+(${TIME.source})`);

function milliseconds(time: string): number | null {
  const match = TIME.exec(time);
  if (!match) return null;
  const [, hours, minutes, seconds, fraction] = match;
  const ms = Number((fraction ?? '0').padEnd(3, '0'));
  return ((Number(hours ?? 0) * 60 + Number(minutes)) * 60 + Number(seconds)) * 1000 + ms;
}

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&nbsp;': ' ',
  '&lrm;': '\u200E',
  '&rlm;': '\u200F',
};

/** A cue's text without WebVTT or SRT markup: `<i>`, `<v Speaker>`, `{\an8}` and entities. */
function plainText(line: string): string {
  return line
    .replace(/<[^>]*>/g, '')
    .replace(/\{\\[^}]*\}/g, '')
    .replace(/&(?:amp|lt|gt|nbsp|lrm|rlm);/g, (entity) => ENTITIES[entity] ?? entity)
    .trim();
}

/**
 * Reads a WebVTT (.vtt) or SubRip (.srt) file. The two differ in little that matters here: a
 * header and comment blocks in WebVTT, a comma before the milliseconds in SubRip. Styling,
 * positions and speaker names are dropped: the player shows captions its own way, in the
 * caption strip. Captions come back in time order.
 */
export function parseCaptionFile(text: string): ParsedCaptions {
  const blocks = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/);
  const captions: Caption[] = [];
  let skipped = 0;
  for (const block of blocks) {
    const lines = block.split('\n').filter((line) => line.trim() !== '');
    const at = lines.findIndex((line) => line.includes('-->'));
    // The header, and NOTE, STYLE and REGION blocks, have no timing line.
    if (at < 0) continue;
    const timing = TIMING.exec(lines[at] ?? '');
    const start = timing?.[1] ? milliseconds(timing[1]) : null;
    const end = timing?.[6] ? milliseconds(timing[6]) : null;
    const words = lines
      .slice(at + 1)
      .map(plainText)
      .filter(Boolean);
    if (start === null || end === null || end <= start) {
      skipped++;
      continue;
    }
    if (words.length === 0) continue;
    captions.push({ atMs: start, endMs: end, lines: words });
  }
  captions.sort((a, b) => a.atMs - b.atMs);
  return { captions, skipped };
}

// Writing and checking captions (8 Dec 2026) -----------------------------------------------------

/** `00:01:02,500`: SubRip's time. */
function srtTime(ms: number): string {
  const whole = Math.max(0, Math.round(ms));
  const hours = Math.floor(whole / 3_600_000);
  const minutes = Math.floor((whole % 3_600_000) / 60_000);
  const seconds = Math.floor((whole % 60_000) / 1000);
  const pad = (value: number, width = 2) => String(value).padStart(width, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)},${pad(whole % 1000, 3)}`;
}

/**
 * Captions as a SubRip (.srt) file, for the video team's tools: numbered cues in time order,
 * Windows line endings and a byte-order mark, which Windows players need to show Arabic.
 */
export function captionsToSrt(captions: readonly Caption[]): string {
  const cues = [...captions]
    .sort((a, b) => a.atMs - b.atMs)
    .map(
      (caption, index) =>
        `${index + 1}\r\n${srtTime(caption.atMs)} --> ${srtTime(caption.endMs)}\r\n${caption.lines.join('\r\n')}\r\n`,
    );
  return `\uFEFF${cues.join('\r\n')}`;
}

export interface CaptionProblem {
  kind: 'endBeforeStart' | 'noWords' | 'overlaps' | 'pastVideo';
  /** The caption's place, from 0, in the order given. */
  index: number;
  /** It can't be saved like this; the others are worth a look. */
  blocks: boolean;
}

/**
 * What is wrong with captions as an author edits them: one that ends before it starts or has
 * no words can't be kept; one that runs into the next, or past the video's end, is shown.
 */
export function captionProblems(
  captions: readonly Caption[],
  durationMs: number,
): CaptionProblem[] {
  const problems: CaptionProblem[] = [];
  captions.forEach((caption, index) => {
    if (caption.endMs <= caption.atMs)
      problems.push({ kind: 'endBeforeStart', index, blocks: true });
    if (!caption.lines.some((line) => line.trim()))
      problems.push({ kind: 'noWords', index, blocks: true });
    const next = captions[index + 1];
    if (next && caption.endMs > next.atMs)
      problems.push({ kind: 'overlaps', index, blocks: false });
    if (durationMs > 0 && caption.endMs > durationMs) {
      problems.push({ kind: 'pastVideo', index, blocks: false });
    }
  });
  return problems;
}
