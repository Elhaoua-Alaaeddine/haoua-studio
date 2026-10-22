import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROGRESS_DELAY_MS, withProgress } from './progress';

describe('withProgress', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('says it is working only when the work takes longer than 100 ms', async () => {
    vi.useFakeTimers();
    const show = vi.fn();
    const quick = withProgress(show, 'Working…', async () => 'done');
    await expect(quick).resolves.toBe('done');
    vi.advanceTimersByTime(PROGRESS_DELAY_MS * 2);
    expect(show).not.toHaveBeenCalled();

    let finish: (value: string) => void = () => {};
    const slow = withProgress(show, 'Working…', () => new Promise<string>((r) => (finish = r)));
    vi.advanceTimersByTime(PROGRESS_DELAY_MS + 1);
    expect(show).toHaveBeenCalledWith('Working…');
    finish('saved');
    await expect(slow).resolves.toBe('saved');
  });

  it('passes a failure on, and stops the timer', async () => {
    vi.useFakeTimers();
    const show = vi.fn();
    await expect(
      withProgress(show, 'Working…', async () => {
        throw new Error('the disk is full');
      }),
    ).rejects.toThrow('the disk is full');
    vi.advanceTimersByTime(PROGRESS_DELAY_MS * 2);
    expect(show).not.toHaveBeenCalled();
  });
});

describe('withProgress, finished', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('replaces the working message with what came of it, only when it was shown', async () => {
    vi.useFakeTimers();
    const show = vi.fn();
    await withProgress(
      show,
      'Adding…',
      async () => 2,
      (n) => `Added ${n}.`,
    );
    expect(show).not.toHaveBeenCalled();

    let finish: (value: number) => void = () => {};
    const slow = withProgress(
      show,
      'Adding…',
      () => new Promise<number>((r) => (finish = r)),
      (n) => `Added ${n}.`,
    );
    vi.advanceTimersByTime(PROGRESS_DELAY_MS + 1);
    finish(3);
    await slow;
    expect(show.mock.calls).toEqual([['Adding…'], ['Added 3.']]);
  });
});
