import { expect, type Page, test } from '@playwright/test';
import { answerDialogs, closeProject, openEditor, PROJECTS, type TestWindow } from './helpers';

// Languages based on another (ADR 0053 and 0062): Emirati Arabic, based on Arabic, added in
// Course settings, edited with the language menu and F8, typed in Translations, compared beside its
// parent, and published in Arabic's place. Synthetic words only.

const settings = (page: Page) => page.getByRole('dialog', { name: 'Course settings' });
const adding = (page: Page) => settings(page).getByRole('region', { name: 'Add language' });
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
  await settings(page).getByRole('tab', { name: 'Languages' }).click();
  const add = adding(page);
  await add.getByLabel('Find a language', { exact: true }).fill('emirates');
  await add.getByRole('button', { name: /^Arabic \(United Arab Emirates\)/ }).click();
  // Picked from the list: what it is based on, its code and its file word are filled in.
  await expect(add.getByRole('combobox', { name: 'Based on' })).toHaveValue('ar');
  await expect(add.getByRole('textbox', { name: 'Code' })).toHaveValue('ar-AE');
  await expect(add.getByRole('textbox', { name: 'File word' })).toHaveValue('EMI');
  // Its direction, digits, labels and font are Arabic's, so the form doesn't ask.
  await expect(add.getByRole('combobox')).toHaveCount(1);
  await add.getByRole('textbox', { name: 'Name', exact: true }).fill('Emirati Arabic');
  await add.getByRole('textbox', { name: 'Learner name' }).fill('العربية الإماراتية');
  await add.getByRole('button', { name: 'Add language' }).click();
  await expect(settings(page).locator('[data-course-language="ar-ae"]')).toContainText('ar-AE');
  await page.keyboard.press('Escape');
}

test('a regional language is added from the list, edited with the language menu and F8, and typed in Translations', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  // Custom…: a code that isn't the language it's based on is refused, in words.
  await page.getByRole('button', { name: 'Course settings' }).click();
  await settings(page).getByRole('tab', { name: 'Languages' }).click();
  const add = adding(page);
  await add.getByRole('button', { name: 'Custom…' }).click();
  await add.getByRole('textbox', { name: 'Name', exact: true }).fill('Emirati Arabic');
  await add.getByRole('combobox', { name: 'Based on' }).selectOption({ label: 'Arabic' });
  await add.getByRole('textbox', { name: 'Code' }).fill('en-AE');
  await add.getByRole('button', { name: 'Add language' }).click();
  await expect(add.getByRole('alert')).toContainText('A language based on Arabic needs a code');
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
    .getByLabel('Course title, Emirati Arabic', { exact: true });
  await expect(title).toHaveValue('');
  await expect(title).toHaveAttribute('placeholder', /.+/);
  await title.fill('أساسيات التصيد بالإماراتي');
  await title.press('Enter');
  await expect(title).toHaveValue('أساسيات التصيد بالإماراتي');
  await page.keyboard.press('Escape');

  // Compare: the dialect beside its parent, any two.
  await page.getByRole('button', { name: 'Compare' }).click();
  await expect(page.getByLabel('Compare with', { exact: true })).toHaveValue('ar');

  // Publish offers one flavour of each language, and plays the dialect in Arabic's place.
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const publish = page.getByRole('dialog', { name: 'Publish for LMS' });
  await expect(publish.getByRole('group', { name: 'Package languages' })).toBeVisible();
  await publish
    .getByLabel('Which Arabic', { exact: true })
    .selectOption({ label: 'Emirati Arabic' });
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

test('a course saved with a dialect opens with it as a language based on another, unchanged', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await addEmirati(page);
  const row = settings(page).locator('[data-course-language="ar-ae"]');
  // Saved, closed and opened again: the file still holds it as 0.8.8 to 0.8.11 wrote it.
  await closeProject(page);
  await page
    .getByRole('region', { name: 'Recent projects' })
    .getByRole('button', { name: /Phishing/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Course settings' }).click();
  await settings(page).getByRole('tab', { name: 'Languages' }).click();
  await expect(row).toContainText('Based on Arabic');
  await expect(row.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue(
    'Emirati Arabic',
  );
  await expect(row.getByRole('textbox', { name: 'File word' })).toHaveValue('EMI');
  await expect(row.getByRole('textbox', { name: 'Learner name' })).toHaveValue(
    'العربية الإماراتية',
  );
  // Its direction, digits, labels and font are Arabic's: nothing to choose.
  await expect(row.getByRole('combobox')).toHaveCount(0);
});

test('typing on the stage in a language based on another gives it its own words, and unchanged it follows its language', async ({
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
    .getByLabel('Course title, Emirati Arabic', { exact: true });
  await title.fill('أساسيات التصيد بالإماراتي');
  await title.press('Enter');

  const file = `${PROJECTS}\\Phishing basics (Translations).xlsx`;
  await answerDialogs(page, file);
  await table.getByRole('button', { name: 'Export to Excel…' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Exported to' })).toBeVisible();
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
