import { type Browser, expect, test } from '@playwright/test';
import { command, connectToApp, editorWindow } from './app';

// The real desktop app (pnpm test:app): the translation table's commands (ADR 0013) are
// granted to the editor window, and an .xlsx they write reads back with its formatting.
// The workbook goes to the throwaway projects folder.

let browser: Browser;

test.beforeAll(async () => {
  browser = await connectToApp();
});

test.afterAll(async () => {
  await browser?.close();
});

test('the editor saves a formatted table as Excel and reads it back', async () => {
  const editor = await editorWindow(browser);
  const projects = String((await command(editor, 'projects_folder')).value);
  expect(projects).toContain('haoua-app-test-');

  const table = {
    sheet: 'Translations',
    columns: [
      { header: 'English', width: 40 },
      { header: 'Arabic', width: 40, rightToLeft: true },
    ],
    rows: [
      [
        [
          { text: 'Click ', font: 'Raleway', size: 18 },
          { text: 'Next', bold: true, font: 'Raleway', size: 18 },
        ],
        [{ text: 'انقر', italic: true, color: '#C00000', font: 'Tajawal', size: 18 }],
      ],
    ],
  };
  const saved = await command(editor, 'export_translation_table', {
    table,
    path: `${projects}\\table`,
  });
  expect(saved).toEqual({ ok: true, value: `${projects}\\table.xlsx` });

  const read = await command(editor, 'import_translation_table', { path: saved.value });
  expect(read.ok).toBe(true);
  expect(read.value).toMatchObject({
    sheet: 'Translations',
    columns: [{ header: 'English' }, { header: 'Arabic' }],
    rows: [
      [
        [
          { text: 'Click ', font: 'Raleway', size: 18 },
          { text: 'Next', bold: true, font: 'Raleway', size: 18 },
        ],
        [{ text: 'انقر', italic: true, color: '#C00000', font: 'Tajawal', size: 18 }],
      ],
    ],
  });

  // Only workbooks: anything else is refused with a sentence the author can act on.
  const other = await command(editor, 'import_translation_table', {
    path: `${projects}\\notes.txt`,
  });
  expect(other).toEqual({ ok: false, value: 'Choose an Excel workbook (.xlsx).' });
});
