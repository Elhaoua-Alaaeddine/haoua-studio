import { expect, type Locator, type Page, test } from '@playwright/test';
import { answerDialogs, openEditor, type TestWindow } from './helpers';

// Every dialog fits its box (stage AC: in the dry run six dialogs spilled past their right
// edge, the width each asked for losing to the default). Checked at Windows display scaling of
// 100%, 125% and 150% on a 1440 × 900 screen, editing English and then Arabic: nothing in a
// dialog may stick out of it, and nothing may scroll sideways.

const SCALES = [1, 1.25, 1.5] as const;

const slide = (page: Page, index: number) =>
  page
    .locator(
      '[role="listbox"][aria-label="Slides in course order"] [role="option"]:not([data-background])',
    )
    .nth(index);

/** What sticks out of the dialog or scrolls sideways, in words; empty when it all fits. */
async function overflow(dialog: Locator): Promise<string[]> {
  return dialog.evaluate((root) => {
    const box = root.getBoundingClientRect();
    const name = (element: Element) =>
      `${element.tagName.toLowerCase()}${element.className && typeof element.className === 'string' ? `.${element.className.split(' ').slice(0, 3).join('.')}` : ''} "${(element.textContent ?? '').trim().slice(0, 40)}"`;
    const problems: string[] = [];
    if (box.right > window.innerWidth + 1 || box.left < -1) problems.push('wider than the window');
    for (const element of root.querySelectorAll('*')) {
      const style = getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      if (element.closest('.sr-only') || element.closest('[hidden]')) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (
        ['auto', 'scroll'].includes(style.overflowX) &&
        element.scrollWidth > element.clientWidth + 1
      ) {
        problems.push(`scrolls sideways: ${name(element)}`);
      }
      // Inside something that clips or scrolls, only that container is checked.
      let clipped = false;
      for (
        let parent = element.parentElement;
        parent && parent !== root;
        parent = parent.parentElement
      ) {
        if (getComputedStyle(parent).overflowX !== 'visible') {
          clipped = true;
          break;
        }
      }
      if (!clipped && (rect.right > box.right + 1 || rect.left < box.left - 1)) {
        problems.push(`sticks out: ${name(element)}`);
      }
    }
    return [...new Set(problems)].slice(0, 6);
  });
}

async function fits(page: Page, name: string | RegExp) {
  const dialog = page.getByRole('dialog', { name });
  await expect(dialog).toBeVisible();
  // Let it finish opening (it zooms in).
  await page.waitForTimeout(250);
  expect(await overflow(dialog), String(name)).toEqual([]);
}

async function close(page: Page) {
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

for (const scale of SCALES) {
  test.describe(`at ${scale * 100}% display scaling`, () => {
    test.use({
      viewport: { width: Math.round(1440 / scale), height: Math.round(900 / scale) },
      deviceScaleFactor: scale,
    });

    test('the home screen’s dialogs fit', async ({ page }) => {
      await openEditor(page);
      await page.getByRole('button', { name: 'New project…' }).click();
      await page.getByRole('radio', { name: /A Word script/ }).check();
      // A long folder path, as on a real PC, truncates instead of widening the dialog.
      await answerDialogs(
        page,
        String.raw`C:\Users\a.long.user.name\OneDrive - Example Company\Documents\Haoua Studio\Clients\Northwind`,
      );
      await page.getByRole('button', { name: 'Change…' }).click();
      await expect(page.getByText(/Clients.Northwind$/)).toBeVisible();
      // So does a long script file name.
      await answerDialogs(
        page,
        String.raw`C:\Scripts\Client_Programme_Script_Awareness_Module_Browser_Extensions_and_Plugins_v12.docx`,
      );
      await page.getByRole('button', { name: 'Choose the script…' }).click();
      await expect(page.getByText(/Plugins_v12\.docx$/)).toBeVisible();
      await fits(page, 'New project');
      await close(page);
      await page.getByRole('button', { name: 'Client profiles' }).click();
      await page.getByRole('button', { name: 'New profile' }).click();
      await fits(page, 'Client profiles');
      await close(page);
    });

    for (const language of ['en', 'ar'] as const) {
      test(`the editor’s dialogs fit, editing ${language === 'en' ? 'English' : 'Arabic'}`, async ({
        page,
      }) => {
        // It opens a dozen dialogs one after another.
        test.setTimeout(120_000);
        await openEditor(page, { firstLaunch: true });
        if (language === 'ar') await page.getByRole('button', { name: /edit in Arabic/ }).click();
        const open = async (button: string, dialog: string | RegExp) => {
          await page.getByRole('button', { name: button, exact: true }).click();
          await fits(page, dialog);
          await close(page);
        };
        await open('Publish', 'Publish for LMS');
        await open('Translations', 'Translation table');
        await open('Course settings', 'Course settings');
        await open('Variables', /Variables/);

        // Help › Check for updates: the message dialog.
        await page.getByRole('button', { name: 'Help' }).click();
        await page.getByRole('menuitem', { name: 'Check for updates' }).click();
        await fits(page, /update/i);
        await close(page);

        // Project menu dialogs.
        const project = async (item: string, dialog: string | RegExp) => {
          await page.getByRole('button', { name: 'Project', exact: true }).click();
          await page.getByRole('menuitem', { name: item }).click();
          await fits(page, dialog);
          await close(page);
        };
        await project('AI authoring guide…', 'AI authoring guide');
        await project('Export as outline…', 'The course as an outline');
        await project('Import outline…', 'Import an outline');

        // A client profile, then applying it.
        await page.getByRole('button', { name: 'Project', exact: true }).click();
        await page.getByRole('menuitem', { name: 'Client profiles…' }).click();
        const profiles = page.getByRole('dialog', { name: 'Client profiles' });
        await profiles.getByRole('button', { name: 'New profile' }).click();
        await profiles.getByLabel('Profile name').fill('A client with a rather long name');
        await profiles.getByRole('button', { name: 'Save profile' }).click();
        await fits(page, 'Client profiles');
        await close(page);
        await page.getByRole('button', { name: 'Project', exact: true }).click();
        await page.getByRole('menuitem', { name: 'Apply client profile…' }).click();
        await page.getByRole('dialog').getByRole('radio').first().check();
        await fits(page, 'Apply a client profile');
        await close(page);

        // A script to import, with a slide whose languages don't pair (the pairing dialog).
        const script = 'C:\\Users\\Author\\Documents\\Haoua Studio\\Dialogs script.docx';
        const p = (text: string) => ({ type: 'paragraph', runs: [{ text }] });
        await page.evaluate(
          ({ file, rows }) =>
            (
              window as unknown as TestWindow & {
                haouaTest: { scripts: Map<string, { blocks: unknown[] }> };
              }
            ).haouaTest.scripts.set(file, { blocks: [{ type: 'table', rows }] }),
          {
            file: script,
            rows: [
              [
                [p('Slide 1: A long title for checking how the import dialog wraps its text')],
                [p('الشريحة 1: عنوان طويل')],
              ],
              [
                [p('First paragraph.'), p('Second paragraph.'), p('Third paragraph.')],
                [p('الفقرة الأولى.')],
              ],
            ],
          },
        );
        await page.getByRole('button', { name: 'Project', exact: true }).click();
        await answerDialogs(page, script);
        await page.getByRole('menuitem', { name: 'Import script…' }).click();
        await fits(page, 'Import a Word script');
        await page
          .getByRole('dialog')
          .getByRole('button', { name: /^Import 1 slide/ })
          .click();
        await page
          .getByRole('dialog', { name: 'Script imported' })
          .getByRole('button', { name: 'Close' })
          .first()
          .click();
        // In slide order: the imported slide went in after the first.
        await slide(page, 1).click();
        await page.getByRole('tab', { name: 'Script' }).click();
        await page
          .getByRole('region', { name: 'The slide’s script' })
          .getByRole('button', { name: 'Split into parts again…' })
          .click();
        await fits(page, 'Pair the script');
        await close(page);

        // A paste whose trigger can't come along: the paste report.
        await slide(page, 2).click();
        await page.getByRole('tab', { name: 'Properties' }).click();
        await page
          .getByRole('region', { name: 'Timeline' })
          .getByRole('button', { name: 'Why button' })
          // A real click: at 150% the timeline's rows stay clear of its header and footer.
          .click();
        await page.locator('[role="application"]').focus();
        await page.keyboard.press('Control+c');
        await slide(page, 3).click();
        await page.locator('[role="application"]').focus();
        await page.keyboard.press('Control+v');
        await fits(page, 'Pasted');
        await close(page);
      });
    }
  });
}
