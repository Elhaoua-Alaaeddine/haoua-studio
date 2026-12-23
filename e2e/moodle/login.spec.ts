import { expect, type Page, test } from '@playwright/test';
import { login } from './moodle';
import { MOODLE_URL } from './moodle-cli.mjs';

// The login helper waits for Moodle's login page to finish with its password field (23 Dec
// 2026). Moodle's show/hide button rebuilds the field once its template arrives, dropping what
// was typed; in CI run 51313327133 it arrived after the password was filled, and admin's login
// was refused in both versions. Here the template is held back, so it always arrives after the
// page has loaded, as it did then.

/** Holds Moodle's show/hide button template back for 3 s; returns how many were held. */
async function holdPasswordButton(page: Page) {
  const held = { count: 0 };
  await page.route(
    (url) =>
      url.pathname.endsWith('/lib/ajax/service-nologin.php') &&
      url.search.includes('form_input_toggle_sensitive'),
    async (route) => {
      held.count += 1;
      await new Promise((done) => setTimeout(done, 3_000));
      await route.continue();
    },
  );
  return held;
}

test('Moodle drops a password typed before its show/hide button arrives', async ({ page }) => {
  // The cause, shown on Moodle itself: typed at once, as the helper did before, the password
  // is gone once the button is in place.
  const held = await holdPasswordButton(page);
  await page.goto(`${MOODLE_URL}/login/index.php`, { waitUntil: 'load' });
  await page.locator('#password').fill('test');
  await expect(page.locator('.toggle-sensitive-wrapper #password')).toBeAttached();
  await expect(page.locator('#password')).toHaveValue('');
  expect(held.count).toBeGreaterThan(0);
});

test('the login helper logs in although the button comes late', async ({ page }) => {
  const held = await holdPasswordButton(page);
  await login(page, 'admin', 'test');
  expect(held.count).toBeGreaterThan(0);
  await page.goto(`${MOODLE_URL}/my/`);
  await expect(page.locator('#loginbtn')).toHaveCount(0);
});
