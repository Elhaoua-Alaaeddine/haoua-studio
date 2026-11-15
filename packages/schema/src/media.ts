import type { CourseMusic } from '@haoua/course-format';
import type { Migration } from './migrations';

/**
 * The course's music and expiry date (stage U, ADR 0025), kept with the course settings.
 */

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A date as `YYYY-MM-DD`, or null for anything else. */
export function readDate(value: unknown): string | null {
  if (typeof value !== 'string' || !DATE.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
    ? value
    : null;
}

/**
 * How imported sound is converted (stage Z, ADR 0031): its bitrate, 48 kbit/s as our courses
 * publish, and whether loudness is evened out across recordings. Kept with the project's
 * settings for the editor; the published course never needs it.
 */
export interface AudioImport {
  kbps: number;
  evenLoudness: boolean;
}

export const DEFAULT_AUDIO_IMPORT: AudioImport = { kbps: 48, evenLoudness: true };

/** The bitrates offered, in kbit/s. */
export const AUDIO_BITRATES = [32, 48, 64, 96, 128] as const;

export function readAudioImport(value: unknown): AudioImport {
  const stored = (value ?? {}) as Partial<AudioImport>;
  return {
    kbps: AUDIO_BITRATES.includes(stored.kbps as (typeof AUDIO_BITRATES)[number])
      ? (stored.kbps as number)
      : DEFAULT_AUDIO_IMPORT.kbps,
    evenLoudness:
      typeof stored.evenLoudness === 'boolean'
        ? stored.evenLoudness
        : DEFAULT_AUDIO_IMPORT.evenLoudness,
  };
}

export function readMusic(value: unknown): CourseMusic | null {
  if (!value || typeof value !== 'object') return null;
  const { asset, volume, duck } = value as Record<string, unknown>;
  if (typeof asset !== 'string' || !asset) return null;
  return {
    asset,
    volume: typeof volume === 'number' && volume >= 0 && volume <= 1 ? volume : 0.4,
    duck: duck !== false,
  };
}

/**
 * Schema 12 (stage U): course settings can hold music, the seekbar's mode and an expiry date.
 * Plain values; the version stops older apps from publishing such a course without them.
 */
export const MEDIA_MIGRATION: Migration = {
  to: 12,
  description: 'Courses can have music, a seekbar setting and an expiry date',
  migrate() {},
};
