import {
  type AudioClip,
  type Block,
  type Caption,
  type ClipSegment,
  clipCaptions,
  fallbackLanguage,
  isLanguageId,
  type Language,
  type LanguageId,
  ownValue,
  plainText,
  type RichText,
  shareByLength,
  valueIn,
} from '@haoua/course-format';
import * as Y from 'yjs';
import type { Migration } from './migrations';
import { orderedIds } from './order';
import { type CourseRoots, getNumber, getString, type YEntity } from './roots';
import { readSegment, type Segment } from './script';

/**
 * Voiceover clips (stage N, ADR 0020). Each clip is one recording, in one language, of a
 * segment of a slide's script, a range of them, or the whole slide, placed on one of the
 * slide's layers. Clips live in a top-level map of their own, as segments do, so older
 * courses need no change and two devices can't collide.
 */
export interface StoredClip {
  id: string;
  slideId: string;
  layerId: string;
  /** English, Arabic, or a dialect's code (ADR 0053). */
  language: LanguageId;
  asset: string;
  /** The file name it was imported from. */
  name: string;
  startMs: number;
  durationMs: number;
  /** The segments it covers, in script order. */
  codes: string[];
  /**
   * Where each segment after the first starts, from the start of the clip, once the author
   * has moved them; null while they are estimated from the length of their text.
   */
  marks: number[] | null;
  /**
   * Stage AF (ADR 0046): what the file's name said besides slide and language, such as a
   * speaker or a part number.
   */
  label?: string;
  /** Stage AF: the file it was imported from, to tell on a later import whether it changed. */
  source?: ClipSource;
  /** Stage AF: its captions as the author edited them, in place of those from the script. */
  captions?: Caption[];
  /**
   * Session 3 on 0.8.6 (ADR 0052): for a part of a cut recording, where in its file it starts.
   * The file itself never changes.
   */
  fromMs?: number;
  /** For a part of a cut recording: the ID shared by all its parts. */
  part?: string;
}

/** The file a recording came from: its name, size and when it was last changed. */
export interface ClipSource {
  name: string;
  size: number;
  modified: number;
}

export const AUDIO_MIGRATION: Migration = {
  to: 7,
  description: 'Slides can have voiceovers and captions',
  // A new top-level map and new plain fields only; the version keeps older apps, which would
  // drop the recordings, from editing a course that has them.
  migrate() {},
};

export function readClip(entity: YEntity): StoredClip | null {
  const language = getString(entity, 'language');
  const codes = entity.get('codes');
  const marks = entity.get('marks');
  if (!isLanguageId(language) || !Array.isArray(codes)) return null;
  return {
    id: getString(entity, 'id'),
    slideId: getString(entity, 'slideId'),
    layerId: getString(entity, 'layerId'),
    language,
    asset: getString(entity, 'asset'),
    name: getString(entity, 'name'),
    startMs: Math.max(0, getNumber(entity, 'startMs', 0)),
    durationMs: Math.max(0, getNumber(entity, 'durationMs', 0)),
    codes: codes.filter((code): code is string => typeof code === 'string'),
    marks: Array.isArray(marks) && marks.every((mark) => typeof mark === 'number') ? marks : null,
    ...optionalClipFields(entity),
  };
}

/** Stage AF's optional fields, when they are there and well formed. */
function optionalClipFields(
  entity: YEntity,
): Pick<StoredClip, 'label' | 'source' | 'captions' | 'fromMs' | 'part'> {
  const label = entity.get('label');
  const fromMs = entity.get('fromMs');
  const part = entity.get('part');
  const source = entity.get('source') as Partial<ClipSource> | undefined;
  const captions = entity.get('captions');
  return {
    ...(typeof fromMs === 'number' && fromMs >= 0 ? { fromMs } : {}),
    ...(typeof part === 'string' && part ? { part } : {}),
    ...(typeof label === 'string' && label ? { label } : {}),
    ...(source &&
    typeof source.name === 'string' &&
    typeof source.size === 'number' &&
    typeof source.modified === 'number'
      ? { source: { name: source.name, size: source.size, modified: source.modified } }
      : {}),
    ...(Array.isArray(captions)
      ? {
          captions: captions.filter(
            (caption): caption is Caption =>
              !!caption &&
              typeof caption.atMs === 'number' &&
              typeof caption.endMs === 'number' &&
              Array.isArray(caption.lines),
          ),
        }
      : {}),
  };
}

/**
 * A part's words in a language: a dialect's own, else its parent's; an added language's own
 * only (ADR 0053).
 */
export function segmentText(segment: Segment, language: LanguageId): RichText {
  const parent = fallbackLanguage(language);
  if (parent) return valueIn(segment.text, language, parent);
  return ownValue<RichText>(segment.text, language) ?? [];
}

/** Every clip of a slide, earliest first. */
export function slideClips(roots: CourseRoots, slideId: string): StoredClip[] {
  return [...roots.clips.values()]
    .flatMap((entity) => (entity instanceof Y.Map ? [readClip(entity)] : []))
    .filter((clip): clip is StoredClip => clip !== null && clip.slideId === slideId)
    .sort((a, b) => a.startMs - b.startMs || a.id.localeCompare(b.id));
}

/** A slide's script, in order. */
export function slideSegments(roots: CourseRoots, slideId: string): Segment[] {
  return orderedIds(roots.segmentOrder, roots.segments)
    .flatMap((id) => {
      const entity = roots.segments.get(id);
      return entity instanceof Y.Map ? [readSegment(entity)] : [];
    })
    .filter((segment) => segment.slideId === slideId);
}

/**
 * Where each of a clip's segments starts within it: the author's marks, or estimated by the
 * length of each segment's text in the clip's language (there is no speech recognition).
 */
export function clipSegmentStarts(clip: StoredClip, segments: readonly Segment[]): ClipSegment[] {
  const covered = clip.codes.flatMap((code) => {
    const segment = segments.find((candidate) => candidate.code === code);
    return segment ? [segment] : [];
  });
  const marks = clip.marks;
  const starts =
    marks && marks.length === covered.length - 1
      ? [0, ...marks]
      : shareByLength(
          covered.map((segment) => plainText(segmentText(segment, clip.language)).length),
          clip.durationMs,
        );
  return covered.map((segment, index) => ({ code: segment.code, atMs: starts[index] ?? 0 }));
}

/** A layer's clips as course.json has them, with their segments' times and their captions. */
export function layerAudio(
  roots: CourseRoots,
  slideId: string,
  layerId: string,
  segments: readonly Segment[],
): AudioClip[] {
  return slideClips(roots, slideId)
    .filter((clip) => clip.layerId === layerId && clip.asset)
    .map((clip) => {
      const starts = clipSegmentStarts(clip, segments);
      const text = (code: string) => {
        const segment = segments.find((each) => each.code === code);
        return segment ? plainText(segmentText(segment, clip.language)) : '';
      };
      return {
        id: clip.id,
        name: clip.name,
        language: clip.language,
        asset: clip.asset,
        startMs: clip.startMs,
        durationMs: clip.durationMs,
        // A part of a cut recording plays its own stretch of the file.
        ...(clip.part ? { fromMs: clip.fromMs ?? 0 } : {}),
        segments: starts,
        // The author's own captions (stage AF), or the script's, timed by its parts.
        captions:
          clip.captions ??
          clipCaptions(
            starts.map((start) => ({ ...start, text: text(start.code) })),
            clip.durationMs,
          ),
      };
    });
}

// Text that came from the script --------------------------------------------------------------

const normalise = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * The parts of a text box that enter one by one: its top-level paragraphs and each list item,
 * in order, as the player counts them.
 */
export function textPartsOf(rich: RichText): RichText[] {
  return rich.flatMap((block: Block): RichText[] =>
    block.type === 'paragraph' ? [[block]] : block.items,
  );
}

/** For each part of the text, the code of the slide's segment with the same text, if any. */
export function partSegments(
  rich: RichText,
  segments: readonly Segment[],
  language: Language,
): Array<string | null> {
  const parts = textPartsOf(rich).map((part) => normalise(plainText(part)));
  const codes: Array<string | null> = parts.map(() => null);
  // A part is a whole segment (a point added with Put on slide), or a run of parts is one
  // segment's paragraphs in order (a box made from it): they all enter with that segment.
  const shapes = segments.map((segment) => ({
    code: segment.code,
    whole: normalise(plainText(segment.text[language])),
    pieces: textPartsOf(segment.text[language]).map((piece) => normalise(plainText(piece))),
  }));
  for (let index = 0; index < parts.length; index++) {
    const text = parts[index];
    if (!text || codes[index]) continue;
    for (const shape of shapes) {
      if (shape.whole === text) {
        codes[index] = shape.code;
        break;
      }
      const run = parts.slice(index, index + shape.pieces.length);
      if (shape.pieces.length > 1 && run.join('\n') === shape.pieces.join('\n')) {
        for (let i = 0; i < run.length; i++) codes[index + i] = shape.code;
        break;
      }
    }
  }
  return codes;
}
