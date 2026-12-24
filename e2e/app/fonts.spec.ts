import { type Browser, expect, test } from '@playwright/test';
import { command, connectToApp, editorWindow } from './app';

// The real desktop app (pnpm test:app): custom fonts (stage AQ, ADR 0060) from this computer's
// own fonts, Windows' Arial and Cambria. Fonts are only read; their copies go to a project in the
// throwaway projects folder.

let browser: Browser;

test.beforeAll(async () => {
  browser = await connectToApp();
});

test.afterAll(async () => {
  await browser?.close();
});

interface ImportedFont {
  family: string;
  faces: Array<{
    asset: { key: string; ext: string };
    weight: number;
    italic: boolean;
    weightRange?: [number, number];
  }>;
}

/** Node's modules, typed by hand: the e2e sources have no Node types. */
const host = (
  globalThis as unknown as {
    process: { getBuiltinModule(name: string): unknown; env: Record<string, string | undefined> };
  }
).process;
const { existsSync } = host.getBuiltinModule('node:fs') as { existsSync(path: string): boolean };
const { join } = host.getBuiltinModule('node:path') as { join(...parts: string[]): string };

const FONTS = join(host.env.WINDIR ?? 'C:\\Windows', 'Fonts');

test("this computer's fonts are listed with the letters they lack, and copied into a project as WOFF2", async () => {
  const editor = await editorWindow(browser);
  const listed = await command(editor, 'installed_fonts', {
    letters: { en: 'Hello', ar: 'مرحبا' },
  });
  expect(listed.ok).toBe(true);
  const fonts = listed.value as Array<{ family: string; faces: number; missing: string[] }>;
  const arial = fonts.find((font) => font.family === 'Arial');
  expect(arial?.faces).toBeGreaterThanOrEqual(4);
  expect(arial?.missing).toEqual([]);
  // A Latin-only font lacks Arabic letters, so the menu lists it apart in the Arabic view.
  expect(fonts.some((font) => font.missing.includes('ar') && !font.missing.includes('en'))).toBe(
    true,
  );

  const projects = String((await command(editor, 'projects_folder')).value);
  expect(projects).toContain('haoua-app-test-');
  const created = await command(editor, 'create_project', {
    parent: projects,
    project: {
      name: 'Fonts',
      projectId: 'appFonts0001',
      schemaVersion: 18,
      createdAt: '2026-12-24T00:00:00Z',
    },
    sessionId: 'appFontsSess',
  });
  expect(created.ok).toBe(true);

  const copied = await command(editor, 'import_installed_font', { family: 'Arial' });
  expect(copied.ok).toBe(true);
  const font = copied.value as ImportedFont;
  expect(font.family).toBe('Arial');
  expect(font.faces.every((face) => face.asset.ext === 'woff2')).toBe(true);
  // Its own bold and italic.
  expect(font.faces.some((face) => face.weight === 700 && !face.italic)).toBe(true);
  expect(font.faces.some((face) => face.weight === 400 && face.italic)).toBe(true);
  const first = font.faces[0]?.asset.key ?? '';
  const signature = await editor.evaluate(async (key) => {
    const tauri = (
      window as unknown as {
        __TAURI_INTERNALS__: { invoke(command: string, args: unknown): Promise<ArrayBuffer> };
      }
    ).__TAURI_INTERNALS__;
    const bytes = new Uint8Array(await tauri.invoke('read_asset', { key }));
    return String.fromCharCode(...bytes.subarray(0, 4));
  }, first);
  expect(signature).toBe('wOF2');

  // A collection: every family in it.
  const cambria = join(FONTS, 'cambria.ttc');
  if (existsSync(cambria)) {
    const read = await command(editor, 'import_font_file', { path: cambria });
    expect(read.ok).toBe(true);
    expect((read.value as ImportedFont[]).map((each) => each.family)).toEqual(
      expect.arrayContaining(['Cambria', 'Cambria Math']),
    );
  }
  // A file that isn't a font is refused in words, and nothing else is read.
  const notFont = await command(editor, 'import_font_file', { path: join(FONTS, '..', 'win.ini') });
  expect(notFont.ok).toBe(false);
  expect(String(notFont.value)).toContain('isn’t a font Haoua can read');
  expect((await command(editor, 'read_font_file', { path: join(FONTS, '..', 'win.ini') })).ok).toBe(
    false,
  );
  await command(editor, 'close_project');
});
