import { useEffect, useState } from 'react';

/** How long work may take before the editor says it is working (checklist: over 100 ms). */
export const PROGRESS_DELAY_MS = 100;

/**
 * Runs `work`; if it takes longer than 100 ms, `show(working)` says so, so the author never
 * wonders whether a click did anything. Quick work shows nothing, so nothing flickers. When
 * the working message was shown and `finished` is given, its message replaces it. What the
 * work returns, or throws, comes back as it is.
 */
export async function withProgress<T>(
  show: (text: string) => void,
  working: string,
  work: () => Promise<T>,
  finished?: (result: T) => string,
): Promise<T> {
  let shown = false;
  const timer = setTimeout(() => {
    shown = true;
    show(working);
  }, PROGRESS_DELAY_MS);
  try {
    const result = await work();
    if (shown && finished) show(finished(result));
    return result;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * True once `busy` has lasted longer than 100 ms, so a progress message shows for slow work
 * only and quick work doesn't flicker.
 */
export function useSlowBusy(busy: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) {
      setSlow(false);
      return;
    }
    const timer = setTimeout(() => setSlow(true), PROGRESS_DELAY_MS);
    return () => clearTimeout(timer);
  }, [busy]);
  return busy && slow;
}
