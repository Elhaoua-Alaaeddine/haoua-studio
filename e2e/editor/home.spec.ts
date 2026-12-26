import { expect, test } from '@playwright/test';
import { answerDialogs, closeProject, openEditor, PROJECTS, type TestWindow } from './helpers';

// The home screen: create, open and recent projects (stage F1), in the editor's browser build.

test('the first launch opens the sample course, which is then in the recent list', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await expect(page.getByRole('heading', { name: 'Phishing basics (sample)' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'All changes saved' })).toBeVisible();
  await closeProject(page);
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
    'Start with New project, or open the sample.',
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
  await dialog.getByLabel('Project name', { exact: true }).fill('التصيّد الاحتيالي');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('heading', { name: 'التصيّد الاحتيالي' })).toBeVisible();

  await closeProject(page);
  await page.getByRole('button', { name: 'New project…' }).click();
  await answerDialogs(page, 'D:\\Team\\Courses');
  await dialog.getByRole('button', { name: 'Change…' }).click();
  await dialog.getByLabel('Project name', { exact: true }).fill('التصيّد الاحتيالي');
  await dialog.getByRole('button', { name: 'Create' }).click();
  // Stage AJ: the name is taken, so New project offers the free name or the project there.
  const taken = dialog.getByRole('alert');
  await expect(taken).toContainText(
    '“التصيّد الاحتيالي” is already in this folder. Open it, or make this project as “التصيّد الاحتيالي 2”.',
  );
  await taken.getByRole('button', { name: 'Make it as “التصيّد الاحتيالي 2”' }).click();
  await expect(page.getByRole('heading', { name: 'التصيّد الاحتيالي 2' })).toBeVisible();

  await closeProject(page);
  await page.getByRole('button', { name: 'New project…' }).click();
  await answerDialogs(page, 'D:\\Team\\Courses');
  await dialog.getByRole('button', { name: 'Change…' }).click();
  await dialog.getByLabel('Project name', { exact: true }).fill('التصيّد الاحتيالي');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(
    dialog.getByRole('button', { name: 'Make it as “التصيّد الاحتيالي 3”' }),
  ).toBeVisible();
  await dialog.getByRole('button', { name: 'Open “التصيّد الاحتيالي”' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { name: 'التصيّد الاحتيالي', exact: true })).toBeVisible();
});

test('Project › Export as single file, then opening it next to its project makes "Name (2)"', async ({
  page,
}) => {
  await openEditor(page);
  await page.getByRole('button', { name: 'New project…' }).click();
  await page.getByLabel('Project name', { exact: true }).fill('Course');
  await page.getByRole('button', { name: 'Create' }).click();
  // The dialog suggests Documents\Haoua Studio\Course.haouapkg; the author keeps the name.
  await answerDialogs(page, `${PROJECTS}\\Course`);
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Export single file…' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Exported to' })).toContainText(
    `${PROJECTS}\\Course.haouapkg`,
  );
  await closeProject(page);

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
  await page.getByRole('button', { name: 'Open sample course' }).click();
  await closeProject(page);
  await page.evaluate(
    (path) => (window as unknown as TestWindow).haouaTest.launchWith(path),
    `${PROJECTS}\\Phishing basics (sample)\\Phishing basics (sample).haoua`,
  );
  await expect(page.getByRole('heading', { name: 'Phishing basics (sample)' })).toBeVisible();
});

test('a new project starts from the security-awareness starter, or blank', async ({ page }) => {
  await openEditor(page);
  const slides = page
    .getByRole('listbox', { name: 'Slides in course order' })
    // The slides, not the course background pinned above them.
    .locator('[role="option"]:not([data-background])');
  await page.getByRole('button', { name: 'New project…' }).click();
  const dialog = page.getByRole('dialog', { name: 'New project' });
  await expect(dialog.getByRole('radio', { name: /Security-awareness starter/ })).toBeChecked();
  await dialog.getByLabel('Project name', { exact: true }).fill('Password safety');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(slides).toHaveCount(6);
  await expect(slides.first()).toContainText('Choose your language');
  await expect(slides.last()).toContainText('Your result');

  await closeProject(page);
  await page.getByRole('button', { name: 'New project…' }).click();
  await dialog.getByLabel('Project name', { exact: true }).fill('Blank one');
  await dialog.getByRole('radio', { name: /Blank course/ }).check();
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(slides).toHaveCount(1);
});
