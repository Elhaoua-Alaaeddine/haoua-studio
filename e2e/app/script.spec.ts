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
      'Choose a Word document (.docx).\n\nAn older .doc file must be saved as .docx in Word first.',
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

test('the editor may save an outline and read it back from the open dialog (stage AC)', async () => {
  const editor = await editorWindow(browser);
  const projects = String((await command(editor, 'projects_folder')).value);
  const contents = '{"format":"haoua-outline","version":1,"slides":[]}';
  const saved = await command(editor, 'save_text_file', {
    path: `${projects}/Course outline`,
    contents,
    kind: 'outline',
  });
  expect(saved.ok).toBe(true);
  const read = await command(editor, 'read_outline_file', { path: String(saved.value) });
  expect(read).toEqual({ ok: true, value: contents });
  const notOutline = await command(editor, 'read_outline_file', { path: `${projects}/notes.txt` });
  expect(notOutline).toEqual({
    ok: false,
    value: 'Haoua Studio can’t read notes.txt as an outline.\n\nChoose the outline’s .json file.',
  });
});
