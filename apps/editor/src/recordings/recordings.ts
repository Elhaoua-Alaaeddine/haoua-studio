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
import { withProgress } from '../lib/progress';
import { fileName, joinPath } from '../platform/paths';
import type { Platform } from '../platform/platform';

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
    }))
    .filter((slide) => slide.segments.length > 0);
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
    text: { en: t('recordings.column.english'), ar: t('recordings.column.arabic') },
    file: { en: t('recordings.column.englishFile'), ar: t('recordings.column.arabicFile') },
  });
  try {
    const path = await platform.exportRecordingList(table, output);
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
}

/**
 * Copies the matched recordings into the project, measures them and puts them on their
 * slides, then, when asked, times the slides' text to them: one undo step for the course.
 */
export async function importRecordings(
  platform: Platform,
  course: CourseDoc,
  matched: readonly MatchedRecording[],
  options: { timeText: boolean },
  commit: <T>(change: () => T) => T,
  notify: (text: string, kind?: 'info' | 'problem') => void,
): Promise<ImportResult> {
  const problems: string[] = [];
  const ready: Array<MatchedRecording & { asset: string; durationMs: number }> = [];
  await withProgress(notify, t('recordings.importing'), async () => {
    for (const recording of matched) {
      try {
        const asset = await platform.importAsset(recording.path);
        const durationMs = await measureAudio(platform.assetUrl(asset.key));
        course.registerAsset({ ...asset, durationMs });
        ready.push({ ...recording, asset: asset.key, durationMs });
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        problems.push(t('recordings.failed', { name: fileName(recording.path), reason }));
      }
    }
  });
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
  return { placed: ready.length, problems, timed };
}

export const LANGUAGE_WORD: Record<Language, Parameters<typeof t>[0]> = {
  en: 'script.english',
  ar: 'script.arabic',
};

/** The naming the import understands, for its help text. */
export const NAMING = RECORDING_NAMING;
