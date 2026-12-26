import { expect, type Page, test } from '@playwright/test';
import {
  addPicture,
  answerDialogs,
  insert,
  openEditor,
  PROJECTS,
  type TestWindow,
} from './helpers';

// Client profiles (stage J2, ADR 0035): made in the Client profiles dialog, applied to a course
// with a preview in one undo step, filling logo slots and company details, and used to make a
// rebranded copy of a course for a client.

type Published = TestWindow & { haouaTest: { published: Array<{ courseJson: string }> } };

const profilesDialog = (page: Page) => page.getByRole('dialog', { name: 'Client profiles' });

async function projectMenu(page: Page, item: string) {
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

async function makeContoso(page: Page) {
  await addPicture(page, `${PROJECTS}\\contoso-logo.png`, {
    width: 200,
    height: 80,
    colour: '#0f766e',
  });
  await projectMenu(page, 'Client profiles…');
  const dialog = profilesDialog(page);
  await expect(dialog).toContainText(`${PROJECTS}\\Client profiles`);
  await dialog.getByRole('button', { name: 'New profile' }).click();
  await dialog.getByLabel('Profile name', { exact: true }).fill('Contoso');
  await dialog.getByLabel('English client name', { exact: true }).fill('Contoso');
  await dialog.getByLabel('Arabic client name', { exact: true }).fill('كونتوسو');
  await dialog.getByLabel('Arabic client name', { exact: true }).blur();
  await dialog.getByLabel('Primary', { exact: true }).fill('#0f766e');
  await dialog.getByRole('button', { name: 'Add detail' }).click();
  await dialog.getByLabel('Name', { exact: true }).fill('ITSupportEmail');
  await dialog.getByLabel('English', { exact: true }).fill('it@contoso.com');
  await dialog.getByLabel('Arabic', { exact: true }).fill('it@contoso.com');
  await answerDialogs(page, `${PROJECTS}\\contoso-logo.png`);
  await dialog
    .getByRole('button', { name: 'Choose a picture for Client logo', exact: true })
    .click();
  await expect(dialog).toContainText('contoso-logo.png');
  await dialog.getByRole('button', { name: 'Save profile' }).click();
  await expect(dialog).toContainText(
    `Contoso is saved as ${PROJECTS}\\Client profiles\\Contoso.haouakit.`,
  );
  await expect(
    dialog.getByRole('navigation', { name: 'Client profiles in this folder' }),
  ).toContainText('Contoso');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
}

test('a profile is made, previewed and applied in one step, filling logo slots and details', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await makeContoso(page);

  // A logo slot and a title with the client's name, before applying.
  await insert(page, 'Client logo');
  await page.getByRole('button', { name: 'Course settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Course settings' });
  await settings
    .getByLabel('English course title', { exact: true })
    .fill('{ClientName} Phishing basics');
  await settings.getByLabel('English course title', { exact: true }).press('Enter');
  await page.keyboard.press('Escape');

  const pictures = page.locator('.haoua-editor-stage img');
  const before = await pictures.count();
  await projectMenu(page, 'Apply client profile…');
  const apply = page.getByRole('dialog', { name: 'Apply client profile' });
  await apply.getByLabel('Contoso', { exact: true }).check();
  await expect(apply.getByRole('region', { name: 'The course with this profile' })).toBeVisible();
  await expect(apply).toContainText('LMS standard: SCORM 2004');
  await apply.getByRole('button', { name: 'Apply profile' }).click();
  const report = page.getByRole('dialog', { name: 'Client profile applied' });
  await expect(report).toContainText('Added: ClientName, ITSupportEmail.');
  await report.getByRole('button', { name: 'Close' }).first().click();

  // The logo slot shows the client's logo on the stage.
  await expect(pictures).toHaveCount(before + 1);

  // Published: the title and the accent are the client's.
  await page.getByRole('button', { name: 'Publish' }).click();
  const publish = page.getByRole('dialog', { name: 'Publish' });
  await answerDialogs(page, `${PROJECTS}\\Contoso.zip`);
  await publish
    .getByRole('button', { name: /^Publish/ })
    .last()
    .click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as Published).haouaTest.published.length))
    .toBe(1);
  const course = await page.evaluate(
    () =>
      JSON.parse((window as unknown as Published).haouaTest.published[0]?.courseJson ?? '{}') as {
        title: { en: string };
        settings: { player: { accent: string } };
      },
  );
  expect(course.title.en).toBe('Contoso Phishing basics');
  expect(course.settings.player.accent).toBe('#0F766E');

  // One undo puts everything back.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(pictures).toHaveCount(before);
});

test('a copy for a client is a new project with the profile applied, asking for what it lacks', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await makeContoso(page);
  // A detail the profile doesn't fill.
  await page.getByRole('button', { name: 'Variables' }).click();
  const variables = page.getByRole('dialog', { name: 'Variables' });
  await variables.getByRole('tab', { name: 'Company details' }).click();
  await variables.getByRole('button', { name: 'Add detail' }).click();
  await variables.getByLabel('Name of Detail2', { exact: true }).fill('PolicyName');
  await variables.getByLabel('Name of Detail2', { exact: true }).press('Enter');
  await page.keyboard.press('Escape');

  await projectMenu(page, 'Copy for a client…');
  const copy = page.getByRole('dialog', { name: 'Copy for a client' });
  await copy.getByLabel('Contoso', { exact: true }).check();
  await expect(copy.getByLabel('Copy’s name', { exact: true })).toHaveValue(
    'Contoso - Phishing basics (sample)',
  );
  await copy.getByRole('button', { name: 'Make copy' }).click();

  const report = page.getByRole('dialog', { name: 'Copy made' });
  await expect(report).toContainText('Still to fill');
  await report.getByLabel('PolicyName in English', { exact: true }).fill('Acceptable use');
  await report.getByLabel('PolicyName in English', { exact: true }).blur();
  await report.getByRole('button', { name: 'Close' }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Contoso - Phishing basics (sample)',
  );
});

test('a profile made from this course carries the course’s logos', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await makeContoso(page);
  await projectMenu(page, 'Apply client profile…');
  const apply = page.getByRole('dialog', { name: 'Apply client profile' });
  await apply.getByLabel('Contoso', { exact: true }).check();
  await apply.getByRole('button', { name: 'Apply profile' }).click();
  await page
    .getByRole('dialog', { name: 'Client profile applied' })
    .getByRole('button', { name: 'Close' })
    .first()
    .click();

  await projectMenu(page, 'Client profiles…');
  const dialog = profilesDialog(page);
  await dialog.getByRole('button', { name: 'New from course' }).click();
  await expect(dialog.getByLabel('English client name', { exact: true })).toHaveValue('Contoso');
  await expect(dialog.getByLabel('Arabic client name', { exact: true })).toHaveValue('كونتوسو');
  await expect(dialog.locator('img')).toHaveCount(1);
  await dialog.getByLabel('Profile name', { exact: true }).fill('Contoso again');
  await dialog.getByRole('button', { name: 'Save profile' }).click();
  await expect(dialog).toContainText('Contoso again is saved');
  const logos = await page.evaluate(() => {
    const kits = (
      window as unknown as {
        haouaTest: { kits: Map<string, { kit: { name: string; logos: unknown } }> };
      }
    ).haouaTest.kits;
    return [...kits.values()].find((saved) => saved.kit.name === 'Contoso again')?.kit.logos;
  });
  expect(logos).toEqual({ client: { base: 'logos/client-base.png' } });
});
