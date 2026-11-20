import { type Browser, expect, type Page, test } from '@playwright/test';
import { testClip } from '../test-clips';
import { TEST_VIDEO_BASE64 } from '../test-video';
import { command, connectToApp, editorWindow } from './app';

// The real desktop app (pnpm test:app): converting files as they come in (stage Z, ADR 0031), with
// Haoua's own FFmpeg build from vendor/ffmpeg, which the app runs only once its checksums match.
// A WAV becomes 48 kbit/s AAC in an M4A, a MOV an MP4 made by Windows' encoders, an MP4 is kept, and
// Cancel stops a conversion. The input files are written to the throwaway folder.

let browser: Browser;

test.beforeAll(async () => {
  browser = await connectToApp();
});

test.afterAll(async () => {
  await browser?.close();
});

/** Node's file functions; the e2e sources have no Node types. */
const fs = (
  globalThis as unknown as {
    process: { getBuiltinModule(name: string): unknown };
  }
).process.getBuiltinModule('node:fs') as {
  mkdirSync(path: string, options: { recursive: boolean }): void;
  writeFileSync(path: string, data: Uint8Array): void;
};
const temp = (globalThis as unknown as { process: { env: Record<string, string> } }).process.env
  .HAOUA_APP_TEMP as string;

interface Converted {
  key: string;
  name: string;
  ext: string;
  mime: string;
  durationMs: number;
  width: number | null;
  converted: boolean;
}

/**
 * Calls convert_media as the editor does, with a progress channel made the way Tauri's own
 * Channel is (a callback, sent as "__CHANNEL__:<id>"). With `cancelAfterFirst`, Cancel is pressed
 * when the first progress arrives.
 */
function convert(
  editor: Page,
  request: {
    job: string;
    source: string;
    kind: 'video' | 'voice' | 'music';
    asset?: string;
    name?: string;
  },
  cancelAfterFirst = false,
) {
  return editor.evaluate(
    async ({ request, cancelAfterFirst }) => {
      const tauri = (
        window as unknown as {
          __TAURI_INTERNALS__: {
            invoke(command: string, args: unknown): Promise<unknown>;
            transformCallback(callback: (message: unknown) => void, once?: boolean): number;
          };
        }
      ).__TAURI_INTERNALS__;
      const seen: number[] = [];
      const id = tauri.transformCallback((message) => {
        const value =
          typeof message === 'number'
            ? message
            : Number((message as { message?: unknown }).message ?? Number.NaN);
        // Tauri closes a channel with an "end" message of its own, which isn't progress.
        if (Number.isNaN(value)) return;
        seen.push(value);
        if (cancelAfterFirst && seen.length === 1) {
          void tauri.invoke('cancel_media', { job: request.job });
        }
      });
      try {
        const result = await tauri.invoke('convert_media', {
          request: { ...request, kbps: 48, evenLoudness: true },
          onProgress: `__CHANNEL__:${id}`,
        });
        return { ok: true as const, result: result as Converted, seen };
      } catch (error) {
        return { ok: false as const, error: String(error), seen };
      }
    },
    { request, cancelAfterFirst },
  );
}

test('files are converted as they come in, with progress, and Cancel stops a conversion', async () => {
  const editor = await editorWindow(browser);
  const projects = String((await command(editor, 'projects_folder')).value);
  expect(projects).toContain('haoua-app-test-');
  const created = await command(editor, 'create_project', {
    parent: projects,
    project: {
      name: 'Media check',
      projectId: 'appMediaChk1',
      schemaVersion: 16,
      createdAt: '2026-11-15T00:00:00Z',
    },
    sessionId: 'appMediaChk1Sess',
  });
  expect(created.ok).toBe(true);

  const inputs = `${temp}\\inputs`;
  fs.mkdirSync(inputs, { recursive: true });
  const video = Uint8Array.from(atob(TEST_VIDEO_BASE64), (c) => c.charCodeAt(0));
  fs.writeFileSync(`${inputs}\\S04_01_en.wav`, testClip(4, 'tone'));
  fs.writeFileSync(`${inputs}\\long.wav`, testClip(90, 'tone'));
  fs.writeFileSync(`${inputs}\\Welcome.mov`, video);
  fs.writeFileSync(`${inputs}\\Welcome.mp4`, video);

  const voice = await convert(editor, {
    job: 'voice1',
    source: `${inputs}\\S04_01_en.wav`,
    kind: 'voice',
  });
  expect(voice.ok, voice.ok ? '' : voice.error).toBe(true);
  if (voice.ok) {
    expect(voice.result).toMatchObject({
      name: 'S04_01_en.m4a',
      mime: 'audio/mp4',
      converted: true,
    });
    expect(voice.result.durationMs).toBeGreaterThan(3800);
    expect(voice.result.durationMs).toBeLessThan(4300);
    expect(voice.seen.length).toBeGreaterThan(1);
    expect(voice.seen.at(-1)).toBe(1);

    // A file already in the project, by its key (decision 58: sound that went in
    // unconverted is converted later); a key can't name another folder.
    expect((await command(editor, 'media_encoders_available')).value).toBe(true);
    const again = await convert(editor, {
      job: 'voice2',
      source: '',
      asset: voice.result.key,
      name: 'S04_01_en.wav',
      kind: 'voice',
    });
    expect(again.ok, again.ok ? '' : again.error).toBe(true);
    if (again.ok) expect(again.result).toMatchObject({ name: 'S04_01_en.m4a', converted: true });
    const outside = await convert(editor, {
      job: 'voice3',
      source: '',
      asset: '../../secret.wav',
      kind: 'voice',
    });
    expect(outside).toMatchObject({ ok: false, error: "That file isn't in the project." });
  }

  const mov = await convert(editor, {
    job: 'video1',
    source: `${inputs}\\Welcome.mov`,
    kind: 'video',
  });
  expect(mov.ok, mov.ok ? '' : mov.error).toBe(true);
  if (mov.ok) {
    expect(mov.result).toMatchObject({
      name: 'Welcome.mp4',
      mime: 'video/mp4',
      width: 160,
      converted: true,
    });
  }

  const mp4 = await convert(editor, {
    job: 'video2',
    source: `${inputs}\\Welcome.mp4`,
    kind: 'video',
  });
  expect(mp4.ok && mp4.result.converted).toBe(false);

  const cancelled = await convert(
    editor,
    { job: 'long1', source: `${inputs}\\long.wav`, kind: 'voice' },
    true,
  );
  expect(cancelled.ok).toBe(false);
  if (!cancelled.ok) expect(cancelled.error).toBe('cancelled');
});
