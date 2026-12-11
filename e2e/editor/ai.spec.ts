import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// Haoua for AI assistants (stage P, ADR 0037), with the in-memory platform playing the AI app:
// the setting behind its warning, asking the author once per app, Remove, the review an
// outline goes through before it is built, and a new project from an outline.

interface AiAnswer {
  status: string;
  text: string;
}
type AiWindow = Window & {
  haouaTest: {
    ai: { enabled: boolean; apps: Record<string, boolean> };
    aiSetUp: string[];
    aiRequest(tool: string, args: Record<string, unknown>, client: string): Promise<AiAnswer>;
  };
};

const request = (
  page: Page,
  tool: string,
  args: Record<string, unknown> = {},
  client = 'Test app',
) =>
  page.evaluate(
    ({ tool, args, client }) =>
      (window as unknown as AiWindow).haouaTest.aiRequest(tool, args, client),
    { tool, args, client },
  );

async function openAssistants(page: Page) {
  await page.getByRole('button', { name: 'Help', exact: true }).click();
  await page.getByRole('menuitem', { name: 'AI assistants…' }).click();
  return page.getByRole('dialog', { name: 'AI assistants' });
}

async function turnOn(page: Page) {
  const dialog = await openAssistants(page);
  // It stays off until the warning is confirmed.
  await dialog.getByRole('switch', { name: 'Let AI apps on this PC use Haoua' }).click();
  const warning = page.getByRole('dialog', { name: 'Before you let AI apps use Haoua' });
  await expect(warning).toContainText('sends what it reads to its AI service');
  await expect(warning.getByRole('button', { name: 'Turn on' })).toBeDisabled();
  await warning.getByLabel('I understand').check();
  await warning.getByRole('button', { name: 'Turn on' }).click();
  await expect(dialog.getByRole('switch')).toBeChecked();
  return dialog;
}

test('off until turned on behind the warning; each app asks once, and can be removed', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  // Off: AI apps are refused, and nobody is asked.
  expect((await request(page, 'get_authoring_guide')).status).toBe('refused');
  const dialog = await turnOn(page);
  // Setting apps up: each asks the author in that app.
  await dialog.getByRole('button', { name: 'Add to Claude Desktop' }).click();
  await expect(dialog.getByRole('status')).toContainText('Claude Desktop is asking you');
  await dialog.getByRole('button', { name: 'Copy setup for another app' }).click();
  await expect(dialog).toContainText('--mcp');
  expect(await page.evaluate(() => (window as unknown as AiWindow).haouaTest.aiSetUp)).toEqual([
    'claude',
  ]);
  await page.keyboard.press('Escape');

  // A new app asks once, by the name it reports.
  const answer = request(page, 'get_authoring_guide');
  const ask = page.getByRole('dialog', { name: 'Allow “Test app” to use Haoua Studio?' });
  await expect(ask).toContainText('It can never publish');
  await ask.getByRole('button', { name: 'Allow', exact: true }).click();
  const guide = await answer;
  expect(guide.status).toBe('ok');
  expect(guide.text).toContain('## Keep client material confidential');
  // Asked once: the next request goes straight through.
  expect((await request(page, 'get_course_outline')).text).toContain('"format": "haoua-outline"');
  await expect(ask).toHaveCount(0);

  // A refused app is refused, and both are listed with Remove.
  const other = request(page, 'get_course_outline', {}, 'Other app');
  await page
    .getByRole('dialog', { name: /Allow “Other app”/ })
    .getByRole('button', { name: 'Don’t allow' })
    .click();
  expect((await other).status).toBe('refused');
  const settings = await openAssistants(page);
  const apps = settings.getByRole('list', { name: 'AI apps' });
  await expect(apps).toContainText('Test app');
  await expect(apps).toContainText('Other app');
  await settings.getByRole('button', { name: 'Remove Other app' }).click();
  await expect(apps).not.toContainText('Other app');
});

test('an outline is built only after the author reviews it in Haoua', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await turnOn(page);
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    (window as unknown as AiWindow).haouaTest.ai.apps['Test app'] = true;
  });
  const outline = JSON.parse((await request(page, 'get_course_outline')).text);
  // A slide laid out with its own title, which on-screen text may come from.
  const slide = outline.slides.find(
    (s: { slideTitle?: { en: string } }) => s.slideTitle?.en === 'Three warning signs',
  );
  slide.layout = 'sectionTitle';
  slide.title = { ...slide.slideTitle };
  // What is on the slide now isn't from a script: only the title is laid out.
  delete slide.points;
  delete slide.layers;
  // What Haoua won't build goes back to the app, and the author isn't bothered.
  const unbuilt = structuredClone(outline);
  unbuilt.slides.find((s: { id: string }) => s.id === slide.id).kind = 'question';
  const fix = await request(page, 'import_outline', { outline: JSON.stringify(unbuilt) });
  expect(fix.text).toContain('"kind" is "question", but the slide has no question marked');
  await expect(page.getByRole('dialog', { name: 'Import an outline' })).toHaveCount(0);
  // Words not from the script are changes the author approves: the check lists them.
  const invented = structuredClone(outline);
  invented.slides.find((s: { id: string }) => s.id === slide.id).title.en = 'Never trust anyone.';
  const checked = await request(page, 'check_outline', { outline: JSON.stringify(invented) });
  expect(checked.text).toContain('These are changes beyond the defaults.');
  expect(checked.text).toContain('"Never trust anyone."');

  // A good outline opens Haoua's own review; nothing changes until the author builds.
  const answer = request(page, 'import_outline', { outline: JSON.stringify(outline) });
  const review = page.getByRole('dialog', { name: 'Import an outline' });
  await expect(review).toContainText('From Test app');
  await review.getByRole('button', { name: /^Build/ }).click();
  const built = await answer;
  expect(built.text).toContain('Slides built: 1');
});

test('a new project from an outline goes through New project, then the review', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await turnOn(page);
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    (window as unknown as AiWindow).haouaTest.ai.apps['Test app'] = true;
  });
  const outline = {
    format: 'haoua-outline',
    version: 1,
    course: { title: { en: 'Desk habits', ar: 'عادات المكتب' } },
    slides: [
      {
        layout: 'titleAndBody',
        slideTitle: { en: 'Lock it', ar: 'اقفله' },
        script: [
          {
            code: 'S02_01',
            en: 'Lock your screen when you leave.',
            ar: 'اقفل شاشتك عند المغادرة.',
          },
        ],
        title: { en: 'Lock it', ar: 'اقفله' },
        points: [{ en: 'Lock your screen when you leave.', ar: 'اقفل شاشتك عند المغادرة.' }],
      },
    ],
  };
  const answer = request(page, 'new_project_from_outline', { outline: JSON.stringify(outline) });
  const dialog = page.getByRole('dialog', { name: 'New project' });
  await expect(dialog).toContainText('From Test app’s outline: 1 slide');
  await expect(dialog.getByLabel('Project name')).toHaveValue('Desk habits');
  await dialog.getByRole('button', { name: 'Create' }).click();
  const review = page.getByRole('dialog', { name: 'Import an outline' });
  await expect(review).toContainText('From Test app');
  await review.getByRole('button', { name: /^Build/ }).click();
  expect((await answer).text).toContain('Slides built: 1');
  // The review stays open for the author to check each text; closed, the new slide is there.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('option', { name: /^Slide 2: Lock it/ })).toBeVisible();
});

test('a client profile can rule AI assistants out of its courses', async ({ page }) => {
  await openEditor(page);
  await page.getByRole('button', { name: 'Client profiles' }).click();
  const profiles = page.getByRole('dialog', { name: 'Client profiles' });
  await profiles.getByRole('button', { name: 'New profile' }).click();
  await expect(profiles.getByLabel('AI assistants allowed')).toBeChecked();
});

test('the outline import dialog leads to AI assistants', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Import outline…' }).click();
  const importing = page.getByRole('dialog', { name: 'Import an outline' });
  await importing.getByRole('button', { name: 'Use an AI app on this PC…' }).click();
  const assistants = page.getByRole('dialog', { name: 'AI assistants' });
  await expect(assistants.getByRole('switch')).toBeVisible();
  // Closing it goes back to the outline, still open.
  await page.keyboard.press('Escape');
  await expect(assistants).toHaveCount(0);
  await expect(importing).toBeVisible();
});
