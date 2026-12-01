import { expect, type FrameLocator, type Page } from '@playwright/test';

// Playing the "phase5" build of the sample (scripts/phase5-builds.mjs): every new kind of
// question and a bank draw, answered right in English, from the keyboard where it can. Shared
// by the Moodle harness (e2e/moodle) and ADL's cmi5 suite (e2e/cmi5).

const words = { start: 'English', next: 'Next', submit: 'Submit', go: 'Continue' };
const RIGHT = /Report the email/;

/** The course: Moodle's frame, or the page itself under the cmi5 suite. */
type Course = Page | FrameLocator;

export async function submitAndGo(course: Course) {
  await course.getByRole('button', { name: words.submit }).click();
  await course.locator('.haoua-stage').getByRole('button', { name: words.go }).click();
}

/** Plays the phase5 build in English, every answer right, from the keyboard where it can. */
export async function playPhase5(page: Page, course: Course) {
  await course.locator('.haoua-stage').getByRole('button', { name: words.start }).click();
  await course.getByRole('button', { name: words.next }).click();
  await course.getByRole('button', { name: words.next }).click();
  await course.getByRole('radio', { name: RIGHT }).check();
  await submitAndGo(course);

  // Drag and drop (Q04), by keyboard: Report in "Do this", the others in "Never do this".
  await expect(course.locator('.haoua-clock')).toContainText('Time left');
  for (const [letter, place] of [
    ['A', 2],
    ['B', 2],
    ['C', 1],
    ['D', 2],
  ] as const) {
    await course.locator(`[data-item="${item('Q04', letter)}"]`).focus();
    await page.keyboard.press('Space');
    if (place === 2) await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
  }
  await submitAndGo(course);

  // Matching (Q05), by drop-downs.
  const selects = course.locator('.haoua-match-select');
  await expect(selects).toHaveCount(4);
  for (let i = 0; i < 4; i++) {
    await selects.nth(i).selectOption({ label: i === 2 ? 'Do this' : 'Never do this' });
  }
  await submitAndGo(course);

  // Sequence (Q06): each item up to its place, A to D, with the arrows.
  const items = course.locator('.haoua-seq-item');
  await expect(items).toHaveCount(4);
  for (const [index, letter] of ['A', 'B', 'C', 'D'].entries()) {
    const row = course.locator(`[data-item="${item('Q06', letter)}"]`);
    const ids = await items.evaluateAll((all) =>
      all.map((element) => element.getAttribute('data-item')),
    );
    const from = ids.indexOf(item('Q06', letter));
    await row.focus();
    await page.keyboard.press('Space');
    for (let step = from; step > index; step--) await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Space');
  }
  await submitAndGo(course);

  // Text entry (Q07) and numeric (Q08), the number in Arabic digits.
  await course.getByRole('textbox', { name: 'Your answer' }).fill('Phishing');
  await submitAndGo(course);
  await course.getByRole('textbox', { name: 'Your answer' }).fill('٢٤');
  await submitAndGo(course);

  // The draw: one of the bank's two copies of the sample's question.
  await course.getByRole('radio', { name: RIGHT }).check();
  await submitAndGo(course);
  await expect(course.locator('.haoua-stage')).toContainText('Well done, you passed.');
}

/** An item's ID in the build: the question's code, in lower case, before the sample's choice ID. */
const SAMPLE_CHOICES = {
  A: 's00000000039',
  B: 's00000000040',
  C: 's00000000041',
  D: 's00000000042',
};
function item(question: string, letter: string): string {
  return `${question.toLowerCase()}${SAMPLE_CHOICES[letter as keyof typeof SAMPLE_CHOICES]}`;
}
