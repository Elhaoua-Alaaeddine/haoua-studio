// How long the release build takes to open (checklist: "Editor opens in under 3 s"). Starts
// target/release/haoua-editor.exe twice on a throwaway WebView2 profile and projects folder:
// the first launch builds and opens the sample course, the second shows the home screen. Each
// time is from starting the process to the window being usable. Only the process this script
// started is closed, by its ID.
//
// Every launch here is on a throwaway profile and projects folder in temp, never the user's
// own settings or Documents (user, 13 Dec 2026), and versions come from each build's file
// details, never from running it.
//
//   pnpm build:app, then: node scripts/measure-startup.mjs
//   Side by side with an earlier release's build, kept by `pnpm release` in out/builds/:
//   node scripts/measure-startup.mjs --against 0.8.5 [--rounds 3]
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { exeVersion } from './app-version.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const EXE = join(ROOT, 'target', 'release', 'haoua-editor.exe');
const PORT = 9225;
const BUDGET_MS = 3000;

const option = (name) => {
  const at = process.argv.indexOf(name);
  return at === -1 ? undefined : process.argv[at + 1];
};
const against = option('--against');
const rounds = Number(option('--rounds') ?? (against ? 3 : 1));

if (!existsSync(EXE)) {
  console.error('There is no release build. Run pnpm build:app first, then run this again.');
  process.exit(1);
}
const other = against ? join(ROOT, 'out', 'builds', against, 'haoua-editor.exe') : null;
if (other && !existsSync(other)) {
  console.error(`There is no kept build of ${against} in out/builds. pnpm release keeps one.`);
  process.exit(1);
}

/** Starts `exe` on `env` and waits until `ready` finds what a usable window shows. */
async function launch(exe, env, label, ready) {
  const started = performance.now();
  const app = spawn(exe, [], { env, stdio: 'ignore' });
  try {
    let browser;
    while (!browser) {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`).catch(() => undefined);
      if (!browser) await new Promise((r) => setTimeout(r, 25));
    }
    let page;
    while (!page) {
      page = browser.contexts()[0]?.pages()[0];
      if (!page) await new Promise((r) => setTimeout(r, 25));
    }
    await ready(page);
    const ms = Math.round(performance.now() - started);
    await browser.close();
    return { label, ms };
  } finally {
    // The process this script started, and the WebView2 processes under it, by ID only.
    spawnSync('taskkill', ['/PID', String(app.pid), '/T', '/F'], { stdio: 'ignore' });
    await new Promise((r) => setTimeout(r, 500));
  }
}

/**
 * Waits, frame by frame, until `selector` matches. A plain selector, not a role query: a role
 * query works out the accessibility tree of the whole page on each try, on the page's own
 * busy thread, and added about 0.3 s to the editor's first launch (stage AC).
 */
const shown = (page, selector) =>
  page.waitForFunction((css) => document.querySelector(css), selector, {
    polling: 'raf',
    timeout: 60_000,
  });

/** One round for one build: its first launch and a later one, on a fresh throwaway profile. */
async function measure(exe) {
  const temp = mkdtempSync(join(tmpdir(), 'haoua-startup-'));
  const env = {
    ...process.env,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}`,
    WEBVIEW2_USER_DATA_FOLDER: join(temp, 'webview2'),
    HAOUA_PROJECTS_DIR: join(temp, 'projects'),
    // As in the real-app tests: never the user's AI settings, nor an open Haoua's pipe.
    HAOUA_AI_DIR: join(temp, 'ai'),
    HAOUA_AI_PIPE: `haoua-startup-${process.pid}`,
  };
  try {
    return [
      // The home screen is small, so its role query is cheap.
      await launch(exe, env, 'First launch (builds and opens the sample)', (page) =>
        shown(page, '[role="listbox"][aria-label="Slides in course order"] [role="option"]'),
      ),
      await launch(exe, env, 'Later launch (home screen)', (page) =>
        page.getByRole('button', { name: 'New project…' }).waitFor({ timeout: 60_000 }),
      ),
    ];
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

const builds = [{ exe: EXE, version: exeVersion(EXE) }];
if (other) builds.push({ exe: other, version: exeVersion(other) });

let over = false;
for (let round = 1; round <= rounds; round++) {
  // Alternating, so a busy moment on the PC falls on both builds alike.
  for (const [index, build] of builds.entries()) {
    for (const { label, ms } of await measure(build.exe)) {
      const ok = ms <= BUDGET_MS;
      // The budget is for the build being released; an earlier one is only compared.
      if (index === 0) over ||= !ok;
      console.log(
        `${build.version}, round ${round}: ${label}: ${(ms / 1000).toFixed(2)} s${ok ? '' : `  (over ${BUDGET_MS / 1000} s)`}`,
      );
    }
  }
}
process.exit(over ? 1 : 0);
