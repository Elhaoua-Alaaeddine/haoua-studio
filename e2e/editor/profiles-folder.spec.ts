import { expect, type Page, test } from '@playwright/test';
import { openEditor, PROJECTS } from './helpers';

// ADR 0035: the profiles folder is "Client profiles". A folder still called "Brand kits" is
// renamed, or read where it is when it can't be, and the author is told once.

type FolderTest = Window & {
  haouaTest: {
    folderLocked: boolean;
    saveProfile(request: {
      folder: string;
      replacing: string | null;
      fileName: string;
      kit: unknown;
      logos: unknown[];
    }): Promise<string>;
  };
};

const OLD = `${PROJECTS}\\Brand kits`;
const NEW = `${PROJECTS}\\Client profiles`;

/** A profile saved before the rename, in the old folder. */
async function oldProfile(page: Page, { locked = false } = {}) {
  await page.evaluate(
    async ({ folder, locked }) => {
      const platform = (window as unknown as FolderTest).haouaTest;
      platform.folderLocked = locked;
      await platform.saveProfile({
        folder,
        replacing: null,
        fileName: 'Fabrikam',
        kit: { formatVersion: 1, id: 'fabrikam0001', name: 'Fabrikam', version: 1 },
        logos: [],
      });
    },
    { folder: OLD, locked },
  );
}

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Client profiles' });

test('a "Brand kits" folder becomes "Client profiles", and the author is told once', async ({
  page,
}) => {
  await openEditor(page);
  await oldProfile(page);
  await page.getByRole('button', { name: 'Client profiles' }).click();
  await expect(dialog(page)).toContainText(NEW);
  await expect(dialog(page).getByRole('status')).toContainText(
    'The “Brand kits” folder is now called “Client profiles”.',
  );
  await expect(
    dialog(page).getByRole('navigation', { name: 'Client profiles in this folder' }),
  ).toContainText('Fabrikam');
  await page.keyboard.press('Escape');
  // Once only.
  await page.getByRole('button', { name: 'Client profiles' }).click();
  await expect(dialog(page)).toContainText('Fabrikam');
  await expect(dialog(page).getByText(/now called “Client profiles”/)).toHaveCount(0);
});

test('a "Brand kits" folder that can’t be renamed is read where it is', async ({ page }) => {
  await openEditor(page);
  await oldProfile(page, { locked: true });
  await page.getByRole('button', { name: 'Client profiles' }).click();
  await expect(dialog(page)).toContainText(OLD);
  await expect(dialog(page).getByRole('status')).toContainText('couldn’t be renamed');
  await expect(
    dialog(page).getByRole('navigation', { name: 'Client profiles in this folder' }),
  ).toContainText('Fabrikam');
});
