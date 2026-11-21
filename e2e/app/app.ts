import { type Browser, chromium, expect, type Page } from '@playwright/test';

// Shared by the real-app tests (pnpm test:app): the app's WebView2 over the DevTools
// protocol, and its commands called from the editor window.

/** Set in playwright.app.config.ts. */
const DEBUG_PORT = 9223;

export function connectToApp(): Promise<Browser> {
  return chromium.connectOverCDP(`http://127.0.0.1:${DEBUG_PORT}`);
}

/** Calls an app command from the editor window; the rejection message if it fails. */
export function command(editor: Page, name: string, args: Record<string, unknown> = {}) {
  return editor.evaluate(
    async ({ name, args }) => {
      const tauri = (
        window as unknown as {
          __TAURI_INTERNALS__: { invoke(command: string, args: unknown): Promise<unknown> };
        }
      ).__TAURI_INTERNALS__;
      try {
        return { ok: true, value: await tauri.invoke(name, args) };
      } catch (error) {
        return { ok: false, value: String(error) };
      }
    },
    { name, args },
  );
}

/** Start-up has been waited for once in this run. */
let settled = false;

export async function editorWindow(browser: Browser): Promise<Page> {
  const find = () =>
    browser
      .contexts()[0]
      ?.pages()
      .find((page) => page.url().startsWith('http://localhost:1420'));
  await expect.poll(() => find()?.url() ?? '', { timeout: 60_000 }).toContain('localhost:1420');
  const page = find();
  if (!page) throw new Error('The editor window was not found.');
  // On a fresh profile the app opens the sample by itself at start-up. Commands that create or
  // open a project while it does would switch the project under it and leave the sample
  // half-made, so the first test waits until start-up has settled: the sample's slides are
  // there, or home is waiting with its buttons enabled (stage AC: a faster start-up met this
  // race). Plain selectors, so a dialog a later test leaves open doesn't hide them.
  if (!settled) {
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
    settled = true;
  }
  return page;
}
