import { type Browser, expect, test } from '@playwright/test';
import { command, connectToApp, editorWindow } from './app';

// The real desktop app (pnpm test:app): after a migration the editor may record the new
// schema version in the project's manifest (ADR 0004). The project is made in the throwaway
// projects folder.

let browser: Browser;

test.beforeAll(async () => {
  browser = await connectToApp();
});

test.afterAll(async () => {
  await browser?.close();
});

test('the editor records a migrated course’s schema version in the manifest', async () => {
  const editor = await editorWindow(browser);
  const projects = String((await command(editor, 'projects_folder')).value);
  expect(projects).toContain('haoua-app-test-');

  const created = await command(editor, 'create_project', {
    parent: projects,
    project: {
      name: 'Schema version',
      projectId: 'appSchemaVer1',
      schemaVersion: 1,
      createdAt: '2026-10-22T00:00:00Z',
    },
    sessionId: 'appSession01',
  });
  expect(created.ok).toBe(true);
  const manifestPath = (created.value as { manifestPath: string }).manifestPath;
  // Reopening reads the manifest from disk.
  const schemaVersion = async () => {
    const opened = await command(editor, 'open_project', {
      manifestPath,
      sessionId: 'appSession02',
    });
    return (opened.value as { manifest: { schemaVersion: number } }).manifest.schemaVersion;
  };
  expect(await schemaVersion()).toBe(1);

  expect(await command(editor, 'set_schema_version', { schemaVersion: 2 })).toEqual({
    ok: true,
    value: null,
  });
  expect(await schemaVersion()).toBe(2);
  expect((await command(editor, 'close_project')).ok).toBe(true);
});
