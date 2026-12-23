// Noto fonts for added languages (stage AP, ADR 0054): downloads each family's official release
// named in scripts/noto/noto.json, checks the zip, each font and the licence against their
// recorded SHA-256, and writes each weight as WOFF2, with the licence, into
// packages/player/fonts/<folder>/, and their rules into fonts.css. A file that doesn't match
// stops the script and nothing is written (the FFmpeg rule, the user, 15 Nov).
//
//   node scripts/fetch-noto.mjs          fetch, check and write (downloads kept in vendor/noto)
//   node scripts/fetch-noto.mjs --pin    record the checksums of what was downloaded: only when a
//                                        family or release changes, and the change reviewed
//
// The written files are committed, so the app, the tests and CI never need the network.
// scripts/noto/noto.test.mjs checks them against the pin.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { sha256, tablesDigest, withNotoRules, woff2Path } from './noto/noto.mjs';
import { otfToWoff2, tablesOf } from './noto/woff2.mjs';
import { zipEntries } from './noto/zip.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const PIN = join(ROOT, 'scripts', 'noto', 'noto.json');
const CACHE = join(ROOT, 'vendor', 'noto');
const FONTS = join(ROOT, 'packages', 'player', 'fonts');
const pinning = process.argv.includes('--pin');

async function download(family) {
  const file = join(CACHE, family.zip.name);
  if (existsSync(file)) return new Uint8Array(readFileSync(file));
  const url = `${pin.source}/${family.repo}/releases/download/${family.release}/${family.zip.name}`;
  console.log(`Downloading ${url}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status} ${response.statusText}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(file, bytes);
  return bytes;
}

/** Checks a value against the pin, or records it with --pin. */
function checked(what, recorded, found, record) {
  if (pinning) {
    record(found);
    return;
  }
  if (recorded !== found) {
    throw new Error(`${what}: SHA-256 ${found} is not the recorded ${recorded || '(none)'}.`);
  }
}

const pin = JSON.parse(readFileSync(PIN, 'utf8'));

async function main() {
  const written = [];
  for (const family of pin.families) {
    const zip = await download(family);
    checked(family.zip.name, family.zip.sha256, sha256(zip), (sum) => {
      family.zip.sha256 = sum;
    });
    const entries = zipEntries(zip);
    const read = (path) => {
      const entry = entries.get(path);
      if (!entry) throw new Error(`${family.zip.name} has no ${path}.`);
      return entry();
    };
    const licence = read(family.licence.path);
    checked(
      `${family.family}: ${family.licence.path}`,
      family.licence.sha256,
      sha256(licence),
      (sum) => {
        family.licence.sha256 = sum;
      },
    );
    written.push([`${family.folder}/OFL.txt`, licence]);
    for (const [weight, font] of Object.entries(family.weights)) {
      const otf = read(font.path);
      checked(font.path, font.sha256, sha256(otf), (sum) => {
        font.sha256 = sum;
      });
      const digest = tablesDigest(tablesOf(otf).tables);
      checked(`${font.path} (tables)`, font.tables, digest, (sum) => {
        font.tables = sum;
      });
      written.push([woff2Path(family, weight), otfToWoff2(otf)]);
    }
  }
  // Everything matched: only now is anything written.
  for (const [path, bytes] of written) {
    mkdirSync(join(FONTS, path, '..'), { recursive: true });
    writeFileSync(join(FONTS, path), bytes);
  }
  const css = join(FONTS, 'fonts.css');
  writeFileSync(css, withNotoRules(readFileSync(css, 'utf8'), pin));
  if (pinning) writeFileSync(PIN, `${JSON.stringify(pin, null, 2)}\n`);
  const total = written.reduce((sum, [, bytes]) => sum + bytes.length, 0);
  console.log(
    `${pin.families.length} Noto families written to packages/player/fonts (${(total / 1024 / 1024).toFixed(2)} MB), every file checked${pinning ? ' and its checksum recorded' : ''}.`,
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
