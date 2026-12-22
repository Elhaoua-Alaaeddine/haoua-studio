import { expect, type Page, test } from '@playwright/test';
import {
  answerDialogs,
  insert,
  languageMenu,
  openEditor,
  PROJECTS,
  type TestWindow,
} from './helpers';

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
  await expect(page.getByRole('tab', { name: 'Question', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('text missing in Arabic blocks Publish; Fix opens the translation table at it (decision 59)', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await slides(page).nth(1).click();
  await insert(page, 'Text box');
  // Keys sent before the new box's editor has focus are lost (it failed so twice under load).
  await expect(page.locator('[data-text-editor] .ProseMirror')).toBeFocused();
  await page.keyboard.type('Only in English');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const errors = dialog(page).locator('[data-issues="error"]');
  const row = errors.getByRole('listitem').filter({ hasText: '“Text box 1” on slide 2' });
  await expect(row).toContainText('has no Arabic text yet. Translate it before publishing.');
  await expect(dialog(page).getByRole('button', { name: 'Publish…' })).toBeDisabled();
  await row.getByRole('button', { name: 'Fix' }).click();
  const table = page.getByRole('dialog', { name: 'Translation table' });
  await expect(table).toBeVisible();
  const focused = table.locator('[data-translation-row][data-focused]');
  await expect(focused).toContainText('Only in English');
  await expect(focused.locator('[data-language="ar"][data-missing]')).toBeVisible();
  await page.keyboard.press('Escape');

  // Preview still works with the Arabic missing.
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  const preview = page.getByRole('dialog', { name: 'Preview' });
  const player = page.frameLocator('iframe[title="Course preview"]');
  await expect(player.locator('.haoua-stage')).toBeVisible();
  await player.locator('.haoua-stage button').first().focus();
  await page.keyboard.press('Escape');
  await expect(preview).toBeHidden();

  // Set to English only, the course isn't asked for Arabic, and the language controls go.
  await page.getByRole('button', { name: 'Course settings' }).click();
  await page.getByLabel('Languages', { exact: true }).selectOption({ label: 'English only' });
  await page.keyboard.press('Escape');
  await expect(languageMenu(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Compare' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(dialog(page)).not.toContainText('has no Arabic');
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

test('a trigger left pointing at a deleted layer: Fix selects its button and opens Triggers (stage AC)', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await slides(page).nth(1).click();
  const layers = page.getByRole('listbox', { name: 'Layers of this slide, top first' });
  await layers.getByRole('option', { name: /^Why it matters/ }).click();
  await page.keyboard.press('Delete');
  await expect(layers.getByRole('option', { name: /^Why it matters/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const row = dialog(page)
    .locator('[data-issues="error"]')
    .getByRole('listitem')
    .filter({ hasText: 'points at something deleted: a layer' });
  await row.getByRole('button', { name: 'Fix' }).click();
  await expect(page.getByText('Selected: Why button')).toBeAttached();
  await expect(page.getByRole('tab', { name: 'Triggers' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('cmi5 is a third standard: it asks for the company’s domain, then publishes with its tracking (decision 65)', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await dialog(page).getByText('Advanced').click();
  await dialog(page).getByRole('radio', { name: /^cmi5/ }).check();
  await expect(dialog(page)).toContainText('A cmi5 package');
  // The domain the activity IDs are on: asked for, and Publish waits for it.
  const domain = dialog(page).getByRole('region', { name: 'Your company’s web domain' });
  await expect(domain).toBeVisible();
  await expect(dialog(page).getByRole('button', { name: 'Publish…' })).toBeDisabled();
  await domain.getByLabel('Domain').fill('not a domain');
  await domain.getByRole('button', { name: 'Save' }).click();
  await expect(domain.getByRole('alert')).toContainText('training.example.com');
  await domain.getByLabel('Domain').fill('https://Training.Example.com/');
  await domain.getByRole('button', { name: 'Save' }).click();
  await expect(domain).toHaveCount(0);
  await dialog(page)
    .getByRole('checkbox', { name: /Opens in a new window/ })
    .check();

  await answerDialogs(page, `${PROJECTS}Phishing basics (cmi5).zip`);
  await dialog(page).getByRole('button', { name: 'Publish…' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Published to' })).toContainText(
    '(cmi5).zip',
  );
  const [request] = await published(page);
  expect(request?.standard).toBe('cmi5');
  const course = JSON.parse(request?.courseJson ?? '{}');
  expect(course.tracking).toEqual({
    courseIri: `https://training.example.com/xapi/courses/${course.id}`,
    level: 'standard',
    cmi5: { moveOn: 'CompletedAndPassed', masteryScore: 0.8, launchMethod: 'OwnWindow' },
  });

  // The domain is a company detail now, and SCORM packages carry no tracking.
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await dialog(page).getByText('Advanced').click();
  await dialog(page)
    .getByRole('radio', { name: /^SCORM 2004/ })
    .check();
  await answerDialogs(page, `${PROJECTS}Phishing basics (SCORM 2004).zip`);
  await dialog(page).getByRole('button', { name: 'Publish…' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'SCORM 2004' })).toBeVisible();
  expect(JSON.parse((await published(page))[1]?.courseJson ?? '{}').tracking).toBeUndefined();
});

test('a cmi5 course says what it sends about learners; Detailed is a choice with its own list (ADR 0039)', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await dialog(page).getByText('Advanced').click();
  await dialog(page).getByRole('radio', { name: /^cmi5/ }).check();
  const sends = dialog(page).getByRole('region', { name: 'What this sends about each learner' });
  await expect(sends).toContainText('Each quiz answer');
  await expect(sends).toContainText('Never sent, at either level');
  await expect(sends).toContainText('Names or email addresses');
  await expect(sends).not.toContainText('Each slide they saw');

  await dialog(page)
    .getByRole('radio', { name: /^Detailed/ })
    .check();
  await expect(sends).toContainText('Detailed reporting is on');
  await expect(sends).toContainText('Each slide they saw, and how long they spent on it');
  await expect(sends).toContainText('Each option they chose in a scenario');
  await expect(sends).toContainText('How much of each video they watched');

  const domain = dialog(page).getByRole('region', { name: 'Your company’s web domain' });
  await domain.getByLabel('Domain').fill('training.example.com');
  await domain.getByRole('button', { name: 'Save' }).click();
  await answerDialogs(page, `${PROJECTS}Phishing basics (cmi5).zip`);
  await dialog(page).getByRole('button', { name: 'Publish…' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Published to' })).toBeVisible();
  const [request] = await published(page);
  expect(JSON.parse(request?.courseJson ?? '{}').tracking.level).toBe('detailed');
});

test('detailed tracking to an LRS with a SCORM package: its settings, then the tracking section (stage 4E)', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await dialog(page).getByText('Advanced').click();
  await dialog(page)
    .getByRole('checkbox', { name: /Also send detailed tracking to an LRS/ })
    .check();
  // What it sends about learners, and the LRS this course has no profile for.
  const sends = dialog(page).getByRole('region', { name: /Detailed tracking to the LRS sends/ });
  await expect(sends).toContainText('Each slide they saw');
  await expect(sends).toContainText('Copies of whether they completed the course');
  await expect(sends).not.toContainText('When each visit started');
  await expect(sends).toContainText('Names or email addresses');
  // Who the learner is, exactly: the LMS's learner ID, a Moodle username, maybe an email.
  await expect(sends).toContainText('the learner ID the LMS gives the course');
  await expect(sends).toContainText('which is an email address where usernames are emails');
  const fields = dialog(page).getByRole('group', { name: 'LRS for detailed tracking' });
  await fields.getByLabel('LRS address (xAPI)').fill('http://lrs.client.example/xapi/');
  await fields.getByLabel('Write-only key').fill('write-only-key');
  await fields.getByLabel('Its secret').fill('its-secret');
  await fields.getByLabel(/LMS address/).fill('https://lms.client.example');
  await fields.getByLabel('Write-only key').click();
  await expect(fields.getByRole('alert')).toContainText('must start with https://');
  await expect(dialog(page).getByRole('button', { name: 'Publish…' })).toBeDisabled();
  await fields.getByLabel('LRS address (xAPI)').fill('https://lrs.client.example/xapi/');
  await fields.getByLabel('Write-only key').click();
  await expect(fields.getByRole('alert')).toHaveCount(0);

  // Pseudonyms instead of learner IDs, and finding an employee's to match records back.
  await fields.getByRole('checkbox', { name: /Send pseudonyms instead of learner IDs/ }).check();
  await expect(sends).toContainText('as a pseudonym made from the learner ID');
  const find = fields.getByLabel('Find pseudonyms', { exact: true });
  await find.fill('sara.ali@client.example\nomar@client.example\nsara.ali@client.example');
  const table = fields.getByRole('table', { name: 'Learner IDs and their pseudonyms' });
  await expect(table.getByRole('row')).toHaveCount(3);
  await expect(table).toContainText('sara.ali@client.example');
  await expect(table.getByRole('cell').nth(1)).toHaveText(/^[0-9a-f]{32}$/);
  // Copy says it worked on the button itself.
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await fields.getByRole('button', { name: 'Copy as a table' }).click();
  await expect(fields.getByRole('button', { name: 'Copied ✓' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(
    /^sara\.ali@client\.example,[0-9a-f]{32}\r?\nomar@client\.example,[0-9a-f]{32}$/,
  );

  const domain = dialog(page).getByRole('region', { name: 'Your company’s web domain' });
  await domain.getByLabel('Domain').fill('training.example.com');
  await domain.getByRole('button', { name: 'Save' }).click();
  await answerDialogs(page, `${PROJECTS}Phishing basics (SCORM 2004).zip`);
  await dialog(page).getByRole('button', { name: 'Publish…' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Published to' })).toBeVisible();
  const [request] = await published(page);
  expect(request?.standard).toBe('scorm2004');
  const course = JSON.parse(request?.courseJson ?? '{}');
  expect(course.tracking.lrs).toEqual({
    endpoint: 'https://lrs.client.example/xapi/',
    authorization: 'Basic d3JpdGUtb25seS1rZXk6aXRzLXNlY3JldA==',
    homePage: 'https://lms.client.example',
    pseudonymSecret: expect.stringMatching(/^[0-9a-f]{32}$/),
  });
  expect(course.tracking.cmi5).toBeUndefined();
  expect(request?.courseJson).not.toContain('its-secret');
});

test('Publish asks whom learners contact about accessibility when the course has no one', async ({
  page,
}) => {
  await openEditor(page);
  await page.getByRole('button', { name: 'New project…' }).click();
  await page.getByLabel('Project name').fill('Contact check');
  await page.getByRole('button', { name: 'Create' }).click();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const ask = dialog(page).getByRole('region', {
    name: 'Whom learners contact about accessibility',
  });
  await expect(ask).toBeVisible();
  await ask.getByLabel('Contact').fill('help@training.example');
  await ask.getByRole('button', { name: 'Save' }).click();
  await expect(ask).toBeHidden();
});
