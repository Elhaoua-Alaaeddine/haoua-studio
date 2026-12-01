import { DEFAULT_PALETTE } from '@haoua/course-format';
import { authoringGuide, GUIDE_BUDGET, GUIDE_ICONS, LAYOUTS } from '@haoua/schema';
import { describe, expect, it } from 'vitest';
import markerGuide from '../../../../docs/guides/script-writing.md?raw';
import { t } from '../i18n';
import { loadIconList } from '../icons/icons';
import { ILLUSTRATIONS } from '../illustrations/library';

// The AI authoring guide (stage O, ADR 0016) is generated from the code. The copy in docs/guides
// is the guide with Haoua's default colours; when the code changes, `pnpm guide` writes it again.

const guide = authoringGuide({
  palette: DEFAULT_PALETTE,
  illustrations: ILLUSTRATIONS.map((entry) => ({
    id: entry.id,
    title: t(entry.title),
    placeholder: entry.placeholder,
  })),
  markerGuide,
});

describe('the AI authoring guide', () => {
  it('is the copy in docs/guides, generated from the code', async () => {
    await expect(guide).toMatchFileSnapshot('../../../../docs/guides/ai-authoring-guide.md');
  });

  // Stage P: `--mcp` checks outlines without the window, against the names the window knows.
  it('writes the names an outline may use, for checking without the window', async () => {
    const names = {
      layouts: LAYOUTS.map((layout) => layout.id),
      icons: (await loadIconList()).map(([name]) => name).sort(),
      illustrations: ILLUSTRATIONS.map((entry) => entry.id).sort(),
    };
    await expect(`${JSON.stringify(names, null, 1)}\n`).toMatchFileSnapshot(
      '../../../../crates/mcp/src/outline-names.json',
    );
  }, 60_000);

  it('fits a free plan’s context', () => {
    expect(guide.length).toBeLessThan(GUIDE_BUDGET);
  });

  it('names only icons the library has', async () => {
    const names = new Set((await loadIconList()).map(([name]) => name));
    expect(GUIDE_ICONS.filter((name) => !names.has(name))).toEqual([]);
  }, 60_000);
});
