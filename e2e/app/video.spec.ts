import { type Browser, expect, type Page, test } from '@playwright/test';
import { TEST_VIDEO_BASE64, TEST_VIDEO_SECONDS } from '../test-video';
import { command, connectToApp, editorWindow } from './app';

// The real desktop app (pnpm test:app): video (stage Y, ADR 0030). WebView2 must take an MP4
// into a project, play it from the project folder and let the editor read a frame of it back
// for the poster; the preview's own protocol must serve it in byte ranges, so it can be moved
// through; and the caption-file command must be allowed to the editor and refuse other files.
// Everything goes to the throwaway projects folder.

let browser: Browser;

test.beforeAll(async () => {
  browser = await connectToApp();
});

test.afterAll(async () => {
  await browser?.close();
});

function importVideo(editor: Page, name: string) {
  return editor.evaluate(
    async ({ base64, name }) => {
      const tauri = (
        window as unknown as {
          __TAURI_INTERNALS__: {
            invoke(command: string, args: unknown, options: unknown): Promise<unknown>;
          };
        }
      ).__TAURI_INTERNALS__;
      const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
      return (await tauri.invoke('import_asset_bytes', bytes, {
        headers: { 'x-file-name': encodeURIComponent(name) },
      })) as { key: string; mime: string; ext: string };
    },
    { base64: TEST_VIDEO_BASE64, name },
  );
}

test('an MP4 goes into a project, plays from it, and gives up a frame for its poster', async () => {
  const editor = await editorWindow(browser);
  const projects = String((await command(editor, 'projects_folder')).value);
  expect(projects).toContain('haoua-app-test-');
  const created = await command(editor, 'create_project', {
    parent: projects,
    project: {
      name: 'Video check',
      projectId: 'appVideoChk1',
      schemaVersion: 15,
      createdAt: '2026-11-14T00:00:00Z',
    },
    sessionId: 'appVideoChk1Sess',
  });
  expect(created.ok).toBe(true);

  const asset = await importVideo(editor, 'Welcome.m4v');
  // .m4v is stored as what it is.
  expect(asset).toMatchObject({ mime: 'video/mp4', ext: 'mp4' });
  expect(asset.key).toMatch(/^[0-9a-f]{64}\.mp4$/);

  // As the editor measures a video it adds (insert-video.ts): through the asset protocol.
  const path = `${projects}\\Video check\\assets\\${asset.key}`;
  const probe = await editor.evaluate(async (path) => {
    const video = document.createElement('video');
    video.muted = true;
    video.preload = 'auto';
    video.crossOrigin = 'anonymous';
    video.src = `http://asset.localhost/${encodeURIComponent(path)}`;
    const loaded = await new Promise<boolean>((resolve) => {
      video.addEventListener('loadeddata', () => resolve(true));
      video.addEventListener('error', () => resolve(false));
      setTimeout(() => resolve(false), 15_000);
    });
    if (!loaded) return { loaded, error: video.error?.message ?? 'timeout' };
    video.currentTime = 1;
    await new Promise((resolve) => video.addEventListener('seeked', resolve, { once: true }));
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d')?.drawImage(video, 0, 0);
    let poster = 0;
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      poster = blob?.size ?? 0;
    } catch (error) {
      return { loaded, error: `poster: ${String(error)}` };
    }
    return {
      loaded,
      duration: video.duration,
      width: video.videoWidth,
      height: video.videoHeight,
      at: video.currentTime,
      poster,
    };
  }, path);
  expect(probe.error).toBeUndefined();
  expect(probe).toMatchObject({ loaded: true, width: 160, height: 90 });
  expect(probe.duration).toBeCloseTo(TEST_VIDEO_SECONDS, 0);
  expect(probe.at).toBeCloseTo(1, 1);
  // A real PNG came back: the frame wasn't withheld from the editor.
  expect(probe.poster).toBeGreaterThan(200);

  // The preview's protocol serves it in parts, so the player's video can be moved through:
  // a video in the preview page itself, loaded as the player loads it.
  await editor.evaluate(() => {
    const frame = document.createElement('iframe');
    frame.id = 'video-range-check';
    frame.src = 'http://haoua-preview.localhost/index.html';
    document.body.append(frame);
  });
  const preview = editor.frameLocator('#video-range-check');
  await expect(preview.locator('#haoua-course')).toBeAttached({ timeout: 20_000 });
  const moved = await preview.locator('body').evaluate(async (body, key) => {
    const element = document.createElement('video');
    element.muted = true;
    element.preload = 'auto';
    element.src = `assets/${key}`;
    body.append(element);
    const loaded = await new Promise<boolean>((resolve) => {
      element.addEventListener('loadeddata', () => resolve(true));
      element.addEventListener('error', () => resolve(false));
      setTimeout(() => resolve(false), 15_000);
    });
    if (!loaded) return { loaded, error: element.error?.message ?? 'timeout' };
    element.currentTime = 2;
    await new Promise((resolve) => element.addEventListener('seeked', resolve, { once: true }));
    return { loaded, at: element.currentTime, seekable: element.seekable.length > 0 };
  }, asset.key);
  expect(moved.error).toBeUndefined();
  expect(moved.seekable).toBe(true);
  expect(moved.at).toBeCloseTo(2, 1);
  await editor.evaluate(() => document.getElementById('video-range-check')?.remove());
});

test('the editor may read caption files, and only caption files', async () => {
  const editor = await editorWindow(browser);
  const projects = String((await command(editor, 'projects_folder')).value);
  const saved = await command(editor, 'save_text_file', {
    path: `${projects}\\notes`,
    contents: 'WEBVTT\n\n00:01.000 --> 00:02.000\nHello',
    kind: 'guide',
  });
  expect(saved.ok).toBe(true);
  const notCaptions = await command(editor, 'read_caption_file', { path: String(saved.value) });
  expect(notCaptions.ok).toBe(false);
  expect(notCaptions.value).toContain('WebVTT (.vtt) or SubRip (.srt)');
  const gone = await command(editor, 'read_caption_file', { path: `${projects}\\gone.vtt` });
  expect(gone.ok).toBe(false);
  expect(gone.value).toContain('could not open gone.vtt');
});
