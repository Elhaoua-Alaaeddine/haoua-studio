import { expect, type Page } from '@playwright/test';

/** The editor in a plain browser, on its in-memory platform (see playwright.config.ts). */
export const EDITOR = 'http://127.0.0.1:5176';

/** The parts of the in-memory platform (apps/editor/src/platform/memory-platform.ts) tests use. */
export interface TestPlatform {
  answerDialogs(...answers: Array<string | null>): void;
  launchWith(path: string): void;
  exportPackage(manifestPath: string, packagePath: string): void;
  projectsFolder(): Promise<string>;
  addFile(path: string, base64: string): void;
  dropFiles(paths: string[], at: { x: number; y: number }): void;
}

export type TestWindow = Window & { haouaTest: TestPlatform };

/**
 * Opens the editor. `firstLaunch` keeps the very first start, which opens the sample course;
 * otherwise the editor starts on the home screen, as on every later launch.
 */
export async function openEditor(page: Page, { firstLaunch = false } = {}): Promise<void> {
  if (!firstLaunch) {
    await page.addInitScript(() => window.localStorage.setItem('haoua.sampleShown', '1'));
  }
  await page.goto(EDITOR);
  if (firstLaunch) {
    // The first launch builds the sample from scratch, which takes seconds on a busy machine.
    await expect(
      page.getByRole('listbox', { name: 'Slides in course order' }).getByRole('option').first(),
    ).toBeVisible({ timeout: 30_000 });
  }
}

export function answerDialogs(page: Page, ...answers: Array<string | null>): Promise<void> {
  return page.evaluate(
    (values) => (window as unknown as TestWindow).haouaTest.answerDialogs(...values),
    answers,
  );
}

export const PROJECTS = 'C:\\Users\\Author\\Documents\\Haoua Studio';

/**
 * Puts a picture on the in-memory platform's pretend disk: a PNG drawn by the page's canvas,
 * or the given SVG text.
 */
export async function addPicture(
  page: Page,
  path: string,
  picture: { width: number; height: number; colour?: string } | { svg: string },
): Promise<void> {
  await page.evaluate(
    ({ path, picture }) => {
      let base64: string;
      if ('svg' in picture) {
        base64 = btoa(picture.svg);
      } else {
        const canvas = document.createElement('canvas');
        canvas.width = picture.width;
        canvas.height = picture.height;
        const context = canvas.getContext('2d');
        if (context) {
          context.fillStyle = picture.colour ?? '#3b82f6';
          context.fillRect(0, 0, picture.width, picture.height);
          context.fillStyle = '#ffffff';
          context.fillRect(0, 0, picture.width / 2, picture.height / 2);
        }
        base64 = canvas.toDataURL('image/png').split(',')[1] ?? '';
      }
      (window as unknown as TestWindow).haouaTest.addFile(path, base64);
    },
    { path, picture },
  );
}

/** Closes the open project from the header's Project menu, back to the home screen. */
export async function closeProject(page: Page): Promise<void> {
  // Menus aren't modal (stage X): a menu still closing would swallow the click.
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Close project' }).click();
}

/**
 * Chooses an item of the Project menu, opening the menu again if a redraw closed it before the
 * click landed: on a busy machine a field focused by the step before (a new layer's name, a
 * tick in Properties) can take the focus from a menu that has just opened (12 Dec).
 */
export async function projectMenu(page: Page, item: string): Promise<void> {
  await expect(async () => {
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Project', exact: true }).click();
    await page.getByRole('menuitem', { name: item, exact: true }).click({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
}

/**
 * Adds something to the slide from the Insert menu above the stage (Session 3 finding 6):
 * "Text box", "Picture…", "Rectangle", "Client logo" and so on.
 */
export async function insert(page: Page, item: string): Promise<void> {
  // Opening the menu again if a redraw closed it before the click landed.
  await expect(async () => {
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Insert', exact: true }).click();
    await page.getByRole('menuitem', { name: item, exact: true }).click({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
}

/** The language menu at the end of the top bar (EN | ع became a menu with dialects, ADR 0053). */
export const languageMenu = (page: Page) => page.getByRole('button', { name: /: editing / });

/** Edits in a language or dialect, by its name: "English", "Arabic", "Emirati Arabic". */
export async function editIn(page: Page, name: string): Promise<void> {
  await languageMenu(page).click();
  await page.getByRole('menuitem', { name: new RegExp(`^${name}`) }).click();
}

/** The language or dialect being edited, by its name. */
export async function expectEditing(page: Page, name: string): Promise<void> {
  await expect(languageMenu(page)).toHaveAccessibleName(new RegExp(`editing ${name}$`));
}
