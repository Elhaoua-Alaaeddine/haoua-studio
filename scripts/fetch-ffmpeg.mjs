// Fetches Haoua's own FFmpeg build (stage Z, ADR 0031) into vendor/ffmpeg: the files of the
// release named in scripts/ffmpeg/ffmpeg.json, each checked against its recorded SHA-256. A file
// that doesn't match is deleted and the script fails: nothing else is ever run (the user, 15 Nov).
//
// The release is in this private repo, so the GitHub CLI fetches it: signed in on a developer's
// machine, or with GH_TOKEN on CI.
//
//   node scripts/fetch-ffmpeg.mjs [--source]   (--source also fetches the FFmpeg source release)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const pin = JSON.parse(readFileSync(join(ROOT, 'scripts', 'ffmpeg', 'ffmpeg.json'), 'utf8'));
const out = join(ROOT, 'vendor', 'ffmpeg');
const withSource = process.argv.includes('--source');

const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

const wanted = Object.entries(pin.files).filter(([name]) => withSource || name !== pin.source.file);
if (wanted.length === 0) {
  console.error(
    'scripts/ffmpeg/ffmpeg.json has no checksums yet: run the FFmpeg build workflow first.',
  );
  process.exit(1);
}

mkdirSync(out, { recursive: true });
const missing = wanted.filter(
  ([name, sum]) => !existsSync(join(out, name)) || sha256(join(out, name)) !== sum,
);
if (missing.length) {
  const gh =
    process.platform === 'win32' && existsSync('C:\\Program Files\\GitHub CLI\\gh.exe')
      ? 'C:\\Program Files\\GitHub CLI\\gh.exe'
      : 'gh';
  const patterns = missing.flatMap(([name]) => ['--pattern', name]);
  execFileSync(gh, ['release', 'download', pin.release, '--dir', out, '--clobber', ...patterns], {
    cwd: ROOT,
    stdio: 'inherit',
  });
}
for (const [name, sum] of wanted) {
  const file = join(out, name);
  const found = existsSync(file) ? sha256(file) : 'missing';
  if (found !== sum) {
    rmSync(file, { force: true });
    console.error(`${name}: SHA-256 ${found} is not the recorded ${sum}. It was deleted.`);
    process.exit(1);
  }
}
console.log(`FFmpeg ${pin.version} (${pin.release}) is in vendor/ffmpeg, every file checked.`);
