import { type Browser, expect, type Frame, type Page, test } from '@playwright/test';
import { command, connectToApp, editorWindow } from './app';

// The real desktop app (pnpm test:app): the preview frame (ADR 0010) can't call any app
// command. The app runs on a throwaway projects folder (playwright.app.config.ts).

/** The prefix of the throwaway folder the config makes. */
const THROWAWAY = 'haoua-app-test-';

let browser: Browser;

test.beforeAll(async () => {
  browser = await connectToApp();
});

test.afterAll(async () => {
  // Disconnects only; Playwright stops the app it started.
  await browser?.close();
});

/** True when a project called `name` exists in `folder`: it opens. */
async function projectExists(editor: Page, folder: string, name: string): Promise<boolean> {
  const opened = await command(editor, 'open_project', {
    manifestPath: [folder, name, `${name}.haoua`].join('\\'),
    sessionId: 'probe0000002',
  });
  return opened.ok;
}

/**
 * Asks to create a project called `name` in `parent` through every way a page has to reach
 * the app's commands: Tauri's own invoke, the command channel Tauri uses on Windows called
 * directly, and WebView2's message channel. Each says whether it got an answer.
 */
function tryCreateProject(target: Page | Frame, parent: string, name: string) {
  return target.evaluate(
    async ({ parent, name }) => {
      const args = {
        parent,
        project: { name, projectId: 'probe0000001', schemaVersion: 1, createdAt: '2026-10-17' },
        sessionId: 'probe0000001',
      };
      // A refusal, an answer, or silence: a channel that swallows the call never settles.
      const attempt = (action: () => Promise<unknown>) =>
        Promise.race([
          (async () => {
            try {
              await action();
              return 'answered';
            } catch {
              return 'blocked';
            }
          })(),
          new Promise<string>((resolve) => setTimeout(() => resolve('no answer'), 3000)),
        ]);
      const tauri = (
        window as unknown as {
          __TAURI_INTERNALS__?: { invoke?: (command: string, args: unknown) => Promise<unknown> };
        }
      ).__TAURI_INTERNALS__;
      const webview = (
        window as unknown as { chrome?: { webview?: { postMessage?: (message: string) => void } } }
      ).chrome?.webview;
      // The page's CSP is in force when a request reports a connect-src violation. (Code run
      // through DevTools is exempt from the CSP, so this can't be checked with eval.)
      const violations: string[] = [];
      document.addEventListener('securitypolicyviolation', (event) => {
        violations.push(event.effectiveDirective);
      });
      await attempt(() => fetch('/index.html'));
      await new Promise((resolve) => setTimeout(resolve, 200));
      return {
        origin: self.origin,
        csp: violations.includes('connect-src') ? 'in force' : 'missing',
        // WebView2 runs Tauri's injected scripts in every frame, so these exist; what matters
        // is that nothing they send gets through.
        tauriInternals: typeof tauri,
        invoke: tauri?.invoke
          ? await attempt(() => tauri.invoke?.('create_project', args) ?? Promise.reject())
          : 'missing',
        commandChannel: await attempt(async () => {
          const response = await fetch('http://ipc.localhost/create_project', {
            method: 'POST',
            body: JSON.stringify(args),
            headers: {
              'Content-Type': 'application/json',
              'Tauri-Callback': '1',
              'Tauri-Error': '2',
            },
          });
          if (!response.ok) throw new Error(String(response.status));
        }),
        messageChannel: webview?.postMessage
          ? await attempt(async () =>
              webview.postMessage?.(
                JSON.stringify({ cmd: 'create_project', callback: 1, error: 2, payload: args }),
              ),
            )
          : 'missing',
      };
    },
    { parent, name },
  );
}

test('the preview frame cannot call any app command; the editor window can', async () => {
  const editor = await editorWindow(browser);
  // A fresh WebView2 profile opens the sample on first launch; otherwise open it from home.
  const sample = editor.getByRole('button', { name: 'Open the sample course' });
  const slide3 = editor.getByRole('option', { name: /^Slide 3:/ });
  // Earlier tests create projects through app commands, which makes the last of them the
  // project the app has open, whatever the window shows. So the sample is opened here, from
  // home: then the window and the app agree, however the start-up went (14 Nov).
  await expect(slide3.or(sample)).toBeVisible({ timeout: 60_000 });
  if (await slide3.isVisible()) {
    await editor.getByRole('button', { name: 'Project', exact: true }).click();
    await editor.getByRole('menuitem', { name: 'Close project' }).click();
    await expect(slide3).toBeHidden();
  }
  await expect(async () => {
    if (await slide3.isVisible()) return;
    // Only when home is waiting: on first launch the button is disabled while the app opens
    // the sample by itself.
    if (await sample.isEnabled({ timeout: 500 }).catch(() => false)) {
      await sample.click({ timeout: 1000 });
    }
    await expect(slide3).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 60_000 });
  // Projects live in the throwaway folder, never in Documents.
  const projects = String((await command(editor, 'projects_folder')).value);
  expect(projects).toContain(THROWAWAY);

  await slide3.click();
  await editor.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(
    editor.frameLocator('iframe[title="Course preview"]').locator('.haoua-stage'),
  ).toContainText('Three warning signs');
  const frame = editor.frames().find((f) => f.url().startsWith('http://haoua-preview.localhost/'));
  if (!frame) throw new Error('The preview frame was not found.');

  // The frame plays the course, with the project's picture served by the preview protocol.
  await expect
    .poll(() =>
      frame.evaluate(() => {
        const picture = document.querySelector<HTMLImageElement>('.haoua-stage img');
        return picture?.complete ? picture.naturalWidth : 0;
      }),
    )
    .toBeGreaterThan(0);

  // Every course font loads from the preview's own address, despite its opaque origin (the
  // font files carry a CORS header). load() fails if a font file doesn't arrive.
  const fonts = await frame.evaluate(async () => {
    const results: Record<string, string> = {};
    for (const [family, sample] of [
      ['Tajawal', 'ب'],
      ['Raleway', 'a'],
      ['Montserrat', 'a'],
    ] as const) {
      try {
        const faces = await document.fonts.load(`16px "${family}"`, sample);
        results[family] =
          faces.length > 0 && faces.every((face) => face.status === 'loaded') ? 'loaded' : 'none';
      } catch {
        results[family] = 'failed';
      }
    }
    return results;
  });
  expect(fonts).toEqual({ Tajawal: 'loaded', Raleway: 'loaded', Montserrat: 'loaded' });

  // Arabic letters join in WebView2 (as e2e/player/fonts.spec.ts checks in the browsers): four
  // joined behs are much narrower than four kept apart by zero-width non-joiners.
  const shaping = await frame.evaluate(() => {
    const width = (text: string) => {
      const span = document.createElement('span');
      span.style.font = '40px "Tajawal"';
      span.style.whiteSpace = 'nowrap';
      span.textContent = text;
      document.body.append(span);
      const measured = span.getBoundingClientRect().width;
      span.remove();
      return measured;
    };
    return { joined: width('بببب'), apart: width('ب\u200Cب\u200Cب\u200Cب') };
  });
  expect(shaping.joined).toBeLessThan(shaping.apart * 0.8);

  const fromPreview = await tryCreateProject(frame, projects, 'From preview');
  console.log('Preview frame probe:', JSON.stringify(fromPreview));
  expect(fromPreview.origin).toBe('null');
  expect(fromPreview.csp).toBe('in force');
  expect(fromPreview.invoke).not.toBe('answered');
  expect(fromPreview.commandChannel).toBe('blocked');
  // Give any message that slipped through time to act, then check that nothing was made.
  await editor.waitForTimeout(2000);
  expect(await projectExists(editor, projects, 'From preview')).toBe(false);

  // Control: the same call from the editor window works, so the check above can see a call
  // that gets through. (It opens the new project; the app is thrown away after the test.)
  const fromEditor = await tryCreateProject(editor, projects, 'From editor');
  expect(fromEditor.invoke).toBe('answered');
  expect(await projectExists(editor, projects, 'From editor')).toBe(true);
});
