import type { Course, Language } from '@haoua/course-format';
import {
  type CourseDoc,
  type MatchedRecording,
  placeRecordings,
  RECORDING_NAMING,
  recordingListTable,
  timeTextToRecordings,
} from '@haoua/schema';
import { t } from '../i18n';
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
  const table = recordingListTable(slides, {
    sheet: t('recordings.sheet'),
    code: t('recordings.column.code'),
    slide: t('recordings.column.slide'),
    heading: t('recordings.column.heading'),
    text: { en: t('recordings.column.english'), ar: t('recordings.column.arabic') },
    file: { en: t('recordings.column.englishFile'), ar: t('recordings.column.arabicFile') },
    noText: { en: t('recordings.noTextEnglish'), ar: t('recordings.noTextArabic') },
  });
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
