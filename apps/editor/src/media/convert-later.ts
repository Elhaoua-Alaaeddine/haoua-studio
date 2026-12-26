import type { CourseDoc } from '@haoua/schema';
import { t } from '../i18n';
import { joinMessages } from '../lib/message';
import { MediaCancelled, type Platform } from '../platform/platform';
import { convertWithProgress } from './media-jobs';

/**
 * Sound that went in unconverted on a PC without Windows' media encoders (decision 58) is
 * converted when the project is opened on one that has them: each file in turn, in the
 * progress panel with Cancel, then put in place of the original wherever it is used, one undo
 * step each. Returns what to tell the author, or null when there was nothing to do.
 */
export async function convertUnconverted(
  platform: Platform,
  course: CourseDoc,
  commit: <T>(change: () => T) => T,
): Promise<{ text: string; tone: 'info' | 'problem' } | null> {
  const marked = course.unconvertedAssets();
  if (marked.length === 0) return null;
  if (!(await platform.mediaEncodersAvailable())) return null;
  const music = course.musicAsset();
  const settings = course.audioImport();
  let converted = 0;
  const problems: string[] = [];
  for (const [index, asset] of marked.entries()) {
    try {
      const result = await convertWithProgress(
        platform,
        {
          source: '',
          asset: asset.key,
          name: asset.name,
          kind: asset.key === music ? 'music' : 'voice',
          ...settings,
        },
        asset.name,
        { position: { index: index + 1, count: marked.length } },
      );
      if (result.encodersMissing) break;
      const {
        durationMs: measured,
        width: _w,
        height: _h,
        converted: _c,
        encodersMissing: _e,
        ...stored
      } = result;
      const durationMs = measured || asset.durationMs;
      commit(() =>
        course.replaceSoundAsset(asset.key, {
          ...stored,
          ...(durationMs ? { durationMs } : {}),
        }),
      );
      converted += 1;
    } catch (error) {
      if (error instanceof MediaCancelled) break;
      problems.push(
        t('media.convertLaterFailed', {
          name: asset.name,
          reason: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }
  if (problems.length) return { text: joinMessages(problems), tone: 'problem' };
  if (converted === 0) return null;
  return { text: t('media.convertedLater', { count: converted }), tone: 'info' };
}
