import { expect, type Page, test } from '@playwright/test';

// The sample's question (slide 4) and result (slide 5), reported to the dev page's mock LMS.

interface Call {
  method: string;
  args: unknown[];
}

function lmsCalls(page: Page, method: string): Promise<Call[]> {
  return page.evaluate(
    (name) =>
      (window as unknown as { lms: { calls: Call[] } }).lms.calls.filter(
        (call) => call.method === name,
      ),
    method,
  );
}

test('Arabic: a right answer shows the correct feedback and reports Q01_C in Arabic', async ({
  page,
}) => {
  await page.goto('/dev/index.html?slide=4&lang=ar');
  const submit = page.getByRole('button', { name: 'إرسال' });
  await expect(submit).toBeDisabled();
  await page.getByRole('radio', { name: /الإبلاغ عن الرسالة/ }).check();
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.locator('.haoua-stage')).toContainText('إجابة صحيحة');
  await expect(page.getByRole('radio', { name: /النقر على الرابط/ })).toBeDisabled();

  const [interaction] = await lmsCalls(page, 'recordInteraction');
  expect(interaction?.args[0]).toMatchObject({
    id: 'Q01',
    type: 'choice',
    learnerResponse: ['Q01_C'],
    correctResponses: [['Q01_C']],
    result: 'correct',
    language: 'ar',
    description: expect.stringContaining('ماذا يجب أن تفعل؟'),
  });

  await page.locator('.haoua-stage').getByRole('button', { name: 'متابعة' }).click();
  await expect(page.locator('.haoua-stage')).toContainText('أحسنت، لقد نجحت');
  // Intl may add invisible direction marks around the sign.
  const value = await page.locator('bdi.haoua-var').textContent();
  expect(value?.replace(/[\u200E\u200F\u061C]/g, '')).toBe('100%');
  const [score] = await lmsCalls(page, 'setScore');
  expect(score?.args[0]).toEqual({ raw: 100, min: 0, max: 100, scaled: 1 });
  const completion = await lmsCalls(page, 'setCompletion');
  expect(completion.at(-1)?.args).toEqual(['completed', 'passed']);
});

test('English: a wrong answer fails, and Try again goes back to the question', async ({ page }) => {
  await page.goto('/dev/index.html?slide=4');
  await page.getByRole('radio', { name: /Reply to the email/ }).check();
  await page.getByRole('button', { name: 'Submit' }).click();
  await expect(page.locator('.haoua-stage')).toContainText('Not quite.');
  await page.locator('.haoua-stage').getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('.haoua-stage')).toContainText('You need 80% to pass');
  const completion = await lmsCalls(page, 'setCompletion');
  expect(completion.at(-1)?.args).toEqual(['completed', 'failed']);

  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.haoua-progress')).toHaveAttribute('aria-valuenow', '4');
  const radio = page.getByRole('radio', { name: /Report the email/ });
  await expect(radio).toBeEnabled();
  await expect(radio).not.toBeChecked();
});

test('switching language keeps the answer and its mark', async ({ page }) => {
  await page.goto('/dev/index.html?slide=4');
  await page.getByRole('radio', { name: /Report the email/ }).check();
  await page.getByRole('button', { name: 'Submit' }).click();
  // The bar waits while the feedback is open (decision 29); come back to the answered question.
  await page.locator('.haoua-stage').getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Previous' }).click();
  await page.getByRole('button', { name: 'العربية' }).click();
  const answer = page.getByRole('radio', { name: /الإبلاغ عن الرسالة.*إجابة صحيحة/ });
  await expect(answer).toBeChecked();
  await expect(answer).toBeDisabled();
});
