// `pnpm test:older-code` (stage AP, user 23 Dec 2026): the last release's own course code, run
// from its tag without its exe, opens and saves a course with an added language and a font file
// made by this version, and keeps them. Not in CI, the hook or `pnpm verify`; run it by hand
// before a release that changes the course file (docs/ci.md).
//
// 1. A clone of the release's tag in %TEMP%\haoua-older-code (kept, with its Rust build folder,
//    between runs), its packages installed, and its store built with an example of ours
//    (e2e/older/code/older_store.rs) standing in for its Tauri commands.
// 2. This version makes the project through the release's store: the course with Urdu and a
//    dialect of it, Arabic's and Urdu's recordings imported, a font file written as this version
//    stores it, and 199 empty updates more, so that the release compacts it on opening.
// 3. The release's own editor code (e2e/older/code/older-code.test.ts, run by its own Vitest in
//    the clone) opens it, renames one slide in English, saves and closes.
// 4. This version reads it back: everything but the rename is as it was, the snapshot the
//    release wrote holds the course as it was, and the font file and recordings are unchanged.
//
//   HAOUA_OLDER_VERSION   the release, 0.8.11 by default

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createViteServer } from 'vitest/node';
import { hex, startStore, unhex } from '../e2e/older/code/store-client.mjs';

const HERE = resolve(import.meta.dirname, '..');
const VERSION = process.env.HAOUA_OLDER_VERSION ?? '0.8.11';
const TAG = `v${VERSION}`;
// The long form of the temp folder (not ADMINI~1), so that Vitest finds the test by its path.
const WORK = join(realpathSync.native(tmpdir()), 'haoua-older-code');
const CLONE = join(WORK, TAG);
const TARGET = join(WORK, 'target');
const CODE = join(HERE, 'e2e', 'older', 'code');
const DEVICE = 'olderDevice1';
const TITLE = 'Lock it now';
/** Bytes standing for a font file: the release neither imports nor serves fonts, only keeps them. */
const FONT = new Uint8Array([0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4]);

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', shell: true, ...options });
  if (result.status !== 0)
    throw new Error(`${command} ${args.join(' ')} failed (${result.status})`);
}
const git = (args, cwd = HERE) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

// 1. The release's code, from its tag.
const commit = git(['rev-parse', `${TAG}^{commit}`]);
if (!existsSync(CLONE) || git(['rev-parse', 'HEAD'], CLONE) !== commit) {
  rmSync(CLONE, { recursive: true, force: true });
  mkdirSync(WORK, { recursive: true });
  console.log(`Cloning ${TAG} (${commit.slice(0, 7)}) into ${CLONE}`);
  run('git', [
    'clone',
    '--quiet',
    '--depth',
    '1',
    '--branch',
    TAG,
    pathToFileURL(HERE).href,
    CLONE,
  ]);
}
assert.equal(git(['rev-parse', 'HEAD'], CLONE), commit);
// Only our files are added to it; the release's own files are as tagged.
mkdirSync(join(CLONE, 'crates', 'store', 'examples'), { recursive: true });
copyFileSync(
  join(CODE, 'older_store.rs'),
  join(CLONE, 'crates', 'store', 'examples', 'older_store.rs'),
);
copyFileSync(
  join(CODE, 'older-code.test.ts'),
  join(CLONE, 'apps', 'editor', 'src', 'older-code.test.ts'),
);
copyFileSync(
  join(CODE, 'store-client.mjs'),
  join(CLONE, 'apps', 'editor', 'src', 'store-client.mjs'),
);
const changed = git(['status', '--porcelain', '--untracked-files=all'], CLONE)
  .split('\n')
  .filter(Boolean);
assert.deepEqual(changed.sort(), [
  '?? apps/editor/src/older-code.test.ts',
  '?? apps/editor/src/store-client.mjs',
  '?? crates/store/examples/older_store.rs',
]);
run('pnpm', ['install', '--frozen-lockfile', '--prefer-offline', '--ignore-scripts'], {
  cwd: CLONE,
});
const env = { ...process.env, CARGO_TARGET_DIR: TARGET };
run('cargo', ['build', '--quiet', '-p', 'haoua-store', '--example', 'older_store'], {
  cwd: CLONE,
  env,
});
const EXE = join(TARGET, 'debug', 'examples', 'older_store.exe');

// 2. This version makes the course, in the release's store.
const vite = await createViteServer({
  configFile: false,
  root: HERE,
  appType: 'custom',
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false },
});
try {
  const courses = await vite.ssrLoadModule('/packages/schema/src/test-courses.ts');
  const files = await vite.ssrLoadModule('/e2e/older/files.mjs');
  const { testClip } = await vite.ssrLoadModule('/e2e/test-clips.ts');

  mkdirSync(WORK, { recursive: true });
  for (const old of readdirSync(WORK).filter((name) => name.startsWith('projects-')))
    rmSync(join(WORK, old), { recursive: true, force: true });
  const projects = mkdtempSync(join(WORK, 'projects-'));
  const make = startStore(EXE, DEVICE, 'olderCodeMake');
  const info = await make.call({
    cmd: 'create',
    parent: projects,
    name: 'Added languages course',
    projectId: 'olderCode001',
    schemaVersion: 18,
    createdAt: '2026-12-23T00:00:00Z',
  });
  const recordings = [
    { name: 'Slide 1 ARB.wav', bytes: testClip(2, 'tone') },
    { name: 'Slide 1 URD.wav', bytes: testClip(3, 'tone') },
  ];
  const keys = [];
  for (const { name, bytes } of recordings)
    keys.push((await make.call({ cmd: 'importBytes', name, hex: hex(bytes) })).key);
  const fontKey = files.writeAsset(info.root, 'ttf', FONT);
  const {
    update,
    course: before,
    slideId,
  } = courses.courseWithAddedLanguage(keys[0], keys[1], fontKey);
  assert.deepEqual(
    before.settings.addedLanguages.map((each) => each.tag),
    ['ur', 'zh-Hans'],
  );
  await make.call({ cmd: 'append', hex: hex(update) });
  await make.call({ cmd: 'append', hex: hex(new Uint8Array([0, 0])), times: 199 });
  await make.call({ cmd: 'close' });
  assert.equal(await make.stop(), 0);

  // 3. The release's own editor code opens it, renames a slide, saves.
  console.log(`\n${TAG}'s own editor code opens the course, renames a slide and saves:`);
  run('pnpm', ['exec', 'vitest', 'run', '--project', '@haoua/editor', 'older-code.test'], {
    cwd: CLONE,
    env: {
      ...process.env,
      HAOUA_OLDER_CODE: JSON.stringify({
        exe: EXE,
        device: DEVICE,
        session: 'olderCodeEdit',
        manifestPath: info.manifestPath,
        slideId,
        title: TITLE,
      }),
    },
  });

  // 4. This version reads what the release saved.
  const read = startStore(EXE, DEVICE, 'olderCodeRead');
  await read.call({ cmd: 'open', manifestPath: info.manifestPath });
  const reply = unhex(await read.call({ cmd: 'read' }));
  assert.equal(await read.stop(), 0);
  const saved = courses.courseFromProject(reply);
  const snapshot = courses.courseFromProject(reply, { snapshotsOnly: true });
  const expected = structuredClone(before);
  const slide = expected.slides.find((each) => each.id === slideId);
  slide.title.en = TITLE;
  assert.deepEqual(saved.course, expected, 'everything but the rename is as it was');
  assert.equal(saved.snapshots, 1, 'the release compacted the course on opening');
  assert.deepEqual(snapshot.course, before, "the release's snapshot holds the course as it was");
  assert.equal(saved.course.settings.fontFiles.ur.asset, fontKey);
  assert.deepEqual(files.readAsset(info.root, fontKey), [...FONT], 'the font file is unchanged');
  for (const [index, { name, bytes }] of recordings.entries())
    assert.deepEqual(files.readAsset(info.root, keys[index]), [...bytes], `${name} is unchanged`);

  console.log(
    `\n${TAG}'s own course code opened and saved the course: Urdu, the language based on it, Chinese, their words, recordings and font file came back as they were; only the rename changed.`,
  );
  console.log(`The project stays in ${projects} until the next run.`);
} finally {
  await vite.close();
}
