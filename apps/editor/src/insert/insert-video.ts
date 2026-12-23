import type { Asset, LanguageId } from '@haoua/course-format';
import { type CourseDoc, type ObjectAddress, parseCaptionFile } from '@haoua/schema';
import { t } from '../i18n';
import { convertWithProgress } from '../media/media-jobs';
import { fileName } from '../platform/paths';
import { type ImportedAsset, MediaCancelled, type Platform } from '../platform/platform';
import type { Point } from '../stage/geometry';
import { placePicture, type Size } from '../stage/pictures';

// Video (stage Y, ADR 0030): an MP4 copied into the project, measured by the webview that will
// play it, with a frame of it kept as its poster. Other formats are converted to MP4 on the way
// in by Haoua's FFmpeg build (stage Z, ADR 0031), with progress and Cancel.

const VIDEO_TYPES = new Set(['mp4', 'm4v', 'mov', 'avi', 'wmv', 'mkv']);

export function isVideo(path: string): boolean {
  const match = /\.([^.\\/]+)$/.exec(path);
  return !!match?.[1] && VIDEO_TYPES.has(match[1].toLowerCase());
}

export interface VideoTarget {
  course: CourseDoc;
  platform: Platform;
  slideId: string;
  layerId: string;
  stage: Size;
}

interface Probe {
  durationMs: number;
  size: Size;
  /** A frame from early in the video, as PNG; null when the webview wouldn't hand it over. */
  poster: Uint8Array | null;
}

const once = (video: HTMLVideoElement, event: string, timeoutMs: number) =>
  new Promise<boolean>((resolve) => {
    const done = (ok: boolean) => {
      clearTimeout(timer);
      video.removeEventListener(event, onEvent);
      video.removeEventListener('error', onError);
      resolve(ok);
    };
    const onEvent = () => done(true);
    const onError = () => done(false);
    const timer = setTimeout(() => done(false), timeoutMs);
    video.addEventListener(event, onEvent);
    video.addEventListener('error', onError);
  });

/**
 * Loads the video as the player will, to learn its length and size and to take a poster frame.
 * A file the webview can't play (another codec inside the MP4, or not a video at all) is
 * refused here, in words, not found out by learners.
 */
export async function probeVideo(url: string): Promise<Probe> {
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'auto';
  // Lets the frame be read back for the poster.
  video.crossOrigin = 'anonymous';
  video.src = url;
  try {
    if (!(await once(video, 'loadeddata', 20_000)) || video.videoWidth === 0) {
      throw new Error(t('video.cantPlay'));
    }
    // A recording with no length in its header finds it when sent to its end.
    if (!Number.isFinite(video.duration)) {
      video.currentTime = Number.MAX_SAFE_INTEGER;
      await once(video, 'durationchange', 5000);
    }
    const seconds = Number.isFinite(video.duration) ? video.duration : 0;
    const size = { width: video.videoWidth, height: video.videoHeight };
    let poster: Uint8Array | null = null;
    try {
      // Past the fade-in or black frame many videos open with.
      video.currentTime = Math.min(1, seconds / 4);
      await once(video, 'seeked', 5000);
      const canvas = document.createElement('canvas');
      canvas.width = size.width;
      canvas.height = size.height;
      canvas.getContext('2d')?.drawImage(video, 0, 0, size.width, size.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (blob) poster = new Uint8Array(await blob.arrayBuffer());
    } catch {
      // No poster: the video shows its own first frame.
    }
    return { durationMs: Math.round(seconds * 1000), size, poster };
  } finally {
    video.removeAttribute('src');
    video.load();
  }
}

interface ImportedVideo {
  asset: ImportedAsset;
  poster: ImportedAsset | null;
  probe: Probe;
}

/** Copies a video into the project and registers it, and its poster frame, with their sizes. */
async function importVideo(
  course: CourseDoc,
  platform: Platform,
  path: string,
): Promise<ImportedVideo> {
  if (!isVideo(path)) throw new Error(t('video.unsupported'));
  const asset = await convertWithProgress(
    platform,
    { source: path, kind: 'video', ...course.audioImport() },
    fileName(path),
  );
  const probe = await probeVideo(platform.assetUrl(asset.key));
  const registered: Asset = { ...asset, ...probe.size, durationMs: probe.durationMs };
  let poster: ImportedAsset | null = null;
  if (probe.poster) {
    poster = await platform.importAssetBytes(probe.poster, `${fileName(path, true)}-poster.png`);
  }
  course.transact(() => {
    course.registerAsset(registered);
    if (poster) course.registerAsset({ ...poster, ...probe.size });
  });
  return { asset, poster, probe };
}

/** In words for the author; nothing for a conversion the author cancelled. */
function problemWith(path: string, error: unknown): string | null {
  if (error instanceof MediaCancelled) return null;
  const reason = error instanceof Error ? error.message : String(error);
  return t('video.failed', { name: fileName(path), reason });
}

/**
 * Adds a video to a slide, sized to fit and placed at `at` or the middle of the stage. It
 * plays with the timeline, from the timeline's start; a timeline shorter than the video is
 * lengthened to hold it.
 */
export async function insertVideo(
  target: VideoTarget,
  path: string,
  at?: Point,
): Promise<{ added: string | null; problem: string | null }> {
  try {
    const { course, slideId, layerId } = target;
    const { asset, poster, probe } = await importVideo(course, target.platform, path);
    let added = '';
    course.transact(() => {
      added = course.addObject(slideId, layerId, {
        type: 'video',
        name: fileName(path, true),
        rect: placePicture(probe.size, target.stage, at),
        media: { base: asset.key },
        poster: { base: poster?.key ?? null },
      });
      if (probe.durationMs > course.timelineDuration(slideId, layerId)) {
        course.setTimelineDuration(slideId, layerId, probe.durationMs);
      }
    });
    return { added, problem: null };
  } catch (error) {
    return { added: null, problem: problemWith(path, error) };
  }
}

/**
 * Puts another file in a video: the shared one, or one language's own version. Its poster
 * frame comes with it.
 */
export async function replaceVideo(
  course: CourseDoc,
  platform: Platform,
  address: ObjectAddress,
  variant: 'base' | LanguageId,
  path: string,
): Promise<string | null> {
  try {
    const { asset, poster, probe } = await importVideo(course, platform, path);
    course.transact(() => {
      course.setMedia(address, variant, asset.key);
      if (poster || variant !== 'base') course.setPoster(address, variant, poster?.key ?? null);
      // As when it is inserted: a timeline shorter than the video is lengthened to hold it, so
      // a video put in an empty place (a scenario video, stage AE) plays to its end.
      const { slideId, layerId } = address;
      if (probe.durationMs > course.timelineDuration(slideId, layerId)) {
        course.setTimelineDuration(slideId, layerId, probe.durationMs);
      }
    });
    return null;
  } catch (error) {
    return problemWith(path, error);
  }
}

/** Reads a WebVTT or SubRip file into a video's captions for one language, any course language. */
export async function importCaptions(
  course: CourseDoc,
  platform: Platform,
  address: ObjectAddress,
  language: LanguageId,
  path: string,
): Promise<{ count: number; skipped: number; problem: string | null }> {
  try {
    const { captions, skipped } = parseCaptionFile(await platform.readCaptionFile(path));
    if (captions.length === 0) {
      return { count: 0, skipped, problem: t('video.noCaptionsInFile', { name: fileName(path) }) };
    }
    course.setVideoCaptions(address, language, captions);
    return { count: captions.length, skipped, problem: null };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { count: 0, skipped: 0, problem: reason };
  }
}
