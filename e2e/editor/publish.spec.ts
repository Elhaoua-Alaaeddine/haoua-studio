import { expect, type Page, test } from '@playwright/test';
import { answerDialogs, openEditor, PROJECTS, type TestWindow } from './helpers';

// Publish for LMS (stage H7): the pre-publish check with Fix links, the standard under
// Advanced, and the package request the desktop app turns into a zip.

const slides = (page: Page) =>
  page.locator(
    '[role="listbox"][aria-label="Slides in course order"] [role="option"]:not([data-background])',
  );
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Publish for LMS' });

interface PublishedRequest {
  standard: string;
  output: string;
  courseJson: string;
}

const published = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as TestWindow & { haouaTest: { published: PublishedRequest[] } }).haouaTest
        .published,
  );

test('the sample publishes in one click, SCORM 2004 by default; 1.2 is remembered', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(dialog(page)).toContainText('A SCORM 2004 (4th edition) package');
  await expect(dialog(page).locator('[data-issues="error"]')).toHaveCount(0);
  await answerDialogs(page, `${PROJECTS}\\Phishing basics (SCORM 2004).zip`);
  await dialog(page).getByRole('button', { name: 'Publish…' }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByRole('status').filter({ hasText: 'Published to' })).toContainText(
    'Published to C:\\Users\\Author\\Documents\\Haoua Studio\\Phishing basics (SCORM 2004).zip',
  );
  const [first] = await published(page);
  expect(first?.standard).toBe('scorm2004');
  expect(JSON.parse(first?.courseJson ?? '{}').slides).toHaveLength(5);

  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await dialog(page).getByText('Advanced').click();
  await dialog(page)
    .getByRole('radio', { name: /^SCORM 1\.2/ })
    .check();
  await expect(dialog(page)).toContainText('A SCORM 1.2 package');
  await answerDialogs(page, `${PROJECTS}\\Phishing basics (SCORM 1.2)`);
  await dialog(page).getByRole('button', { name: 'Publish…' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Published to' })).toContainText(
    '(SCORM 1.2).zip',
  );
  expect((await published(page))[1]?.standard).toBe('scorm12');
  // Remembered with the course.
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(dialog(page)).toContainText('A SCORM 1.2 package');
});

test('a question without its text or right answer blocks publishing; Fix goes to it', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await slides(page).nth(3).click();
  await page.getByRole('button', { name: 'More kinds of slide' }).click();
  await page.getByRole('menuitem', { name: 'Multiple choice question' }).click();
  await page.getByRole('tab', { name: 'Properties' }).click();

  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const errors = dialog(page).locator('[data-issues="error"]');
  await expect(errors).toContainText('Fix before publishing (6)');
  await expect(errors).toContainText('The question on slide 5 has no text in either language.');
  await expect(errors).toContainText('The question on slide 5 has no right answer.');
  await expect(errors).toContainText('Answer A on slide 5 is empty in both languages.');
  await expect(dialog(page).getByRole('button', { name: 'Publish…' })).toBeDisabled();

  await errors
    .getByRole('listitem')
    .filter({ hasText: 'no right answer' })
    .getByRole('button', { name: 'Fix' })
    .click();
  await expect(dialog(page)).toBeHidden();
  await expect(slides(page).nth(4)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Question' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('text in one language is a warning; Fix opens the box in the missing language', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await slides(page).nth(1).click();
  await page.getByRole('button', { name: 'Text box' }).click();
  await page.keyboard.type('Only in English');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const warnings = dialog(page).locator('[data-issues="warning"]');
  const row = warnings.getByRole('listitem').filter({ hasText: '“Text box 1” on slide 2' });
  await expect(row).toContainText('has no Arabic text yet. Learners see the English text.');
  await expect(dialog(page).getByRole('button', { name: 'Publish…' })).toBeEnabled();
  await row.getByRole('button', { name: 'Fix' }).click();
  await expect(page.getByRole('button', { name: 'Edit in Arabic' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByText('Selected: Text box 1')).toBeAttached();
});

test('a new starter course waits for the template’s notes to be replaced', async ({ page }) => {
  await openEditor(page);
  await page.getByRole('button', { name: 'New project…' }).click();
  await page.getByLabel('Project name').fill('Password safety');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(slides(page)).toHaveCount(6);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const errors = dialog(page).locator('[data-issues="error"]');
  const note = errors
    .getByRole('listitem')
    .filter({ hasText: '“Write the course title” in English' });
  await expect(note).toContainText('That is the template’s note to you');
  await expect(errors).toContainText('“اكتب عنوان الدورة” in Arabic');
  await expect(dialog(page).getByRole('button', { name: 'Publish…' })).toBeDisabled();

  await note.getByRole('button', { name: 'Fix' }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(slides(page).nth(1)).toHaveAttribute('aria-selected', 'true');
});
