import { expect, type Page, test } from '@playwright/test';
import { answerDialogs, openEditor, PROJECTS, type TestWindow } from './helpers';

// The translation table (stage I1, ADR 0013): every text in both languages, edited in place
// or on the slide, exported for a translator and imported back after a review.

interface Run {
  text: string;
  bold?: boolean;
  color?: string;
}
interface Workbook {
  columns: Array<{ header: string }>;
  rows: Run[][][];
}
type Workbooks = TestWindow & { haouaTest: { workbooks: Map<string, Workbook> } };

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Translation table' });
const review = (page: Page) => page.getByRole('dialog', { name: 'Check before importing' });
const FILE = `${PROJECTS}\\Phishing basics (Translations).xlsx`;

async function openTable(page: Page) {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('button', { name: 'Translations' }).click();
  await expect(dialog(page)).toBeVisible();
}

/** What a translator does to the exported workbook: changes one cell of the row about `where`. */
async function translate(page: Page, where: string, language: 'English' | 'Arabic', runs: Run[]) {
  await page.evaluate(
    ({ file, where, language, runs }) => {
      const book = (window as unknown as Workbooks).haouaTest.workbooks.get(file);
      if (!book) throw new Error('not exported');
      const column = book.columns.findIndex((c) => c.header === language);
      const row = book.rows.find((cells) => cells[0]?.[0]?.text === where);
      if (!row) throw new Error(`no row ${where}`);
      row[column] = runs;
    },
    { file: FILE, where, language, runs },
  );
}

test('every text in both languages; titles are edited here, slide text on the slide', async ({
  page,
}) => {
  await openTable(page);
  const table = dialog(page).getByRole('table');
  await expect(table.getByRole('rowheader', { name: 'Course title' })).toBeVisible();
  await expect(table.getByRole('rowheader', { name: 'Slide 4 · Answer C' })).toBeVisible();
  await page.getByLabel('Only texts missing a language').check();
  await expect(dialog(page)).toContainText('Every text is in both languages.');
  await page.getByLabel('Only texts missing a language').uncheck();

  // Empty the Arabic course title: the row says it's missing, and the filter finds it.
  const arabicTitle = dialog(page).getByLabel('Course title, Arabic');
  await arabicTitle.fill('');
  await arabicTitle.press('Enter');
  await page.getByLabel('Only texts missing a language').check();
  await expect(table.locator('tbody tr')).toHaveCount(1);
  await expect(table.locator('tbody tr')).toContainText('Missing');
  await arabicTitle.fill('أساسيات التصيّد');
  await arabicTitle.press('Enter');
  await expect(dialog(page)).toContainText('Every text is in both languages.');
  await page.getByLabel('Only texts missing a language').uncheck();

  // Slide text opens on its slide, in the language chosen.
  await dialog(page)
    .getByRole('button', { name: 'Edit on the slide, in Arabic: Slide 2 · Body' })
    .click();
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByRole('option', { name: /^Slide 2:/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByRole('button', { name: 'Edit in Arabic' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('export for a translator, review their changes, import them in one undo step', async ({
  page,
}) => {
  await openTable(page);
  await answerDialogs(page, FILE);
  await dialog(page).getByRole('button', { name: 'Export to Excel…' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Translation table saved' }),
  ).toContainText(FILE);

  // The translator rewrites the Arabic body with a bold word, and breaks a variable.
  await translate(page, 'Slide 2 · Body', 'Arabic', [
    { text: 'نص ' },
    { text: 'جديد', bold: true, color: '#C00000' },
  ]);
  await translate(page, 'Slide 5 · Score', 'Arabic', [{ text: 'درجتك: {Scor}' }]);

  await answerDialogs(page, FILE);
  await dialog(page).getByRole('button', { name: 'Import from Excel…' }).click();
  await expect(review(page)).toContainText('From Phishing basics (Translations).xlsx');
  await expect(review(page).getByRole('region', { name: 'Changes (1)' })).toContainText('نص جديد');
  await expect(
    review(page).getByRole('region', {
      name: /the variables differ from the other language \(1\)/,
    }),
  ).toContainText('Slide 5 · Score');

  // Back: nothing changed.
  await review(page).getByRole('button', { name: 'Back to the table' }).click();
  const body = dialog(page).getByRole('button', {
    name: 'Edit on the slide, in Arabic: Slide 2 · Body',
  });
  await expect(body).not.toContainText('نص جديد');

  await answerDialogs(page, FILE);
  await dialog(page).getByRole('button', { name: 'Import from Excel…' }).click();
  await review(page).getByRole('button', { name: 'Import 1 changes' }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByRole('status').filter({ hasText: 'Imported 1 changes' })).toBeVisible();

  await page.getByRole('button', { name: 'Translations' }).click();
  await expect(body).toContainText('نص جديد');
  await expect(body.locator('span', { hasText: 'جديد' }).last()).toHaveCSS('font-weight', '700');
  await page.keyboard.press('Escape');

  // One undo takes the import back.
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: 'Translations' }).click();
  await expect(body).not.toContainText('نص جديد');
});

test('a workbook that wasn’t exported from Haoua is explained', async ({ page }) => {
  await openTable(page);
  await page.evaluate((file) => {
    (window as unknown as Workbooks).haouaTest.workbooks.set(file, {
      columns: [{ header: 'English' }, { header: 'Arabic' }],
      rows: [[[{ text: 'Hello' }], [{ text: 'مرحبا' }]]],
    });
  }, FILE);
  await answerDialogs(page, FILE);
  await dialog(page).getByRole('button', { name: 'Import from Excel…' }).click();
  await expect(dialog(page).getByRole('alert')).toContainText('its Key column is missing');
});

/** The text of one cell of the exported workbook, as the translator would see it. */
function exportedText(page: Page, where: string, language: 'English' | 'Arabic') {
  return page.evaluate(
    ({ file, where, language }) => {
      const book = (window as unknown as Workbooks).haouaTest.workbooks.get(file);
      const column = book?.columns.findIndex((c) => c.header === language) ?? -1;
      const row = book?.rows.find((cells) => cells[0]?.[0]?.text === where);
      return (row?.[column] ?? []).map((run) => run.text).join('');
    },
    { file: FILE, where, language },
  );
}

test('the summary shows formatting as the stage draws it, and says when only formatting changed', async ({
  page,
}) => {
  await openTable(page);
  await answerDialogs(page, FILE);
  await dialog(page).getByRole('button', { name: 'Export to Excel…' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Translation table saved' }),
  ).toBeVisible();

  // Formatting only: the same words, the first one made bold, in both languages.
  for (const language of ['English', 'Arabic'] as const) {
    const text = await exportedText(page, 'Slide 2 · Body', language);
    const cut = text.indexOf(' ');
    await translate(page, 'Slide 2 · Body', language, [
      { text: text.slice(0, cut), bold: true },
      { text: text.slice(cut) },
    ]);
  }
  // Text and formatting: new words, partly red, in both languages.
  await translate(page, 'Slide 2 · Text (layer Why it matters)', 'English', [
    { text: 'One click can ' },
    { text: 'cost you', color: '#C00000' },
    { text: ' your account.' },
  ]);
  await translate(page, 'Slide 2 · Text (layer Why it matters)', 'Arabic', [
    { text: 'نقرة واحدة قد ' },
    { text: 'تكلّفك', color: '#C00000' },
    { text: ' حسابك.' },
  ]);

  await answerDialogs(page, FILE);
  await dialog(page).getByRole('button', { name: 'Import from Excel…' }).click();
  const changes = review(page).getByRole('region', { name: 'Changes (4)' });
  for (const language of ['English', 'Arabic']) {
    const body = changes.getByRole('row', { name: `Slide 2 · Body · ${language}` });
    await expect(body.locator('[data-formatting]')).toHaveText('Formatting changed: bold added');
    // The new text is drawn as on the stage: its first word in bold.
    await expect(body.locator('td').nth(1).locator('span').first()).toHaveCSS('font-weight', '700');
    const why = changes.getByRole('row', {
      name: `Slide 2 · Text (layer Why it matters) · ${language}`,
    });
    await expect(why.locator('[data-formatting]')).toHaveText(
      'Text and formatting changed: colour changed',
    );
  }
});
