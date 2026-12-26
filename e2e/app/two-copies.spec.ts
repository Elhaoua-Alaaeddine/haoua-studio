import { type Browser, chromium, expect, type Page, test } from '@playwright/test';
import { command } from './app';

// One copy of Haoua per profile folder (ADR 0064). Real copies of the app, started here beside
// the one the other tests use, each on a throwaway profile and projects folder: copies with
// different profiles run at once and never reach each other, whatever file one is given; a
// second launch with the same profile hands its file over and ends.

/** Node's modules, typed by hand: the e2e sources have no Node types. */
interface Child {
  pid?: number;
  exitCode: number | null;
}
const host = (
  globalThis as unknown as {
    process: { env: Record<string, string | undefined>; getBuiltinModule(name: string): unknown };
  }
).process;
const { spawn, execFileSync } = host.getBuiltinModule('node:child_process') as {
  spawn(
    command: string,
    args: string[],
    options: { env: Record<string, string | undefined>; stdio: 'ignore' },
  ): Child;
  execFileSync(
    command: string,
    args: string[],
    options: { encoding?: 'utf8'; stdio?: 'ignore' },
  ): string;
};
const { cpSync, readFileSync, writeFileSync } = host.getBuiltinModule('node:fs') as {
  cpSync(from: string, to: string, options: { recursive: boolean }): void;
  readFileSync(path: string, encoding: 'utf8'): string;
  writeFileSync(path: string, text: string): void;
};
const { join } = host.getBuiltinModule('node:path') as { join(...parts: string[]): string };

/** Built by `tauri dev`, which the app tests start (see mcp.spec.ts). */
const EXE = join(host.env.CARGO_TARGET_DIR ?? 'target', 'debug', 'haoua-editor.exe');
/** This run's throwaway folder, set in playwright.app.config.ts. */
const TEMP = join(host.env.HAOUA_APP_TEMP ?? '', 'copies');
const SAMPLE = 'Phishing basics (sample)';

const started: Child[] = [];
const browsers: Browser[] = [];

/** Starts the app on the profile called `profile`, with a project file to open or none. */
function start(profile: string, port: number, file?: string): Child {
  const own = join(TEMP, profile);
  const child = spawn(EXE, file ? [file] : [], {
    stdio: 'ignore',
    env: {
      ...host.env,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
      WEBVIEW2_USER_DATA_FOLDER: join(own, 'webview2'),
      HAOUA_PROJECTS_DIR: join(own, 'projects'),
      HAOUA_AI_DIR: join(own, 'ai'),
      HAOUA_AI_PIPE: `${host.env.HAOUA_AI_PIPE}-${profile}`,
    },
  });
  started.push(child);
  return child;
}

/** The copy's window, once it shows the project called `name`. */
async function windowOf(port: number, name: string): Promise<Page> {
  let browser: Browser | undefined;
  await expect(async () => {
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  }).toPass({ timeout: 60_000 });
  if (!browser) throw new Error('unreachable');
  browsers.push(browser);
  const find = () =>
    browser
      ?.contexts()[0]
      ?.pages()
      .find((page) => page.url().startsWith('http://localhost:1420'));
  await expect.poll(() => Boolean(find()), { timeout: 60_000 }).toBe(true);
  const page = find() as Page;
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible({ timeout: 60_000 });
  return page;
}

/**
 * Minimizes the window of a process this test started, or says how it stands. By process ID,
 * and only the app's own window: a debug build has a console window as well.
 */
function onWindow(child: Child, what: 'minimize' | 'minimized' | 'front'): boolean {
  const script = `
Add-Type -TypeDefinition '
using System; using System.Text; using System.Runtime.InteropServices;
public static class Copy {
  delegate bool Each(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each each, IntPtr p);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint id);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr h, int how);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  public static bool Ask(uint id, string what) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, p) => {
      uint owner; GetWindowThreadProcessId(h, out owner);
      var name = new StringBuilder(64); GetClassName(h, name, 64);
      if (owner == id && IsWindowVisible(h) && name.ToString() == "Tauri Window") found = h;
      return found == IntPtr.Zero;
    }, IntPtr.Zero);
    if (found == IntPtr.Zero) throw new Exception("no window");
    if (what == "minimize") return ShowWindowAsync(found, 6);
    return what == "minimized" ? IsIconic(found) : GetForegroundWindow() == found;
  }
}'
[Copy]::Ask(${child.pid}, '${what}')`;
  return (
    execFileSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8' }).trim() ===
    'True'
  );
}
const minimized = (child: Child) => onWindow(child, 'minimized');

/** Keeps the files the window is asked to open by a later launch. */
const listen = (page: Page) =>
  page.evaluate(async () => {
    const w = window as unknown as {
      asked: string[];
      __TAURI_INTERNALS__: {
        invoke(command: string, args: unknown): Promise<unknown>;
        transformCallback(callback: (event: { payload: string }) => void): number;
      };
    };
    w.asked = [];
    await w.__TAURI_INTERNALS__.invoke('plugin:event|listen', {
      event: 'open-requested',
      target: { kind: 'Any' },
      handler: w.__TAURI_INTERNALS__.transformCallback((event) => w.asked.push(event.payload)),
    });
  });
const asked = (page: Page) => page.evaluate(() => (window as unknown as { asked: string[] }).asked);

/** A project of its own: a copy of `profile`'s sample, under another name. Its .haoua file. */
function projectCalled(name: string, profile: string): string {
  const folder = join(TEMP, name);
  cpSync(join(TEMP, profile, 'projects', SAMPLE), folder, { recursive: true });
  const manifest = join(folder, `${SAMPLE}.haoua`);
  const text = JSON.parse(readFileSync(manifest, 'utf8')) as { name: string };
  writeFileSync(manifest, JSON.stringify({ ...text, name }));
  return manifest;
}

const deviceId = (page: Page) =>
  command(page, 'device_id', { candidate: 'unusedDevice1', createdAt: '2026-12-26T00:00:00Z' });

test.afterAll(async () => {
  for (const browser of browsers) await browser.close();
  // Only the processes this test started, by their IDs.
  for (const child of started) {
    if (child.exitCode === null && child.pid)
      execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  }
});

test('copies with different profiles run at once and never reach each other', async () => {
  // Two at the same moment. Each opens its own sample, as a first launch does.
  const one = start('one', 9225);
  const two = start('two', 9226);
  const [first, second] = await Promise.all([windowOf(9225, SAMPLE), windowOf(9226, SAMPLE)]);
  expect([one.exitCode, two.exitCode]).toEqual([null, null]);
  // Two devices, so a project both open never has two writers for one device (ADR 0005).
  const ids = [await deviceId(first), await deviceId(second)];
  expect(ids.map((id) => id.ok)).toEqual([true, true]);
  expect(ids[0]?.value).not.toBe(ids[1]?.value);

  await Promise.all([listen(first), listen(second)]);
  for (const copy of [one, two]) {
    onWindow(copy, 'minimize');
    await expect.poll(() => minimized(copy)).toBe(true);
  }

  // A third profile, with a file: it opens the file itself. The others stay as they were.
  const third = start('three', 9227, projectCalled('For the third copy', 'one'));
  await windowOf(9227, 'For the third copy');
  expect(third.exitCode).toBeNull();
  expect([minimized(one), minimized(two)]).toEqual([true, true]);
  expect([await asked(first), await asked(second)]).toEqual([[], []]);

  // The first profile again: that launch ends, and only the first window gets its file.
  const file = projectCalled('For the first copy', 'two');
  const again = start('one', 9228, file);
  await expect.poll(() => again.exitCode, { timeout: 30_000 }).toBe(0);
  await expect.poll(() => asked(first)).toEqual([file]);
  await expect(first.getByText('For the first copy', { exact: true }).first()).toBeVisible();
  await expect.poll(() => minimized(one)).toBe(false);
  await expect.poll(() => onWindow(one, 'front')).toBe(true);
  expect(minimized(two)).toBe(true);
  expect(await asked(second)).toEqual([]);
  await expect(second.getByText(SAMPLE, { exact: true }).first()).toBeAttached();
});
