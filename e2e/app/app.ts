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

export async function editorWindow(browser: Browser): Promise<Page> {
  const find = () =>
    browser
      .contexts()[0]
      ?.pages()
      .find((page) => page.url().startsWith('http://localhost:1420'));
  await expect.poll(() => find()?.url() ?? '', { timeout: 60_000 }).toContain('localhost:1420');
  const page = find();
  if (!page) throw new Error('The editor window was not found.');
  return page;
}
