import { type Browser, expect, test } from '@playwright/test';
import { command, connectToApp, editorWindow } from './app';

// The real desktop app (pnpm test:app): the script importer's commands (ADR 0017) are granted
// to the editor window; it reads only Word documents and writes the script template. Files go
// to the throwaway projects folder.

let browser: Browser;

test.beforeAll(async () => {
  browser = await connectToApp();
});

test.afterAll(async () => {
  await browser?.close();
});

test('the editor may read a Word script and save the script template', async () => {
  const editor = await editorWindow(browser);
  const projects = String((await command(editor, 'projects_folder')).value);
  expect(projects).toContain('haoua-app-test-');

  // Granted: the command itself answers, in plain words.
  const notWord = await command(editor, 'read_script', { path: `${projects}\\notes.txt` });
  expect(notWord).toEqual({
    ok: false,
    value:
      'Choose a Word document (.docx). An older .doc file must be saved as .docx in Word first.',
  });
  const missing = await command(editor, 'read_script', { path: `${projects}\\missing.docx` });
  expect(missing.ok).toBe(false);
  expect(String(missing.value)).toContain('The file could not be read.');

  // The template is written where the save dialog says, as .dotx.
  const saved = await command(editor, 'save_script_template', {
    path: `${projects}\\Script template`,
  });
  expect(saved).toEqual({ ok: true, value: `${projects}\\Script template.dotx` });
});
