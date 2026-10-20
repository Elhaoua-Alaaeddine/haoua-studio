import { expect, test } from '@playwright/test';
import { answerDialogs, openEditor, PROJECTS, type TestWindow } from './helpers';

// The home screen: create, open and recent projects (stage F1), in the editor's browser build.

test('the first launch opens the sample course, which is then in the recent list', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await expect(page.getByRole('heading', { name: 'Phishing basics (sample)' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'All changes saved' })).toBeVisible();
  await page.getByRole('button', { name: 'Close project' }).click();
  const recent = page.getByRole('region', { name: 'Recent projects' });
  await expect(recent.getByRole('button', { name: /^Phishing basics \(sample\)/ })).toBeVisible();
  await expect(recent).toContainText(PROJECTS);

  // A later launch starts on the home screen, not the sample again.
  await page.reload();
  await expect(page.getByRole('button', { name: 'New project…' })).toBeEnabled();
  await expect(page.getByRole('heading', { name: 'Phishing basics (sample)' })).toBeHidden();
});

test('an empty recent list says what to do next', async ({ page }) => {
  await openEditor(page);
  await expect(page.getByRole('region', { name: 'Recent projects' })).toContainText(
    'Start with New project, or open the sample course',
  );
});

test('a new project goes to Documents\\Haoua Studio, or the folder the author picks', async ({
  page,
}) => {
  await openEditor(page);
  await page.getByRole('button', { name: 'New project…' }).click();
  const dialog = page.getByRole('dialog', { name: 'New project' });
  await expect(dialog).toContainText(PROJECTS);
  await answerDialogs(page, 'D:\\Team\\Courses');
  await dialog.getByRole('button', { name: 'Change…' }).click();
  await expect(dialog).toContainText('D:\\Team\\Courses');
  await dialog.getByLabel('Project name').fill('التصيّد الاحتيالي');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('heading', { name: 'التصيّد الاحتيالي' })).toBeVisible();

  await page.getByRole('button', { name: 'Close project' }).click();
  await page.getByRole('button', { name: 'New project…' }).click();
  await answerDialogs(page, 'D:\\Team\\Courses');
  await dialog.getByRole('button', { name: 'Change…' }).click();
  await dialog.getByLabel('Project name').fill('التصيّد الاحتيالي');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(dialog.getByRole('alert')).toContainText('already exists in this folder');
  await expect(dialog.getByLabel('Project name')).toHaveAttribute('aria-invalid', 'true');
});

test('opening a single-file export next to its project makes "Name (2)" and says where', async ({
  page,
}) => {
  await openEditor(page);
  await page.getByRole('button', { name: 'New project…' }).click();
  await page.getByLabel('Project name').fill('Course');
  await page.getByRole('button', { name: 'Create' }).click();
  await page.getByRole('button', { name: 'Close project' }).click();
  await page.evaluate((folder) => {
    (window as unknown as TestWindow).haouaTest.exportPackage(
      `${folder}\\Course\\Course.haoua`,
      `${folder}\\Course.haouapkg`,
    );
  }, PROJECTS);

  await answerDialogs(page, `${PROJECTS}\\Course.haouapkg`);
  await page.getByRole('button', { name: 'Open…' }).click();
  await expect(page.getByRole('heading', { name: 'Course (2)' })).toBeVisible();
  await expect(
    page.getByRole('status').filter({ hasText: 'Opened as a new project in' }),
  ).toContainText(`${PROJECTS}\\Course (2)`);
});

test('a recent project that is gone says so and can be removed from the list', async ({ page }) => {
  await page.addInitScript(() =>
    window.localStorage.setItem(
      'haoua.recentProjects',
      JSON.stringify([
        {
          name: 'Moved away',
          manifestPath: 'E:\\USB\\Moved away\\Moved away.haoua',
          folder: 'E:\\USB\\Moved away',
          openedAt: '2026-10-01T09:00:00.000Z',
        },
      ]),
    ),
  );
  await openEditor(page);
  await page.getByRole('button', { name: /^Moved away/ }).click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('not a Haoua Studio project');
  await alert.getByRole('button', { name: 'Remove from list' }).click();
  await expect(page.getByRole('region', { name: 'Recent projects' })).toContainText(
    'Start with New project',
  );
});

test('a project file from Explorer opens straight away', async ({ page }) => {
  await openEditor(page);
  await page.getByRole('button', { name: 'Open the sample course' }).click();
  await page.getByRole('button', { name: 'Close project' }).click();
  await page.evaluate(
    (path) => (window as unknown as TestWindow).haouaTest.launchWith(path),
    `${PROJECTS}\\Phishing basics (sample)\\Phishing basics (sample).haoua`,
  );
  await expect(page.getByRole('heading', { name: 'Phishing basics (sample)' })).toBeVisible();
});

test('a new project starts from the security-awareness starter, or blank', async ({ page }) => {
  await openEditor(page);
  const slides = page.getByRole('listbox', { name: 'Slides in course order' }).getByRole('option');
  await page.getByRole('button', { name: 'New project…' }).click();
  const dialog = page.getByRole('dialog', { name: 'New project' });
  await expect(dialog.getByRole('radio', { name: /Security-awareness starter/ })).toBeChecked();
  await dialog.getByLabel('Project name').fill('Password safety');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(slides).toHaveCount(6);
  await expect(slides.first()).toContainText('Choose your language');
  await expect(slides.last()).toContainText('Your result');

  await page.getByRole('button', { name: 'Close project' }).click();
  await page.getByRole('button', { name: 'New project…' }).click();
  await dialog.getByLabel('Project name').fill('Blank one');
  await dialog.getByRole('radio', { name: /Blank course/ }).check();
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(slides).toHaveCount(1);
});
