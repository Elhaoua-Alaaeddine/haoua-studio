import { type Browser, expect, type Page, test } from '@playwright/test';
import { command, connectToApp, editorWindow } from './app';

// The real desktop app (pnpm test:app): copying a picture or recording into another project
// (stage W, ADR 0027). The editor window may read an asset of the open project by its key, and
// nothing else; stored in a second project, the same bytes get the same key. Everything goes to
// the throwaway projects folder.

let browser: Browser;

test.beforeAll(async () => {
  browser = await connectToApp();
});

test.afterAll(async () => {
  await browser?.close();
});

/** import_asset_bytes takes raw bytes, with the name in a header. */
function importBytes(editor: Page, bytes: number[], name: string) {
  return editor.evaluate(
    async ({ bytes, name }) => {
      const tauri = (
        window as unknown as {
          __TAURI_INTERNALS__: {
            invoke(command: string, args: unknown, options: unknown): Promise<unknown>;
          };
        }
      ).__TAURI_INTERNALS__;
      return (await tauri.invoke('import_asset_bytes', new Uint8Array(bytes), {
        headers: { 'x-file-name': encodeURIComponent(name) },
      })) as { key: string };
    },
    { bytes, name },
  );
}

async function newProject(editor: Page, projects: string, name: string, id: string) {
  const created = await command(editor, 'create_project', {
    parent: projects,
    project: { name, projectId: id, schemaVersion: 14, createdAt: '2026-11-04T00:00:00Z' },
    sessionId: `${id}Sess`,
  });
  expect(created.ok).toBe(true);
}

test('an asset is read by its key in one project and stored under the same key in another', async () => {
  const editor = await editorWindow(browser);
  const projects = String((await command(editor, 'projects_folder')).value);
  expect(projects).toContain('haoua-app-test-');
  const bytes = [137, 80, 78, 71, 1, 2, 3, 4, 5];

  await newProject(editor, projects, 'Copy from', 'appPasteSrc1');
  const { key } = await importBytes(editor, bytes, 'logo.png');
  const read = await editor.evaluate(async (key) => {
    const tauri = (
      window as unknown as {
        __TAURI_INTERNALS__: { invoke(command: string, args: unknown): Promise<ArrayBuffer> };
      }
    ).__TAURI_INTERNALS__;
    return [...new Uint8Array(await tauri.invoke('read_asset', { key }))];
  }, key);
  expect(read).toEqual(bytes);
  // Only an asset key: nothing else in the project, or outside it, can be read this way.
  const outside = await command(editor, 'read_asset', { key: '../Copy from.haoua' });
  expect(outside.ok).toBe(false);
  expect(String(outside.value)).toContain("can't be used as a name");
  await command(editor, 'close_project');

  await newProject(editor, projects, 'Paste into', 'appPasteDst1');
  expect((await importBytes(editor, bytes, 'logo.png')).key).toBe(key);
  await command(editor, 'close_project');
});
