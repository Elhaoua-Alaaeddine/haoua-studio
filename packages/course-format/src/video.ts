import type { Asset, Language, VideoObject } from './types';
import { resolveMedia } from './types';

/** The length of a video in a language, from its file's record; 0 when it isn't known. */
export function videoDurationMs(
  assets: readonly Asset[],
  video: VideoObject,
  language: Language,
): number {
  const key = resolveMedia(video.media, language);
  return assets.find((asset) => asset.key === key)?.durationMs ?? 0;
}
