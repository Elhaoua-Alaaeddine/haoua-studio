import {
  isEmptyValue,
  LANGUAGES,
  type LanguageId,
  ownValue,
  type RichText,
} from '@haoua/course-format';
import { partSegments } from './clips';
import type { CourseDoc } from './course-doc';
import { readContent } from './read';
import {
  RECORDING_NAMING,
  type RecordingNaming,
  readRecordingName,
  recordingCodes,
} from './recordings';
import { getString } from './roots';
import type { Segment } from './script';

/**
 * Importing a folder of recordings (stage N, ADR 0020): each file is matched to its segments
 * by name, the matches are placed on their slides one after another, and what didn't match
 * is listed, as are segments still without a recording in a language.
 */
export interface RecordingFile {
  path: string;
  name: string;
}

export interface MatchedRecording extends RecordingFile {
  slideId: string;
  language: LanguageId;
  codes: string[];
}

export interface RecordingMatch {
  matched: MatchedRecording[];
  /** Files whose names Haoua doesn't know, or that name segments the course hasn't got. */
  unmatched: Array<RecordingFile & { reason: 'name' | 'segments' | 'twice' }>;
}

/** Matches each file to its slide and segments, by its name. */
export function matchRecordings(
  course: CourseDoc,
  files: readonly RecordingFile[],
  naming: RecordingNaming = RECORDING_NAMING,
): RecordingMatch {
  const slides = course
    .slideIds()
    .map((slideId) => ({ slideId, segments: course.segments(slideId) }));
  const matched: MatchedRecording[] = [];
  const unmatched: RecordingMatch['unmatched'] = [];
  for (const file of [...files].sort((a, b) => a.name.localeCompare(b.name))) {
    const name = readRecordingName(file.name, naming);
    if (!name) {
      unmatched.push({ ...file, reason: 'name' });
      continue;
    }
    const found = slides
      .map((slide) => ({ slide, codes: recordingCodes(name, slide.segments) }))
      .find((candidate) => candidate.codes.length > 0);
    if (!found) {
      unmatched.push({ ...file, reason: 'segments' });
      continue;
    }
    // Two files can't both be the recording of one segment in one language.
    const taken = matched.some(
      (other) =>
        other.language === name.language && other.codes.some((code) => found.codes.includes(code)),
    );
    if (taken) {
      unmatched.push({ ...file, reason: 'twice' });
      continue;
    }
    matched.push({
      ...file,
      slideId: found.slide.slideId,
      language: name.language,
      codes: found.codes,
    });
  }
  return { matched, unmatched };
}

/**
 * Segments with no recording in a language, by slide, after the import. A scenario video whose
 * voices the studio doesn't record has none to wait for (stage AE). An added language's
 * (ADR 0053) counts where the segment has its words.
 */
export function segmentsWithoutAudio(
  course: CourseDoc,
): Array<{ slideId: string; code: string; language: LanguageId }> {
  const added = course.addedLanguages().map((language) => language.id);
  return course.slideIds().flatMap((slideId) => {
    if (!course.inRecordingList(slideId)) return [];
    const clips = course.clips(slideId);
    return course.segments(slideId).flatMap((segment) => {
      const languages: LanguageId[] = [
        ...LANGUAGES,
        ...added.filter((id) => !isEmptyValue(ownValue<RichText>(segment.text, id) ?? [])),
      ];
      return languages
        .filter(
          (language) =>
            !clips.some((clip) => clip.language === language && clip.codes.includes(segment.code)),
        )
        .map((language) => ({ slideId, code: segment.code, language }));
    });
  });
}

export interface PlacedRecording extends MatchedRecording {
  asset: string;
  durationMs: number;
}

/**
 * Puts imported recordings on their slides' base layer, in script order, one after another
 * in each language. A recording of segments that already have one in that language replaces
 * it. One undo step.
 */
export function placeRecordings(
  course: CourseDoc,
  recordings: readonly PlacedRecording[],
): string[] {
  return course.transact(() => {
    const ids: string[] = [];
    const bySlide = new Map<string, PlacedRecording[]>();
    for (const recording of recordings) {
      bySlide.set(recording.slideId, [...(bySlide.get(recording.slideId) ?? []), recording]);
    }
    for (const [slideId, placed] of bySlide) {
      const segments = course.segments(slideId);
      const order = segments.map((segment) => segment.code);
      const position = (codes: readonly string[]) => order.indexOf(codes[0] ?? '');
      const base = course.baseLayerId(slideId);
      const layers = new Set([base, ...course.layerIds(slideId)]);
      // A recording plays on the layer its first segment is on (user, 2 Nov).
      const layerOf = (codes: readonly string[]) => {
        const layerId = segments.find((segment) => segment.code === codes[0])?.layerId;
        return layerId && layers.has(layerId) ? layerId : base;
      };
      const languages = [...new Set<LanguageId>([...LANGUAGES, ...placed.map((r) => r.language)])];
      for (const [language, layerId] of languages.flatMap((l) =>
        [...layers].map((id) => [l, id] as const),
      )) {
        const incoming = placed.filter(
          (recording) => recording.language === language && layerOf(recording.codes) === layerId,
        );
        if (!incoming.length) continue;
        const replaced = course
          .clips(slideId)
          .filter(
            (clip) =>
              clip.language === language &&
              clip.codes.some((code) =>
                incoming.some((recording) => recording.codes.includes(code)),
              ),
          );
        for (const clip of replaced) course.removeClip(clip.id);
        const kept = course
          .clips(slideId)
          .filter((clip) => clip.language === language && clip.layerId === layerId);
        const all = [
          ...kept.map((clip) => ({ kept: clip, codes: clip.codes })),
          ...incoming.map((recording) => ({ recording, codes: recording.codes })),
        ].sort((a, b) => position(a.codes) - position(b.codes));
        let at = 0;
        for (const item of all) {
          if ('kept' in item && item.kept) {
            // Recordings already placed stay where the author put them.
            at = Math.max(at, item.kept.startMs + item.kept.durationMs);
            continue;
          }
          const recording = (item as { recording: PlacedRecording }).recording;
          ids.push(
            course.addClip({
              slideId,
              layerId,
              language,
              asset: recording.asset,
              name: recording.name,
              startMs: at,
              durationMs: recording.durationMs,
              codes: recording.codes,
              marks: null,
            }),
          );
          at += recording.durationMs;
        }
      }
    }
    return ids;
  });
}

/**
 * Times a slide's text to its recordings (stage N): every text box whose text came from the
 * script starts with its first segment, and when it holds several, its points enter as their
 * segments are heard. Boxes already tied to a segment keep their timing. Returns the boxes
 * it changed.
 */
export function timeTextToRecordings(course: CourseDoc, slideId: string): string[] {
  return course.transact(() => {
    const segments: Segment[] = course.segments(slideId);
    const recorded = new Set(course.clips(slideId).flatMap((clip) => clip.codes));
    const changed: string[] = [];
    for (const layerId of [course.baseLayerId(slideId), ...course.layerIds(slideId)]) {
      for (const objectId of course.objectIds(slideId, layerId)) {
        const object = course.object(slideId, layerId, objectId);
        if (getString(object, 'type') !== 'text' || object.get('startsWith')) continue;
        const content = readContent(object);
        const codes = partSegments(content.en, segments, 'en');
        const first = codes.find((code): code is string => !!code && recorded.has(code));
        if (!first) continue;
        const address = { slideId, layerId, objectId };
        course.setStartsWith(address, { segment: first, offsetMs: 0 });
        // Points from more than one segment enter as each is heard.
        if (new Set(codes.filter(Boolean)).size > 1) {
          const animations =
            (object.get('animations') as { toArray(): unknown[] } | undefined)?.toArray() ?? [];
          const entrance = animations.find(
            (spec) => (spec as { kind?: string }).kind === 'entrance',
          ) as Record<string, unknown> | undefined;
          const rest = animations.filter((spec) => spec !== entrance);
          course.setAnimations(address, [
            ...(rest as Parameters<typeof course.setAnimations>[1]),
            {
              kind: 'entrance',
              effect: (entrance?.effect as 'fade' | 'fly' | 'float' | undefined) ?? 'float',
              direction: (entrance?.direction as 'bottom' | undefined) ?? 'bottom',
              durationMs: (entrance?.durationMs as number | undefined) ?? 500,
              byParagraph: { stepMs: 700, bySegment: true },
            },
          ]);
        }
        changed.push(objectId);
      }
    }
    return changed;
  });
}
