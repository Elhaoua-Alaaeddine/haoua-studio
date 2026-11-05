// Writes latest.json, the file a Haoua Studio with updates on reads to find a newer version
// (docs/guides/updates.md, ADR 0028), from the release build's installer signature.
//
//   node scripts/update-manifest.mjs <installer URL> "<what changed>" [output]
//
// The signature is the `.sig` file the build writes beside the installer when it is built
// with the update signing key. Default output: out/release/<version>/latest.json.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** The updater's manifest for one Windows installer (Tauri's static JSON format). */
export function manifest({ version, notes, date, signature, url }) {
  if (!/^https:\/\//.test(url)) throw new Error('The installer URL must start with https://.');
  if (!signature.trim()) throw new Error('The signature is empty: build with the signing key.');
  return {
    version,
    notes,
    pub_date: date.toISOString(),
    platforms: { 'windows-x86_64': { signature: signature.trim(), url } },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [url, notes = ''] = process.argv.slice(2);
  if (!url) {
    console.error('Usage: node scripts/update-manifest.mjs <installer URL> "<what changed>"');
    process.exit(1);
  }
  const conf = JSON.parse(
    readFileSync(join(ROOT, 'apps/editor/src-tauri/tauri.conf.json'), 'utf8'),
  );
  const version = conf.version;
  const installer = `Haoua Studio_${version}_x64-setup.exe`;
  const signature = readFileSync(
    join(ROOT, 'target/release/bundle/nsis', `${installer}.sig`),
    'utf8',
  );
  const output = resolve(ROOT, process.argv[4] ?? `out/release/${version}/latest.json`);
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(
    output,
    `${JSON.stringify(manifest({ version, notes, date: new Date(), signature, url }), null, 2)}\n`,
  );
  console.log(`Wrote ${output}.`);
}
