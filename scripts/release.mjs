// `pnpm release`: the release build colleagues install (rollout preparation, ADR 0028). Run it
// after the automated steps of docs/verification/release.md pass.
//
// 1. Writes THIRD-PARTY-NOTICES.txt, which the installer carries (tauri.release.conf.json).
// 2. Builds the app and its installer (`pnpm build:app`).
// 3. Puts what to send colleagues in out/release/<version>/: the installer, SHA256SUMS.txt for
//    checking it, the notices, the release notes (docs/releases/<version>.md) and the guides
//    authors use, as web pages, and the FFmpeg source.
//
// It refuses to build from uncommitted changes, so every release is a commit; pass
// --allow-dirty to try a build anyway (never to send out).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { page } from './markdown.mjs';
import { staleGuides } from './release-guides.mjs';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const run = (command, args) =>
  execFileSync(command, args, { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' });

const dirty = execFileSync('git', ['status', '--porcelain'], {
  cwd: ROOT,
  encoding: 'utf8',
}).trim();
if (dirty && !process.argv.includes('--allow-dirty')) {
  console.error('There are uncommitted changes. Commit them first: a release is always a commit.');
  process.exit(1);
}

const conf = JSON.parse(readFileSync(join(ROOT, 'apps/editor/src-tauri/tauri.conf.json'), 'utf8'));
const version = conf.version;
const notes = join(ROOT, 'docs/releases', `${version}.md`);
if (!existsSync(notes)) {
  console.error(`Write the release notes first: docs/releases/${version}.md`);
  process.exit(1);
}
const stale = staleGuides(ROOT, version);
if (stale.length > 0) {
  console.error(stale.join('\n'));
  process.exit(1);
}
const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
  cwd: ROOT,
  encoding: 'utf8',
}).trim();

// Haoua's FFmpeg build goes into the installer, and its exact source next to it (LGPL 2.1).
run('node', ['scripts/fetch-ffmpeg.mjs', '--source']);
run('node', ['scripts/third-party-notices.mjs']);
run('pnpm', ['build:app']);

const folder = join(ROOT, 'out', 'release', version);
rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });
const installer = `Haoua Studio_${version}_x64-setup.exe`;
copyFileSync(join(ROOT, 'target/release/bundle/nsis', installer), join(folder, installer));
copyFileSync(
  join(ROOT, 'out/notices/THIRD-PARTY-NOTICES.txt'),
  join(folder, 'THIRD-PARTY-NOTICES.txt'),
);
const ffmpegPin = JSON.parse(readFileSync(join(ROOT, 'scripts/ffmpeg/ffmpeg.json'), 'utf8'));
const ffmpegSource = `ffmpeg-source-${ffmpegPin.version}-haoua${ffmpegPin.build}`;
mkdirSync(join(folder, ffmpegSource), { recursive: true });
for (const file of [ffmpegPin.source.file, 'build.sh', 'BUILD.txt', 'COPYING.LGPLv2.1']) {
  copyFileSync(join(ROOT, 'vendor/ffmpeg', file), join(folder, ffmpegSource, file));
}
const hash = createHash('sha256')
  .update(readFileSync(join(folder, installer)))
  .digest('hex');
writeFileSync(join(folder, 'SHA256SUMS.txt'), `${hash}  ${installer}\n`);
for (const [guide, title] of [
  ['installing', 'Installing Haoua Studio'],
  ['user-guide', 'Haoua Studio user guide'],
  ['script-writing', 'Script markers for Haoua Studio (optional)'],
  ['ai-authoring-guide', 'Writing a course outline with an AI assistant'],
]) {
  const source = readFileSync(join(ROOT, 'docs/guides', `${guide}.md`), 'utf8');
  writeFileSync(join(folder, `${guide}.html`), page(title, source));
}
writeFileSync(
  join(folder, 'release-notes.html'),
  page(`What's new in Haoua Studio ${version}`, readFileSync(notes, 'utf8')),
);
writeFileSync(
  join(folder, 'README.txt'),
  `Haoua Studio ${version} (commit ${commit})

${installer}   the installer: run it, then follow installing.html
SHA256SUMS.txt          its SHA-256 code, to check the file before running it
release-notes.html      what's new in this version
installing.html         installing, and getting past Windows' warning for an unsigned app
user-guide.html         how to use Haoua Studio
script-writing.html     script markers, optional: our usual scripts import without them
ai-authoring-guide.html writing a course outline with an AI assistant
THIRD-PARTY-NOTICES.txt the open-source components inside, and their licences
${ffmpegSource}/   the exact source of the FFmpeg inside, its build script and record (LGPL 2.1)

This version is not code-signed yet, and doesn't update itself.
`,
);
console.log(`\nRelease ${version} is in ${folder}\nSHA-256 ${hash}`);
