import { expect, type Page, test } from '@playwright/test';
import { TEST_VIDEO_BASE64 } from '../test-video';
import { answerDialogs, openEditor, PROJECTS, type TestWindow } from './helpers';

// Scenario video slides (stage AE, ADR 0045): a script's "Interactive scenario" slide comes in
// as a video slide, its script kept as the video's. The script is synthetic, shaped like ours.

interface Paragraph {
  type: 'paragraph';
  runs: Array<{ text: string }>;
}
type Scripts = TestWindow & { haouaTest: { scripts: Map<string, { blocks: unknown[] }> } };
type Workbooks = TestWindow & {
  haouaTest: { workbooks: Map<string, { rows: Array<Array<Array<{ text: string }>>> }> };
};

const p = (text: string): Paragraph => ({ type: 'paragraph', runs: [{ text }] });
const SCRIPT = `${PROJECTS}\\USB script.docx`;
const VIDEO = `${PROJECTS}\\Scenario.mp4`;
const panel = (page: Page) => page.getByRole('complementary', { name: 'Properties' });

async function importScript(page: Page) {
  await openEditor(page, { firstLaunch: true });
  const rows = [
    [[p('Slide 1: Lock it')], [p('الشريحة 1: اقفلها')]],
    [[p('Lock your screen.')], [p('اقفل شاشتك.')]],
    [[p('Slide 2: Interactive Scenario')], [p('الشريحة 2 : سيناريو تفاعلي')]],
    [
      [
        p('Sam finds a USB stick in the car park.'),
        p('What should Sam do?'),
        p('A. Plug it in'),
        p('B. Hand it to IT'),
        p('Option A'),
        p('The laptop is infected.'),
        p('Option B'),
        p('IT checks it safely.'),
      ],
      [
        p('يجد سامي ذاكرة USB في الموقف.'),
        p('ماذا يجب أن يفعل سامي؟'),
        p('أ- توصيلها'),
        p('ب- تسليمها للقسم'),
        p('الخيار أ'),
        p('يُصاب الحاسوب.'),
        p('الخيار ب'),
        p('يفحصها القسم بأمان.'),
      ],
    ],
  ];
  await page.evaluate(
    ({ file, rows, video, bytes }) => {
      const test = (window as unknown as Scripts).haouaTest;
      test.scripts.set(file, { blocks: [{ type: 'table', rows }] });
      test.addFile(video, bytes);
    },
    { file: SCRIPT, rows, video: VIDEO, bytes: TEST_VIDEO_BASE64 },
  );
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await answerDialogs(page, SCRIPT);
  await page.getByRole('menuitem', { name: 'Import script…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Import a Word script' });
  await expect(dialog).toContainText('1 scenario video');
  await expect(dialog).toContainText(
    'Scenario video: add the video. Slide 2 (Interactive Scenario)',
  );
  await dialog.getByRole('button', { name: /^Import 2 slides/ }).click();
  await page
    .getByRole('dialog', { name: 'Script imported' })
    .getByRole('button', { name: 'Close' })
    .first()
    .click();
  await page.getByRole('option', { name: /Interactive Scenario/ }).click();
}

/** Each row's heading in the script (the list's third column). */
async function recordingListHeadings(page: Page, name: string): Promise<string[]> {
  const file = `${PROJECTS}\\${name}.xlsx`;
  await answerDialogs(page, file);
  // Under a busy machine (a push's hook run, 12 Dec) the menu has closed again before its item
  // could be clicked: open it and click until the click lands.
  const item = page.getByRole('menuitem', { name: 'Export recording list (optional)…' });
  await expect(async () => {
    if (!(await item.isVisible())) {
      await page.getByRole('button', { name: 'Project', exact: true }).click();
    }
    await item.click({ timeout: 2000 });
  }).toPass();
  const saved = page.getByRole('status').filter({ hasText: 'Saved the recording list' });
  await expect(saved).toBeVisible();
  // Out of the way of the next export's menu.
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await expect(saved).toBeHidden();
  return page.evaluate(
    (path) =>
      (window as unknown as Workbooks).haouaTest.workbooks
        .get(path)
        ?.rows.map((row) => row[2]?.map((run) => run.text).join('') ?? '') ?? [],
    file,
  );
}

test('the Interactive scenario slide comes in as a video slide, its script the video’s', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await importScript(page);
  const stage = page.locator('.haoua-editor-stage');
  await expect(stage).not.toContainText('Plug it in');
  await expect(
    page.getByRole('listbox', { name: 'Layers of this slide, top first' }).getByRole('option'),
  ).toHaveCount(1);
  await page.getByRole('tab', { name: 'Script' }).click();
  await expect(page.getByRole('region', { name: 'The slide’s script' })).toContainText(
    'What should Sam do?',
  );

  // Out of the recording list until the studio records its voices.
  await page.getByRole('tab', { name: 'Properties' }).click();
  const scenario = panel(page).locator('[data-scenario-video]');
  await expect(scenario).toContainText('Scenario video');
  expect(
    (await recordingListHeadings(page, 'list one')).filter((heading) => heading === 'Slide 2'),
  ).toEqual([]);
  await scenario.getByLabel('The studio records its voices').check();
  expect(
    (await recordingListHeadings(page, 'list two')).filter((heading) => heading === 'Slide 2')
      .length,
  ).toBeGreaterThan(0);

  // The video team's file goes in the empty place; the captions can start from the script.
  const box = await page.getByRole('application', { name: /^Stage:/ }).boundingBox();
  if (!box) throw new Error('stage not visible');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const file = panel(page).locator('[data-video-file]');
  await expect(file).toContainText('No video file yet');
  const captions = panel(page).locator('[data-video-captions]');
  await expect(
    captions.getByRole('button', { name: /^Start from the script/ }).first(),
  ).toBeDisabled();
  await answerDialogs(page, VIDEO);
  await file.getByRole('button', { name: 'Replace…' }).click();
  await expect(file).toContainText('Scenario.mp4 (0:03)');
  await captions.getByRole('button', { name: 'Start from the script Arabic captions' }).click();
  await expect(captions).toContainText(/Arabic: \d+ captions/);

  // It can still become an interactive scenario; the video with its file stays.
  // Back to the slide's own properties.
  await page.getByRole('option', { name: /Interactive Scenario/ }).click();
  await scenario.getByRole('button', { name: 'Make it an interactive scenario' }).click();
  await expect(stage).toContainText('Plug it in');
  await expect(stage).toContainText('Hand it to IT');
  await expect(
    page.getByRole('listbox', { name: 'Layers of this slide, top first' }).getByRole('option'),
  ).toHaveCount(3);
});
