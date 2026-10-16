import type { Page } from '@playwright/test';

/** The editor in a plain browser, on its in-memory platform (see playwright.config.ts). */
export const EDITOR = 'http://localhost:5176';

/** The parts of the in-memory platform (apps/editor/src/platform/memory-platform.ts) tests use. */
export interface TestPlatform {
  answerDialogs(...answers: Array<string | null>): void;
  launchWith(path: string): void;
  exportPackage(manifestPath: string, packagePath: string): void;
  projectsFolder(): Promise<string>;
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
}

export function answerDialogs(page: Page, ...answers: Array<string | null>): Promise<void> {
  return page.evaluate(
    (values) => (window as unknown as TestWindow).haouaTest.answerDialogs(...values),
    answers,
  );
}

export const PROJECTS = 'C:\\Users\\Author\\Documents\\Haoua Studio';
