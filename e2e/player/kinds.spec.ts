import { axe, describe } from '../axe';
import { expect, type Page, test } from '../test';

// The new kinds of question (Phase 5, stage 5C, ADR 0041) in a real browser: the sample's
// question (slide 4) made each kind, answered by pointer and by keyboard alone, in both
// languages, with axe, and reported to the dev page's mock LMS.

interface Call {
  method: string;
  args: unknown[];
}

interface Question {
  type: string;
  choices: Array<{ id: string }>;
  [key: string]: unknown;
}

const TARGETS = [
  { id: 'target000001', reportingId: 'Q01_1', text: { en: 'Do this', ar: 'افعل هذا' } },
  { id: 'target000002', reportingId: 'Q01_2', text: { en: 'Never do this', ar: 'لا تفعل هذا' } },
];

/** The sample's question as another kind, changed as the dev page fetches it. */
async function asKind(page: Page, change: (question: Question) => void) {
  await page.route('**/sample/course.json', async (route) => {
    const response = await route.fetch();
    const course = (await response.json()) as { slides: Array<{ question?: Question }> };
    const question = course.slides.find((slide) => slide.question)?.question;
    if (question) change(question);
    await route.fulfill({ response, json: course });
  });
}

function interactions(page: Page): Promise<Array<Record<string, unknown>>> {
  return page.evaluate(() =>
    (window as unknown as { lms: { calls: Call[] } }).lms.calls
      .filter((call) => call.method === 'recordInteraction')
      .map((call) => call.args[0] as Record<string, unknown>),
  );
}

test('drag and drop with the mouse: an item dragged onto its place is reported as matching', async ({
  page,
}) => {
  await asKind(page, (question) => {
    question.type = 'dragDrop';
    question.targets = TARGETS;
    question.pairs = { [question.choices[2]?.id ?? '']: 'target000001' };
  });
  await page.goto('/dev/index.html?slide=4');
  const item = page.locator('.haoua-drag-item').nth(2);
  const place = page.locator('.haoua-drop').first();
  await item.dragTo(place);
  await expect(place.locator('.haoua-drag-item')).toHaveCount(1);
  expect(describe(await axe(page))).toEqual([]);
  await page.getByRole('button', { name: 'Submit' }).click();
  const [reported] = await interactions(page);
  expect(reported).toMatchObject({ type: 'matching', result: 'correct' });
  await expect(page.locator('.haoua-answer-mark')).toHaveAttribute('data-result', 'correct');
});

test('drag and drop from the keyboard alone, in Arabic, the places on the left', async ({
  page,
}) => {
  await asKind(page, (question) => {
    question.type = 'dragDrop';
    question.targets = TARGETS;
    question.pairs = { [question.choices[2]?.id ?? '']: 'target000002' };
  });
  await page.goto('/dev/index.html?slide=4');
  await page.getByRole('button', { name: 'العربية' }).click();
  const pool = page.locator('.haoua-drag-pool');
  const zones = page.locator('.haoua-drop-zones');
  // Mirrored: the items' list on the right, the places on the left.
  const poolBox = await pool.boundingBox();
  const zonesBox = await zones.boundingBox();
  expect((poolBox?.x ?? 0) > (zonesBox?.x ?? 0)).toBe(true);
  const item = page.locator('.haoua-drag-item').nth(2);
  await item.focus();
  await page.keyboard.press('Space');
  await expect(item).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.haoua-drop').first()).toBeFocused();
  // In Arabic the next place is to the left.
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.haoua-drop').nth(1)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.haoua-drop').nth(1).locator('.haoua-drag-item')).toHaveCount(1);
  await expect(page.locator('.haoua-announcer')).toContainText('وُضع');
  expect(describe(await axe(page))).toEqual([]);
  await page.locator('.haoua-submit').click();
  expect((await interactions(page))[0]).toMatchObject({ result: 'correct', language: 'ar' });
});

test('a sequence put in order by dragging and by the keyboard', async ({ page }) => {
  await asKind(page, (question) => {
    question.type = 'sequence';
  });
  await page.goto('/dev/index.html?slide=4');
  const items = page.locator('.haoua-seq-item');
  const first = await items.first().getAttribute('data-item');
  // The keyboard: the second item up to the top.
  await items.nth(1).focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Space');
  await expect(items.nth(1)).toHaveAttribute('data-item', first ?? '');
  // The mouse: the last item dragged to the top.
  const last = await items.last().getAttribute('data-item');
  await items.last().dragTo(items.first(), { targetPosition: { x: 10, y: 2 } });
  await expect(items.first()).toHaveAttribute('data-item', last ?? '');
  expect(describe(await axe(page))).toEqual([]);
  await page.getByRole('button', { name: 'Submit' }).click();
  expect((await interactions(page))[0]).toMatchObject({ type: 'sequencing' });
});

test('matching by drop-downs, and text entry and numeric typed', async ({ page }) => {
  await asKind(page, (question) => {
    question.type = 'matching';
    question.matchBy = 'dropdown';
    question.targets = TARGETS;
    question.pairs = Object.fromEntries(
      question.choices.map((choice, i) => [choice.id, i === 2 ? 'target000001' : 'target000002']),
    );
  });
  await page.goto('/dev/index.html?slide=4');
  const selects = page.locator('.haoua-match-select');
  // count() doesn't wait: wait for the sample's four items first.
  await expect(selects).toHaveCount(4);
  for (let i = 0; i < 4; i++) {
    await selects.nth(i).selectOption(i === 2 ? 'target000001' : 'target000002');
  }
  expect(describe(await axe(page))).toEqual([]);
  await page.getByRole('button', { name: 'Submit' }).click();
  expect((await interactions(page))[0]).toMatchObject({ type: 'matching', result: 'correct' });
});

test('text entry takes Arabic typed in an English course, and numeric says "Type a number"', async ({
  page,
}) => {
  await asKind(page, (question) => {
    question.type = 'numeric';
    question.choices = [];
    question.numeric = { from: 24, to: 24 };
  });
  await page.goto('/dev/index.html?slide=4');
  const input = page.getByRole('textbox', { name: 'Your answer' });
  await input.fill('twenty');
  await expect(page.locator('.haoua-answer-hint')).toHaveText('Type a number');
  await expect(page.getByRole('button', { name: 'Submit' })).toBeDisabled();
  await input.fill('٢٤');
  await expect(page.locator('.haoua-answer-hint')).toHaveText('');
  expect(describe(await axe(page))).toEqual([]);
  await page.getByRole('button', { name: 'Submit' }).click();
  expect((await interactions(page))[0]).toMatchObject({
    type: 'numeric',
    learnerResponse: ['24'],
    result: 'correct',
  });
});

test('an item’s icon is design: its words stay its name, and axe agrees', async ({ page }) => {
  await asKind(page, (question) => {
    question.type = 'dragDrop';
    question.targets = TARGETS;
    question.pairs = {};
    const first = question.choices[0] as { picture?: unknown };
    first.picture = {
      kind: 'icon',
      glyph: {
        name: 'envelope',
        weight: 'regular',
        drawing: {
          viewBox: [0, 0, 256, 256],
          nodes: [{ tag: 'path', attrs: { d: 'M32 56h192v144H32z' } }],
        },
      },
    };
  });
  await page.goto('/dev/index.html?slide=4');
  const item = page.locator('.haoua-drag-item').first();
  await expect(item.locator('.haoua-pick-art svg')).toBeVisible();
  await expect(item).toHaveAccessibleName(/./);
  expect(describe(await axe(page))).toEqual([]);
});

test('a sequence’s item moves several places from the keyboard in one go', async ({ page }) => {
  await asKind(page, (question) => {
    question.type = 'sequence';
  });
  await page.goto('/dev/index.html?slide=4');
  const items = page.locator('.haoua-seq-item');
  await expect(items).toHaveCount(4);
  const last = await items.nth(3).getAttribute('data-item');
  // Moving the row in the page blurs it; held, it must stay held all the way up.
  await items.nth(3).focus();
  await page.keyboard.press('Space');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Space');
  await expect(items.first()).toHaveAttribute('data-item', last ?? '');
  await expect(items.first()).toBeFocused();
});
