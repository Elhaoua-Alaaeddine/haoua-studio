import { type Browser, expect, test } from '@playwright/test';
import { command, connectToApp, editorWindow } from './app';

// The real desktop app (pnpm test:app): the client-profile commands and "Make a copy for a
// client" (stage J2) are granted to the editor window and work on real files. Everything goes
// to the throwaway projects folder.

let browser: Browser;

test.beforeAll(async () => {
  browser = await connectToApp();
});

test.afterAll(async () => {
  await browser?.close();
});

test('client profiles are saved, listed and read; a project is copied for a client', async () => {
  const editor = await editorWindow(browser);
  const projects = String((await command(editor, 'projects_folder')).value);
  expect(projects).toContain('haoua-app-test-');
  const kits = `${projects}\\Brand kits`;

  expect(await command(editor, 'list_client_profiles', { folder: kits })).toEqual({
    ok: true,
    value: { kits: [], problems: [] },
  });
  const saved = await command(editor, 'save_client_profile', {
    folder: kits,
    replacing: null,
    fileName: 'Contoso',
    kit: { formatVersion: 1, name: 'Contoso' },
    logos: [],
  });
  expect(saved).toEqual({ ok: true, value: `${kits}\\Contoso.haouakit` });
  const listed = await command(editor, 'list_client_profiles', { folder: kits });
  expect(listed.value).toMatchObject({
    kits: [{ path: `${kits}\\Contoso.haouakit`, kit: { name: 'Contoso' } }],
  });
  const outside = await command(editor, 'client_profile_logo', {
    path: `${kits}\\Contoso.haouakit`,
    entry: 'kit.json',
  });
  expect(outside.ok).toBe(false);
  expect(String(outside.value)).toContain('is not a client profile');

  // ADR 0035: the folder made under its old name is renamed "Client profiles", profiles and all.
  const profilesFolder = `${projects}\\Client profiles`;
  expect(await command(editor, 'client_profiles_folder', { folder: profilesFolder })).toEqual({
    ok: true,
    value: { folder: profilesFolder, change: 'renamed' },
  });
  expect(
    (await command(editor, 'list_client_profiles', { folder: profilesFolder })).value,
  ).toMatchObject({ kits: [{ path: `${profilesFolder}\\Contoso.haouakit` }] });
  expect(await command(editor, 'client_profiles_folder', { folder: kits })).toEqual({
    ok: true,
    value: { folder: profilesFolder, change: 'followed' },
  });

  // A project to copy: made, then copied with a course snapshot sent as bytes.
  const created = await command(editor, 'create_project', {
    parent: projects,
    project: {
      name: 'To copy',
      projectId: 'appCopySrc01',
      schemaVersion: 4,
      createdAt: '2026-10-29T00:00:00Z',
    },
    sessionId: 'appSession03',
  });
  expect(created.ok).toBe(true);
  expect(
    (
      await command(editor, 'import_client_profile_logos', {
        path: `${profilesFolder}\\Contoso.haouakit`,
      })
    ).value,
  ).toEqual([]);
  const copied = await editor.evaluate(async (parent) => {
    const tauri = (
      window as unknown as {
        __TAURI_INTERNALS__: {
          invoke(command: string, args: unknown, options: unknown): Promise<unknown>;
        };
      }
    ).__TAURI_INTERNALS__;
    const header = (value: string) => encodeURIComponent(value);
    try {
      return {
        ok: true,
        value: await tauri.invoke('copy_project', new Uint8Array([1, 2, 3]), {
          headers: {
            'x-parent': header(parent),
            'x-name': header('Contoso - To copy'),
            'x-project-id': header('appCopyDst01'),
            'x-schema-version': header('4'),
            'x-created-at': header('2026-10-29T00:00:00Z'),
            'x-session-id': header('appSession04'),
          },
        }),
      };
    } catch (error) {
      return { ok: false, value: String(error) };
    }
  }, projects);
  expect(copied).toMatchObject({
    ok: true,
    value: { manifest: { name: 'Contoso - To copy', projectId: 'appCopyDst01' } },
  });
  expect((await command(editor, 'close_project')).ok).toBe(true);
});
