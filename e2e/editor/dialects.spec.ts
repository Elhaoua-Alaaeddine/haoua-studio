import { expect, type Page, test } from '@playwright/test';
import { answerDialogs, openEditor, PROJECTS, type TestWindow } from './helpers';

// Dialects (ADR 0053, 15 Dec 2026): Emirati Arabic as a variant of Arabic, added in Course
// settings, edited with the language menu and F8, typed in Translations, compared beside its
// parent, and published in Arabic's place. Synthetic words only.

const settings = (page: Page) => page.getByRole('dialog', { name: 'Course settings' });
const menu = (page: Page) => page.getByRole('button', { name: /: editing / });

interface PublishedRequest {
  courseJson: string;
}
const published = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as TestWindow & { haouaTest: { published: PublishedRequest[] } }).haouaTest
        .published,
  );

async function addEmirati(page: Page) {
  await page.getByRole('button', { name: 'Course settings' }).click();
  const add = settings(page).getByRole('group', { name: 'Add a dialect' });
  await add.getByLabel('Dialect of').selectOption({ label: 'Arabic' });
  await add.getByLabel('Dialect’s name').fill('Emirati Arabic');
  await add.getByLabel('Code (such as ar-AE)').fill('ar-AE');
  await add.getByLabel('Word in audio file names').fill('EMI');
  await add.getByLabel('Name learners see').fill('العربية الإماراتية');
  await add.getByRole('button', { name: 'Add the dialect' }).click();
  await expect(settings(page).locator('[data-dialect="ar-ae"]')).toContainText('ar-AE');
  await page.keyboard.press('Escape');
}

test('a dialect is added, edited with the language menu and F8, and typed in Translations', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  // A code that isn't the dialect's language is refused, in words.
  await page.getByRole('button', { name: 'Course settings' }).click();
  const add = settings(page).getByRole('group', { name: 'Add a dialect' });
  await add.getByLabel('Dialect’s name').fill('Emirati Arabic');
  await add.getByLabel('Code (such as ar-AE)').fill('en-AE');
  await add.getByRole('button', { name: 'Add the dialect' }).click();
  await expect(add.getByRole('alert')).toContainText('A dialect of Arabic has a code starting');
  await page.keyboard.press('Escape');

  await addEmirati(page);
  // Added and being edited: the menu says so, and F8 goes through every language.
  await expect(menu(page)).toHaveAccessibleName(/editing Emirati Arabic$/);
  await expect(menu(page)).toHaveText(/ع-AE/);
  await page.keyboard.press('F8');
  await expect(menu(page)).toHaveAccessibleName(/editing English$/);
  await page.keyboard.press('F8');
  await expect(menu(page)).toHaveAccessibleName(/editing Arabic$/);
  await page.keyboard.press('Shift+F8');
  await expect(menu(page)).toHaveAccessibleName(/editing English$/);
  await menu(page).click();
  await page.getByRole('menuitem', { name: /Emirati Arabic/ }).click();
  await expect(menu(page)).toHaveAccessibleName(/editing Emirati Arabic$/);

  // Translations: a column for it, the Arabic in grey until it has its own.
  await page.getByRole('button', { name: 'Translations' }).click();
  const table = page.getByRole('dialog', { name: 'Translation table' });
  await expect(table.getByRole('columnheader', { name: 'Emirati Arabic' })).toBeVisible();
  const title = table
    .locator('[data-translation-row="courseTitle"]')
    .getByLabel('Course title, Emirati Arabic');
  await expect(title).toHaveValue('');
  await expect(title).toHaveAttribute('placeholder', /.+/);
  await title.fill('أساسيات التصيد بالإماراتي');
  await title.press('Enter');
  await expect(title).toHaveValue('أساسيات التصيد بالإماراتي');
  await page.keyboard.press('Escape');

  // Compare: the dialect beside its parent, any two.
  await page.getByRole('button', { name: 'Compare' }).click();
  await expect(page.getByLabel('Language to compare with')).toHaveValue('ar');

  // Publish offers one flavour of each language, and plays the dialect in Arabic's place.
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const publish = page.getByRole('dialog', { name: 'Publish for LMS' });
  await expect(publish.getByRole('group', { name: 'Languages in this package' })).toBeVisible();
  await publish.getByLabel('Which Arabic').selectOption({ label: 'Emirati Arabic' });
  await answerDialogs(page, `${PROJECTS}\\Emirati.zip`);
  await publish.getByRole('button', { name: 'Publish…' }).click();
  await expect(publish).toBeHidden();
  const [sent] = await published(page);
  const course = JSON.parse(sent?.courseJson ?? '{}');
  expect(course.title.ar).toBe('أساسيات التصيد بالإماراتي');
  expect(course.settings.languageTags).toEqual({ ar: 'ar-AE' });
  expect(course.settings.labels.ar.languageName).toBe('العربية الإماراتية');
  expect(sent?.courseJson).not.toContain('"ar-ae"');
});

test('typing on the stage in a dialect gives it its own words, and unchanged it follows its language', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await addEmirati(page);
  // The title on the second slide, edited in Emirati Arabic.
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  const stage = page.getByRole('application', { name: /^Stage:/ });
  const at = await stage.boundingBox();
  if (!at) throw new Error('stage not visible');
  const scale = at.width / 1280;
  const drawn = (text: string) =>
    page.locator('[role="application"]').locator('..').locator('.haoua-object', { hasText: text });
  await page.mouse.dblclick(at.x + 300 * scale, at.y + 100 * scale);
  await expect(page.locator('[data-text-editor] .ProseMirror')).toBeFocused();
  await page.keyboard.press('Control+a');
  await page.keyboard.insertText('كلام إماراتي');
  await page.keyboard.press('Escape');
  await expect(drawn('كلام إماراتي')).toHaveCount(1);
  // Arabic itself is unchanged.
  await menu(page).click();
  await page.getByRole('menuitem', { name: /^Arabic/ }).click();
  await expect(drawn('كلام إماراتي')).toHaveCount(0);
  await expect(drawn('اكتشف')).toHaveCount(1);
});

interface Workbook {
  columns: Array<{ header: string; rightToLeft?: boolean }>;
  rows: Array<Array<Array<{ text: string; bold?: boolean }>>>;
}
type Workbooks = TestWindow & { haouaTest: { workbooks: Map<string, Workbook> } };

test('the Excel file has a column for the dialect, and an empty cell follows its language (before 0.8.8)', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await addEmirati(page);
  await page.getByRole('button', { name: 'Translations' }).click();
  const table = page.getByRole('dialog', { name: 'Translation table' });
  const title = table
    .locator('[data-translation-row="courseTitle"]')
    .getByLabel('Course title, Emirati Arabic');
  await title.fill('أساسيات التصيد بالإماراتي');
  await title.press('Enter');

  const file = `${PROJECTS}\\Phishing basics (Translations).xlsx`;
  await answerDialogs(page, file);
  await table.getByRole('button', { name: 'Export to Excel…' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Translation table saved' }),
  ).toBeVisible();
  // The dialect's column after Arabic, right to left, with only its own words.
  const sheet = await page.evaluate(
    (file) => (window as unknown as Workbooks).haouaTest.workbooks.get(file),
    file,
  );
  if (!sheet) throw new Error('not exported');
  const headers = sheet.columns.map((column) => column.header);
  expect(headers.slice(0, 4)).toEqual(['Where', 'English', 'Arabic', 'Emirati Arabic (ar-AE)']);
  expect(sheet.columns[3]?.rightToLeft).toBe(true);
  const row = (where: string) => sheet.rows.find((cells) => cells[0]?.[0]?.text === where);
  expect(
    row('Course title')?.[3]
      ?.map((run) => run.text)
      .join(''),
  ).toBe('أساسيات التصيد بالإماراتي');
  expect(row('Slide 2 · Body')?.[3]).toEqual([]);

  // The translator gives the body its own words and empties the title's cell.
  await page.evaluate(
    ({ file }) => {
      const book = (window as unknown as Workbooks).haouaTest.workbooks.get(file);
      if (!book) throw new Error('not exported');
      const column = book.columns.findIndex((c) => c.header === 'Emirati Arabic (ar-AE)');
      const find = (where: string) => book.rows.find((cells) => cells[0]?.[0]?.text === where);
      const body = find('Slide 2 · Body');
      const courseTitle = find('Course title');
      if (!body || !courseTitle) throw new Error('rows missing');
      body[column] = [{ text: 'كلام ' }, { text: 'إماراتي', bold: true }];
      courseTitle[column] = [];
    },
    { file },
  );
  await answerDialogs(page, file);
  await table.getByRole('button', { name: 'Import from Excel…' }).click();
  const review = page.getByRole('dialog', { name: 'Check before importing' });
  const changes = review.getByRole('region', { name: 'Changes (2)' });
  await expect(changes).toContainText('Course title · Emirati Arabic');
  await expect(changes).toContainText('(uses the Arabic words)');
  await expect(changes).toContainText('Slide 2 · Body · Emirati Arabic');
  await expect(changes).toContainText('كلام إماراتي');
  await review.getByRole('button', { name: 'Import 2 changes' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Imported 2 changes' })).toBeVisible();

  // The title follows Arabic again; the body has its own words, bold kept.
  await page.getByRole('button', { name: 'Translations' }).click();
  await expect(title).toHaveValue('');
  const body = table
    .locator('[data-translation-row^="text:"]')
    .filter({ hasText: 'كلام إماراتي' })
    .locator('[data-language="ar-ae"] button');
  await expect(body).toHaveAttribute('data-own', 'true');
  await expect(body.locator('span', { hasText: 'إماراتي' }).last()).toHaveCSS('font-weight', '700');
});
