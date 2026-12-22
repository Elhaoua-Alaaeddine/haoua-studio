import { expect, test } from '@playwright/test';
import { testClip } from '../test-clips';
import { assetSize, connect, courses, disconnect, editorWindow, files, roundTrip } from './older';

// Stage AO (ADR 0053): a course with added languages, made by 0.8.9, opened in the last release
// (0.8.8, which knows dialects but not added languages), edited there and saved. Urdu's and
// Chinese's settings, words, recording, font file and text size, and the dialect of Urdu, must
// come back exactly as they were; only the edit changes.

test.beforeAll(connect);
test.afterAll(disconnect);

/**
 * Bytes standing for a font file, written into the project as 0.8.9 stores it: 0.8.8 neither
 * imports nor serves fonts, but keeps and copies every file in a project's assets.
 */
const FONT = new Uint8Array([0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4]);

test('a course with added languages opens, is edited and saved in the last release, and keeps them', async () => {
  const page = await editorWindow();
  const assets = [
    { name: 'Slide 1 ARB.wav', bytes: testClip(2, 'tone') },
    { name: 'Slide 1 URD.wav', bytes: testClip(3, 'tone') },
  ];
  let fontKey = '';
  const { before, saved, snapshot, slideId, keys, root } = await roundTrip(
    page,
    'Added languages course',
    { project: 'olderProj002', session: 'olderSess002' },
    assets,
    ([arabic, urdu], root) => {
      fontKey = files.writeAsset(root, 'ttf', FONT);
      return courses.courseWithAddedLanguage(arabic ?? '', urdu ?? '', fontKey);
    },
  );
  expect(before.settings.addedLanguages?.map((each) => each.tag)).toEqual(['ur', 'zh-Hans']);

  // Everything but the edit is as it was.
  const expected = structuredClone(before);
  const slide = expected.slides.find((each) => each.id === slideId);
  if (slide) slide.title.en = 'Lock it now';
  expect(saved.course).toEqual(expected);
  expect(saved.course.settings.fontFiles?.ur?.asset).toBe(fontKey);
  expect(saved.snapshots).toBe(1);
  expect(snapshot.course).toEqual(before);
  // The recordings are still in the project, served by the release; the font file is there.
  for (const [index, asset] of assets.entries()) {
    expect(await assetSize(page, keys[index] ?? ''), asset.name).toBe(asset.bytes.length);
  }
  expect(files.readAsset(root, fontKey)).toEqual([...FONT]);
});
