import {
  addedLanguages,
  type Course,
  isBaseLanguage,
  type Language,
  type LanguageId,
} from '@haoua/course-format';
import {
  type AudioPlacement,
  type AudioRow,
  type CourseDoc,
  courseNaming,
  type MatchedRecording,
  type PlacedAudio,
  placeAudio,
  placeRecordings,
  RECORDING_NAMING,
  type ReplacedAudio,
  recordingListTable,
  rememberAudio,
  replaceClipAudio,
  replaceCutRecording,
  timeTextToRecordings,
} from '@haoua/schema';
import { t } from '../i18n';
import { joinMessages } from '../lib/message';
import { convertWithProgress } from '../media/media-jobs';
import { fileName, joinPath } from '../platform/paths';
import type { Platform } from '../platform/platform';
import { MediaCancelled } from '../platform/platform';

/**
 * How long a recording plays, from the browser's own decoder (there is no FFmpeg in Phase
 * 1.5): MP3, M4A and WAV all decode in WebView2.
 */
export function measureAudio(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const audio = new Audio();
    audio.preload = 'metadata';
    const done = () => {
      audio.removeAttribute('src');
      audio.load();
    };
    audio.addEventListener('loadedmetadata', () => {
      const seconds = audio.duration;
      done();
      if (Number.isFinite(seconds) && seconds > 0) resolve(Math.round(seconds * 1000));
      else reject(new Error(t('recordings.noLength')));
    });
    audio.addEventListener('error', () => {
      done();
      reject(new Error(t('recordings.unreadable')));
    });
    audio.src = url;
  });
}

/** "Export recording list…": the voice studio's list as an Excel workbook (stage N). */
export async function exportRecordingList(
  platform: Platform,
  course: CourseDoc,
  current: Course,
  projectName: string,
  notify: (text: string, kind?: 'info' | 'problem') => void,
): Promise<void> {
  const slides = current.slides
    .map((slide, index) => ({
      number: index + 1,
      title: slide.title.en || slide.title.ar,
      segments: course.segments(slide.id),
      heading: course.scriptHeading(slide.id),
    }))
    // Stage AE: a scenario video's voices are in the list only if the studio records them.
    .filter((slide, index) => {
      const id = current.slides[index]?.id;
      return slide.segments.length > 0 && !!id && course.inRecordingList(id);
    });
  if (slides.length === 0) {
    notify(t('recordings.noScript'), 'problem');
    return;
  }
  const folder = await platform.projectsFolder().catch(() => '');
  const safe = projectName.replace(/[\\/:*?"<>|]/g, '-').trim() || 'Course';
  const output = await platform.pickRecordingListExport(
    joinPath(folder, t('recordings.listFileName', { name: safe })),
  );
  if (!output) return;
  const table = recordingListTable(
    slides,
    {
      sheet: t('recordings.sheet'),
      code: t('recordings.column.code'),
      slide: t('recordings.column.slide'),
      heading: t('recordings.column.heading'),
      text: { en: t('recordings.column.english'), ar: t('recordings.column.arabic') },
      file: { en: t('recordings.column.englishFile'), ar: t('recordings.column.arabicFile') },
      noText: { en: t('recordings.noTextEnglish'), ar: t('recordings.noTextArabic') },
      // Added languages (ADR 0053): their own words, and names with their code.
      others: addedLanguages(current).map((language) => ({
        id: language.id,
        text: t('recordings.column.textIn', { language: language.name }),
        file: t('recordings.column.fileIn', { language: language.name }),
        noText: t('recordings.noTextIn', { language: language.name }),
        rightToLeft: language.direction === 'rtl',
      })),
    },
    courseNaming(addedLanguages(current)),
  );
  try {
    const path = await platform.exportRecordingList(table, output);
    // Stage AD: the studio names its files by these codes, so they are fixed from now on.
    course.markListed(slides.flatMap((slide) => slide.segments.map((segment) => segment.code)));
    notify(t('recordings.listSaved', { path, count: table.rows.length }));
  } catch (error) {
    notify(error instanceof Error ? error.message : String(error), 'problem');
  }
}

export interface ImportResult {
  placed: number;
  /** Files that matched but couldn't be copied or measured, in words. */
  problems: string[];
  /** Text boxes timed to their recordings. */
  timed: number;
  /** The author pressed Cancel: the recordings converted by then are placed. */
  cancelled: boolean;
  /** Recordings went in unconverted, as Windows' media encoders are missing. */
  unconverted: boolean;
}

/**
 * Converts the matched recordings into the project (M4A at the course's bitrate, loudness
 * evened out: stage Z), measures them and puts them on their slides, then, when asked, times the
 * slides' text to them: one undo step for the course. Cancel stops after the file being
 * converted; those done by then are placed.
 */
export async function importRecordings(
  platform: Platform,
  course: CourseDoc,
  matched: readonly MatchedRecording[],
  options: { timeText: boolean },
  commit: <T>(change: () => T) => T,
): Promise<ImportResult> {
  const problems: string[] = [];
  const ready: Array<MatchedRecording & { asset: string; durationMs: number }> = [];
  let cancelled = false;
  let unconverted = false;
  const settings = course.audioImport();
  for (const [index, recording] of matched.entries()) {
    try {
      const converted = await convertWithProgress(
        platform,
        { source: recording.path, kind: 'voice', ...settings },
        fileName(recording.path),
        { position: { index: index + 1, count: matched.length }, place: 'dialog' },
      );
      const {
        durationMs: _measured,
        width: _w,
        height: _h,
        converted: _c,
        encodersMissing,
        ...asset
      } = converted;
      if (encodersMissing) unconverted = true;
      const durationMs = await measureAudio(platform.assetUrl(asset.key));
      // Marked when it went in unconverted (decision 58), to convert later.
      course.registerAsset({
        ...asset,
        durationMs,
        ...(encodersMissing ? { unconverted: true } : {}),
      });
      // Named as it is in the course: the converted file's name (M4A), not the studio's.
      ready.push({ ...recording, name: asset.name, asset: asset.key, durationMs });
    } catch (error) {
      if (error instanceof MediaCancelled) {
        cancelled = true;
        break;
      }
      const reason = error instanceof Error ? error.message : String(error);
      problems.push(t('recordings.failed', { name: fileName(recording.path), reason }));
    }
  }
  let timed = 0;
  commit(() =>
    course.transact(() => {
      placeRecordings(course, ready);
      if (options.timeText) {
        for (const slideId of new Set(ready.map((recording) => recording.slideId))) {
          timed += timeTextToRecordings(course, slideId).length;
        }
      }
    }),
  );
  return { placed: ready.length, problems, timed, cancelled, unconverted };
}

export const LANGUAGE_WORD: Record<Language, Parameters<typeof t>[0]> = {
  en: 'script.english',
  ar: 'script.arabic',
};

/** The naming the import understands, for its help text. */
export const NAMING = RECORDING_NAMING;

// The audio we already have (stage AF, ADR 0046) -------------------------------------------------

export interface AudioImportResult {
  placed: number;
  /** One line per recording replaced by a changed file, saying what moved. */
  replaced: string[];
  /** Slides whose new files went after recordings the author had already timed. */
  appended: string[];
  problems: string[];
  timed: number;
  cancelled: boolean;
  unconverted: boolean;
  /** Session 3 on 0.8.6: script parts' starts moved to a pause, and those that found none. */
  snapped: number;
  unsnapped: number;
}

/** A converted file in the project, measured and registered: what placing needs. */
async function convertVoice(
  platform: Platform,
  course: CourseDoc,
  path: string,
  position?: { index: number; count: number },
): Promise<{
  asset: string;
  name: string;
  durationMs: number;
  unconverted: boolean;
  pauses: Array<[number, number]>;
}> {
  const converted = await convertWithProgress(
    platform,
    { source: path, kind: 'voice', ...course.audioImport() },
    fileName(path),
    position ? { position, place: 'dialog' } : {},
  );
  const {
    durationMs: _measured,
    width: _w,
    height: _h,
    converted: _c,
    encodersMissing,
    pauses,
    ...asset
  } = converted;
  const durationMs = await measureAudio(platform.assetUrl(asset.key));
  // Session 3 on 0.8.6 (ADR 0052): its pauses, kept with the file for placing and cutting.
  course.registerAsset({
    ...asset,
    durationMs,
    ...(encodersMissing ? { unconverted: true } : {}),
    ...(pauses ? { pauses } : {}),
  });
  return {
    asset: asset.key,
    name: asset.name,
    durationMs,
    unconverted: !!encodersMissing,
    pauses: pauses ?? [],
  };
}

/** "2, 3 and 5". */
function listed(numbers: readonly number[]): string {
  return numbers.length > 1
    ? `${numbers.slice(0, -1).join(', ')} ${t('import.and')} ${numbers.at(-1)}`
    : String(numbers[0] ?? '');
}

/** "Replaced “…”: 2.3 s longer; 1 recording after it moved." */
export function describeReplaced(course: CourseDoc, replaced: ReplacedAudio): string {
  const clip = course.clip(replaced.clipId);
  const seconds = (Math.abs(replaced.deltaMs) / 1000).toFixed(1);
  const length =
    replaced.deltaMs === 0
      ? t('audio.sameLength')
      : t(replaced.deltaMs > 0 ? 'audio.longer' : 'audio.shorter', { seconds });
  const moved = replaced.moved.length
    ? t('audio.moved', { count: replaced.moved.length, names: replaced.moved.join(', ') })
    : '';
  const stretched = replaced.toCheck
    ? replaced.toCheck.length
      ? t('audio.partsToCheck', { parts: listed(replaced.toCheck) })
      : t('audio.partsKept')
    : replaced.stretched
      ? t('audio.stretched')
      : '';
  return joinMessages([t('audio.replacedOne', { name: clip.name, length }), moved, stretched]);
}

/**
 * Places the reviewed files (stage AF): converts each one to place (M4A, loudness evened out),
 * then, in one undo step, places them, times the slides' text to them when asked, and remembers
 * what the author corrected. Unchanged files and those for a scenario video are left.
 */
export async function importAudio(
  platform: Platform,
  course: CourseDoc,
  planned: readonly AudioRow[],
  rows: readonly AudioRow[],
  options: { timeText: boolean },
  commit: <T>(change: () => T) => T,
): Promise<AudioImportResult> {
  const wanted = rows.filter(
    (row) =>
      row.slideId &&
      row.language &&
      !row.forScenarioVideo &&
      (!row.existing || row.existing.changed),
  );
  const problems: string[] = [];
  const ready: PlacedAudio[] = [];
  let cancelled = false;
  let unconverted = false;
  for (const [index, row] of wanted.entries()) {
    try {
      const file = await convertVoice(platform, course, row.path, {
        index: index + 1,
        count: wanted.length,
      });
      if (file.unconverted) unconverted = true;
      ready.push({
        row,
        asset: file.asset,
        name: file.name,
        durationMs: file.durationMs,
        pauses: file.pauses,
      });
    } catch (error) {
      if (error instanceof MediaCancelled) {
        cancelled = true;
        break;
      }
      const reason = error instanceof Error ? error.message : String(error);
      problems.push(t('recordings.failed', { name: fileName(row.path), reason }));
    }
  }
  let timed = 0;
  let placement: AudioPlacement = {
    added: [],
    replaced: [],
    appended: [],
    snapped: 0,
    unsnapped: 0,
  };
  commit(() =>
    course.transact(() => {
      placement = placeAudio(course, ready);
      rememberAudio(course, planned, rows);
      if (options.timeText) {
        for (const slideId of new Set(ready.map((item) => item.row.slideId as string))) {
          timed += timeTextToRecordings(course, slideId).length;
        }
      }
    }),
  );
  return {
    placed: placement.added.length,
    replaced: placement.replaced.map((item) => describeReplaced(course, item)),
    appended: placement.appended,
    problems,
    timed,
    cancelled,
    unconverted,
    snapped: placement.snapped,
    unsnapped: placement.unsnapped,
  };
}

/**
 * Replace audio… on a recording, or a file dropped on it (stage AF): the new file in its place,
 * keeping the slide's timing where it can. Returns what to tell the author.
 */
export async function replaceRecording(
  platform: Platform,
  course: CourseDoc,
  clipId: string,
  path: string,
  commit: <T>(change: () => T) => T,
): Promise<{ text: string; problem: boolean }> {
  try {
    const file = await convertVoice(platform, course, path);
    const into = { asset: file.asset, name: file.name, durationMs: file.durationMs };
    const replaced: ReplacedAudio = commit(() => {
      // A cut recording takes the new file in all its parts (Session 3 on 0.8.6).
      if (!course.clip(clipId).part) return replaceClipAudio(course, clipId, into);
      const cut = replaceCutRecording(course, clipId, into, file.pauses);
      return { clipId, deltaMs: cut.deltaMs, moved: [], stretched: true, toCheck: cut.toCheck };
    });
    return { text: describeReplaced(course, replaced), problem: false };
  } catch (error) {
    if (error instanceof MediaCancelled) return { text: '', problem: false };
    const reason = error instanceof Error ? error.message : String(error);
    return { text: t('recordings.failed', { name: fileName(path), reason }), problem: true };
  }
}

/** The sound files Add audio… and a drop onto the timeline take. */
export const isSoundFile = (path: string) => /\.(wav|mp3|m4a|aac)$/i.test(path);

/**
 * Add audio… on the timeline, or sound files dropped on it from Explorer (Session 3 finding 4):
 * the plain way in, with no matching or checks. Each file is converted as recordings are, then
 * goes on the slide or layer being edited, in the language shown, from the playhead, one after
 * another, as one undo step. Returns what to tell the author.
 */
export async function addRecordings(
  platform: Platform,
  course: CourseDoc,
  where: {
    slideId: string;
    layerId: string;
    language: LanguageId;
    startMs: number;
    /** A dialect's name, for the message (ADR 0053). */
    languageName?: string;
  },
  paths: readonly string[],
  commit: <T>(change: () => T) => T,
): Promise<{ text: string; problem: boolean; added: string[] }> {
  const ready: Array<{ asset: string; name: string; durationMs: number }> = [];
  const problems: string[] = [];
  let unconverted = false;
  for (const [index, path] of paths.entries()) {
    try {
      const file = await convertVoice(
        platform,
        course,
        path,
        paths.length > 1 ? { index: index + 1, count: paths.length } : undefined,
      );
      if (file.unconverted) unconverted = true;
      ready.push(file);
    } catch (error) {
      if (error instanceof MediaCancelled) break;
      const reason = error instanceof Error ? error.message : String(error);
      problems.push(t('recordings.failed', { name: fileName(path), reason }));
    }
  }
  const added = ready.length
    ? commit(() =>
        course.transact(() => {
          let at = Math.max(0, Math.round(where.startMs));
          return ready.map((file) => {
            const id = course.addClip({
              slideId: where.slideId,
              layerId: where.layerId,
              language: where.language,
              asset: file.asset,
              name: file.name,
              startMs: at,
              durationMs: file.durationMs,
              codes: [],
              marks: null,
            });
            at += file.durationMs;
            return id;
          });
        }),
      )
    : [];
  const seconds = (Math.max(0, where.startMs) / 1000).toFixed(1);
  const language =
    where.languageName ??
    (isBaseLanguage(where.language) ? t(LANGUAGE_WORD[where.language]) : where.language);
  const done =
    ready.length === 1
      ? t('audio.addedOne', { name: ready[0]?.name ?? '', at: seconds, language })
      : ready.length > 1
        ? t('audio.addedMany', { count: ready.length, at: seconds, language })
        : '';
  const text = joinMessages([done, unconverted ? t('recordings.unconverted') : '', ...problems]);
  return { text, problem: problems.length > 0 && ready.length === 0, added };
}
