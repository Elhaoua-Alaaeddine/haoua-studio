import { useSyncExternalStore } from 'react';
import {
  type ConvertedMedia,
  MediaCancelled,
  type MediaRequest,
  type Platform,
} from '../platform/platform';

export { MediaCancelled as ConversionCancelled };

/**
 * Conversions running now (stage Z, ADR 0031), for the progress panel: what each is, how far it
 * has got, and Cancel. Video, recordings and music all convert through here.
 */
export interface MediaJob {
  id: string;
  /** The file's name, as the author knows it. */
  name: string;
  /** "3 of 12" when several files go one after the other. */
  position?: { index: number; count: number };
  fraction: number;
  /**
   * Where it shows: at the bottom of the window, or in the dialog that started it, since a modal
   * dialog keeps the author from reaching anything else.
   */
  place: 'window' | 'dialog';
  cancel(): void;
}

let jobs: readonly MediaJob[] = [];
const listeners = new Set<() => void>();

function publish(next: readonly MediaJob[]): void {
  jobs = next;
  for (const listener of listeners) listener();
}

function update(id: string, change: Partial<MediaJob>): void {
  publish(jobs.map((job) => (job.id === id ? { ...job, ...change } : job)));
}

/** Converts a file, showing it in the progress panel until it is done, failed or cancelled. */
export async function convertWithProgress(
  platform: Platform,
  request: MediaRequest,
  name: string,
  options: { position?: { index: number; count: number }; place?: 'window' | 'dialog' } = {},
): Promise<ConvertedMedia> {
  const { position, place = 'window' } = options;
  const running = platform.convertMedia(request, (fraction) => update(running.job, { fraction }));
  publish([
    ...jobs,
    {
      id: running.job,
      name,
      ...(position ? { position } : {}),
      fraction: 0,
      place,
      cancel: () => void platform.cancelMedia(running.job),
    },
  ]);
  try {
    return await running.done;
  } finally {
    publish(jobs.filter((job) => job.id !== running.job));
  }
}

export function useMediaJobs(): readonly MediaJob[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => jobs,
  );
}
