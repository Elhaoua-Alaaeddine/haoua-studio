import { type Browser, expect, test } from '@playwright/test';
import { command, connectToApp, editorWindow } from './app';

// The real desktop app (pnpm test:app): updates are off in this build, a problem reaches the
// local error log, and "Copy diagnostics" reads it back (ADR 0028).

let browser: Browser;

test.beforeAll(async () => {
  browser = await connectToApp();
});

test.afterAll(async () => {
  await browser?.close();
});

test('updates are off; a problem is logged and comes back in the diagnostics', async () => {
  const editor = await editorWindow(browser);
  const status = await command(editor, 'update_status');
  expect(status).toEqual({ ok: true, value: { enabled: false, version: '0.1.0' } });
  const check = await command(editor, 'check_for_update');
  expect(check.ok).toBe(false);
  expect(String(check.value)).toContain('Updates are off in this version of Haoua Studio');

  const marker = `app-test-${Date.now()}`;
  expect(
    await command(editor, 'log_problem', { source: 'app test', message: marker, detail: 'at x' }),
  ).toEqual({ ok: true, value: null });
  const report = String((await command(editor, 'diagnostics')).value);
  expect(report).toMatch(/^Haoua Studio 0\.1\.0\nWindows: /);
  expect(report).toContain('WebView2: ');
  expect(report).toContain(`[app test] ${marker}`);
  expect(report).toContain('Updates on: no');
});
