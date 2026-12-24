import { type Browser, chromium, expect, type Page } from '@playwright/test';

// The last release, driven over CDP for `pnpm test:older` (before 0.8.8): what each spec shares.

/** Set in playwright.older.config.ts. */
const OLDER_DEBUG_PORT = 9224;

/** What the specs read of a course.json. */
export interface Saved {
  slides: Array<{
    id: string;
    title: Record<string, string>;
    base: Layer;
    layers: Layer[];
  }>;
  settings: {
    variants?: Array<{ tag: string }>;
    addedLanguages?: Array<{ tag: string; font?: string }>;
    fontFiles?: Record<string, { asset: string }>;
    fonts?: Record<string, string>;
    customFonts?: Array<{ family: string; faces: Array<{ asset: string; weight: number }> }>;
  };
}

/** Rich text as course.json keeps it: paragraphs of runs, each with its marks. */
export type RichText = Array<{
  type: string;
  content?: Array<{ type: string; text?: string; marks?: { font?: string } }>;
}>;

/** A slide's layer: its objects, a text box's words by language. */
export interface Layer {
  objects: Array<{ id: string; content?: Record<string, RichText> }>;
}

/** A client profile, as `kit.json` holds it. */
export interface Profile {
  name: string;
  clientName: Record<string, string>;
  fonts: Record<string, string>;
  customFonts?: Array<{ family: string; faces: Array<{ asset: string; weight: number }> }>;
}

/** The client a course was made for, kept beside course.json. */
export interface ClientCopy {
  id: string;
  name: string;
  version: number;
}

/** `packages/schema/src/test-courses.ts`, loaded by Vite (tsc keeps to this folder). */
export interface Courses {
  courseWithDialect(
    arabicAsset: string,
    emiratiAsset: string,
  ): { update: Uint8Array; course: Saved; slideId: string };
  courseWithAddedLanguage(
    arabicAsset: string,
    urduAsset: string,
    fontAsset: string,
  ): { update: Uint8Array; course: Saved; slideId: string };
  courseWithCustomFonts(files: Record<string, { key: string; bytes: number }>): {
    update: Uint8Array;
    course: Saved;
    client: ClientCopy | null;
    slideId: string;
  };
  profileWithBrandFont(): { kit: Profile };
  courseFromProject(
    reply: Uint8Array,
    options?: { snapshotsOnly?: boolean },
  ): { course: Saved; client: ClientCopy | null; snapshots: number; updates: number };
  /** `packages/schema/src/profile.ts`: a kit.json as this version reads it. */
  parseProfile(value: unknown): Profile;
}

export let browser: Browser;
/** Vite as Vitest runs it, typed here so tsc keeps Node's own types out of the e2e folder. */
interface Vite {
  ssrLoadModule(url: string): Promise<unknown>;
  close(): Promise<void>;
}
let vite: Vite;
export let courses: Courses;
/** `e2e/older/files.mjs`: files a newer version wrote into a project. */
export interface Files {
  writeAsset(root: string, ext: string, bytes: Uint8Array): string;
  readAsset(root: string, key: string): number[] | null;
  repoFile(path: string): number[];
  writeKit(
    folder: string,
    fileName: string,
    kit: unknown,
    entries: Record<string, number[]>,
  ): string;
  readKit(path: string): Record<string, number[]>;
  kitsIn(folder: string): string[];
  olderVersion(): string;
}
export let files: Files;

export async function connect(): Promise<void> {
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
  courses = {
    ...((await vite.ssrLoadModule('/packages/schema/src/test-courses.ts')) as object),
    parseProfile: ((await vite.ssrLoadModule('/packages/schema/src/profile.ts')) as Courses)
      .parseProfile,
  } as Courses;
  files = (await vite.ssrLoadModule('/e2e/older/files.mjs')) as Files;
}

export async function disconnect(): Promise<void> {
  await browser?.close();
  await vite?.close();
}

/** The release's editor window, once start-up has settled. */
export async function editorWindow(): Promise<Page> {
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

export type Invoke = (command: string, args?: unknown, options?: unknown) => Promise<unknown>;

export function call(page: Page, name: string, args: Record<string, unknown> = {}) {
  return page.evaluate(
    ({ name, args }) =>
      (window as unknown as { __TAURI_INTERNALS__: { invoke: Invoke } }).__TAURI_INTERNALS__.invoke(
        name,
        args,
      ),
    { name, args },
  );
}

export function callWithBytes(page: Page, name: string, bytes: Uint8Array, fileName?: string) {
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

/** A course made by this version, with the release's own asset keys. */
export interface Made {
  update: Uint8Array;
  course: Saved;
  slideId: string;
}

/**
 * A course made by this version goes through the release as an author would use it: the project
 * made by the release's own storage with `assets` imported, 199 empty updates more so the release
 * compacts it on opening, opened from the recent list, the slide "Lock it" renamed "Lock it
 * now" in English, `edit` if given, F8 twice, then Ctrl+S. What it saved, all of it and its
 * snapshots alone.
 */
export async function roundTrip(
  page: Page,
  name: string,
  ids: { project: string; session: string },
  assets: ReadonlyArray<{ name: string; bytes: Uint8Array }>,
  make: (keys: string[], root: string) => Made,
  edit?: (page: Page) => Promise<void>,
): Promise<{
  before: Saved;
  saved: { course: Saved; client: ClientCopy | null; snapshots: number };
  snapshot: { course: Saved };
  slideId: string;
  keys: string[];
  root: string;
}> {
  const projects = String(await call(page, 'projects_folder'));
  expect(projects).toContain('haoua-older-test-');
  const info = (await call(page, 'create_project', {
    parent: projects,
    project: {
      name,
      projectId: ids.project,
      schemaVersion: 18,
      createdAt: '2026-12-18T00:00:00Z',
    },
    sessionId: ids.session,
  })) as { manifestPath: string; root: string; manifest: { name: string } };
  const keys: string[] = [];
  for (const asset of assets) {
    const imported = (await callWithBytes(page, 'import_asset_bytes', asset.bytes, asset.name)) as {
      key: string;
    };
    keys.push(imported.key);
  }
  const { update, course: before, slideId } = make(keys, info.root);
  await callWithBytes(page, 'append_update', update);
  for (let more = 0; more < 199; more++) {
    await callWithBytes(page, 'append_update', new Uint8Array([0, 0]));
  }
  await call(page, 'close_project');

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
  const home = page.getByRole('button', { name: new RegExp(name) });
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

  await page.getByRole('option', { name: /Lock it/ }).click();
  const title = page
    .getByRole('complementary', { name: 'Properties' })
    .getByLabel('Title in English');
  await title.fill('Lock it now');
  await title.press('Enter');
  await expect(page.getByRole('option', { name: /Lock it now/ })).toBeVisible();
  await edit?.(page);
  await page.keyboard.press('F8');
  await page.keyboard.press('F8');
  await page.keyboard.press('Control+s');
  let saved: { course: Saved; client: ClientCopy | null; snapshots: number; updates: number } = {
    course: before,
    client: null,
    snapshots: 0,
    updates: 0,
  };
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
  return { before, saved, snapshot, slideId, keys, root: info.root };
}

/** How many bytes the release serves for an asset. */
export function assetSize(page: Page, key: string): Promise<number> {
  return page.evaluate(
    async (key) =>
      (
        (await (
          window as unknown as { __TAURI_INTERNALS__: { invoke: Invoke } }
        ).__TAURI_INTERNALS__.invoke('read_asset', { key })) as ArrayBuffer
      ).byteLength,
    key,
  );
}
