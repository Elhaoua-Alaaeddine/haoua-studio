import { type Browser, chromium, expect, type Page, test } from '@playwright/test';
import { testClip } from '../test-clips';

// Before 0.8.8: a course with a dialect, made by this version, opened in the last release
// (0.8.7, which knows nothing of dialects), edited there and saved. The dialect's settings,
// words and recordings must come back exactly as they were; only the edit changes.

/** Set in playwright.older.config.ts. */
const OLDER_DEBUG_PORT = 9224;

/** What the spec reads of a course.json. */
interface Saved {
  slides: Array<{ id: string; title: Record<string, string> }>;
  settings: { variants?: Array<{ tag: string }> };
}

/** `packages/schema/src/test-courses.ts`, loaded by Vite (tsc keeps to this folder). */
interface Courses {
  courseWithDialect(
    arabicAsset: string,
    emiratiAsset: string,
  ): { update: Uint8Array; course: Saved; slideId: string };
  courseFromProject(
    reply: Uint8Array,
    options?: { snapshotsOnly?: boolean },
  ): { course: Saved; snapshots: number; updates: number };
}

let browser: Browser;
/** Vite as Vitest runs it, typed here so tsc keeps Node's own types out of the e2e folder. */
interface Vite {
  ssrLoadModule(url: string): Promise<unknown>;
  close(): Promise<void>;
}
let vite: Vite;
let courses: Courses;

test.beforeAll(async () => {
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${OLDER_DEBUG_PORT}`);
  // This version's course code, loaded as Vitest loads it (its JSON imports need Vite).
  const vitest = 'vitest/node';
  const { createViteServer } = (await import(vitest)) as {
    createViteServer(config: object): Promise<Vite>;
  };
  vite = await createViteServer({
    configFile: false,
    appType: 'custom',
    logLevel: 'error',
    server: { middlewareMode: true, hmr: false },
  });
  courses = (await vite.ssrLoadModule('/packages/schema/src/test-courses.ts')) as Courses;
});

test.afterAll(async () => {
  await browser?.close();
  await vite?.close();
});

/** The release's editor window, once start-up has settled. */
async function editorWindow(): Promise<Page> {
  const find = () =>
    browser
      .contexts()[0]
      ?.pages()
      .find((page) => /^(https?:\/\/tauri\.localhost|tauri:)/.test(page.url()));
  await expect.poll(() => find()?.url() ?? '', { timeout: 60_000 }).toMatch(/tauri/);
  const page = find();
  if (!page) throw new Error('The editor window was not found.');
  await settled(page);
  return page;
}

async function settled(page: Page) {
  await page.waitForFunction(
    () =>
      document.querySelector(
        '[role="listbox"][aria-label="Slides in course order"] [role="option"]',
      ) ||
      [...document.querySelectorAll('button')].some(
        (button) => button.textContent?.trim() === 'New project…' && !button.disabled,
      ),
    undefined,
    { timeout: 60_000 },
  );
}

type Invoke = (command: string, args?: unknown, options?: unknown) => Promise<unknown>;

function call(page: Page, name: string, args: Record<string, unknown> = {}) {
  return page.evaluate(
    ({ name, args }) =>
      (window as unknown as { __TAURI_INTERNALS__: { invoke: Invoke } }).__TAURI_INTERNALS__.invoke(
        name,
        args,
      ),
    { name, args },
  );
}

function callWithBytes(page: Page, name: string, bytes: Uint8Array, fileName?: string) {
  return page.evaluate(
    ({ name, bytes, fileName }) =>
      (window as unknown as { __TAURI_INTERNALS__: { invoke: Invoke } }).__TAURI_INTERNALS__.invoke(
        name,
        new Uint8Array(bytes),
        fileName ? { headers: { 'x-file-name': encodeURIComponent(fileName) } } : undefined,
      ),
    { name, bytes: [...bytes], fileName },
  );
}

test('a course with a dialect opens, is edited and saved in the last release, and keeps its dialect', async () => {
  const page = await editorWindow();
  const projects = String(await call(page, 'projects_folder'));
  expect(projects).toContain('haoua-older-test-');

  // The project, made through the release's own storage, with two recordings in it.
  const info = (await call(page, 'create_project', {
    parent: projects,
    project: {
      name: 'Dialect course',
      projectId: 'olderProj001',
      schemaVersion: 18,
      createdAt: '2026-12-18T00:00:00Z',
    },
    sessionId: 'olderSess001',
  })) as { manifestPath: string; root: string; manifest: { name: string } };
  const asset = async (name: string, seconds: number) =>
    (
      (await callWithBytes(page, 'import_asset_bytes', testClip(seconds, 'tone'), name)) as {
        key: string;
      }
    ).key;
  const arabicAsset = await asset('Slide 1 ARB.wav', 2);
  const emiratiAsset = await asset('Slide 1 EMI.wav', 3);
  const { update, course: before, slideId } = courses.courseWithDialect(arabicAsset, emiratiAsset);
  await callWithBytes(page, 'append_update', update);
  // 199 empty updates more, so the release compacts the project when it opens it: its snapshot
  // is its whole document written again (200 updates, as 0.8.7's session counts them).
  for (let more = 0; more < 199; more++) {
    await callWithBytes(page, 'append_update', new Uint8Array([0, 0]));
  }
  await call(page, 'close_project');
  expect(before.settings.variants).toHaveLength(1);

  // Opened from the home screen's recent list, as an author would.
  await page.evaluate(
    ({ entry }) => localStorage.setItem('haoua.recentProjects', JSON.stringify([entry])),
    {
      entry: {
        name: info.manifest.name,
        manifestPath: info.manifestPath,
        folder: info.root,
        openedAt: new Date().toISOString(),
      },
    },
  );
  await page.reload();
  const home = page.getByRole('button', { name: /Dialect course/ });
  if (
    !(await home
      .first()
      .isVisible()
      .catch(() => false))
  ) {
    // The release reopened the sample: back to the home screen.
    await page.getByRole('button', { name: 'Project', exact: true }).click();
    await page.getByRole('menuitem', { name: /Close project|Home/ }).click();
  }
  await home.first().click();
  await expect(page.getByRole('option', { name: /Lock it/ })).toBeVisible({ timeout: 30_000 });

  // In 0.8.7: the slide, its English title edited, Arabic shown, the timeline, then Ctrl+S.
  await page.getByRole('option', { name: /Lock it/ }).click();
  const title = page
    .getByRole('complementary', { name: 'Properties' })
    .getByLabel('Title in English');
  await title.fill('Lock it now');
  await title.press('Enter');
  await expect(page.getByRole('option', { name: /Lock it now/ })).toBeVisible();
  await page.keyboard.press('F8');
  await page.keyboard.press('F8');
  await page.keyboard.press('Control+s');
  // Saved: the update reaches the project folder.
  let saved = { course: before, snapshots: 0, updates: 0 };
  let snapshot = saved;
  await expect
    .poll(
      async () => {
        const reply = await page.evaluate(async () => {
          const bytes = (await (
            window as unknown as { __TAURI_INTERNALS__: { invoke: Invoke } }
          ).__TAURI_INTERNALS__.invoke('read_project')) as ArrayBuffer;
          return [...new Uint8Array(bytes)];
        });
        snapshot = courses.courseFromProject(new Uint8Array(reply), { snapshotsOnly: true });
        saved = courses.courseFromProject(new Uint8Array(reply));
        return saved.course.slides.find((each) => each.id === slideId)?.title.en;
      },
      { timeout: 30_000 },
    )
    .toBe('Lock it now');

  // Everything but the edit is as it was: the dialect, its names, words and recordings.
  const expected = structuredClone(before);
  const slide = expected.slides.find((each) => each.id === slideId);
  if (slide) slide.title.en = 'Lock it now';
  expect(saved.course).toEqual(expected);
  expect(saved.course.settings.variants?.map((each) => each.tag)).toEqual(['ar-AE']);
  // Compacted on opening, before the edit: the release's snapshot, read alone, is the course
  // as it was made, dialect and all. (The logs it replaces stay for 14 days, ADR 0005.)
  expect(saved.snapshots).toBe(1);
  expect(snapshot.course).toEqual(before);
  // Both recordings are still in the project, served by the release as it plays them.
  for (const [key, seconds] of [
    [arabicAsset, 2],
    [emiratiAsset, 3],
  ] as const) {
    const size = await page.evaluate(
      async (key) =>
        (
          (await (
            window as unknown as { __TAURI_INTERNALS__: { invoke: Invoke } }
          ).__TAURI_INTERNALS__.invoke('read_asset', { key })) as ArrayBuffer
        ).byteLength,
      key,
    );
    expect(size, key).toBe(testClip(seconds, 'tone').length);
  }
});
