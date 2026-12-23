// Writes THIRD-PARTY-NOTICES.txt for the installer (rollout preparation, ADR 0028): every
// third-party component the app ships, with its licence and the licence text its authors
// include, so each licence's "keep this notice" condition is met.
//
//   node scripts/third-party-notices.mjs [output]   default: out/notices/THIRD-PARTY-NOTICES.txt
//
// What ships:
// - JavaScript packages the editor and the player depend on at run time (`pnpm licenses list
//   --prod`), our own @haoua packages left out;
// - Rust crates the desktop app is built from for Windows, following its normal dependencies
//   from haoua-editor (`cargo metadata`), build and test tools left out;
// - the course fonts in packages/player/fonts, each with its OFL text;
// - Haoua's own FFmpeg build (stage Z, ADR 0031), a separate program under the LGPL 2.1, with
//   its version, configuration and where its exact source is.
// MPL-2.0 components (decision of 21 Oct, editor and build only) say where their source is, as
// that licence asks.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Files that carry a licence or notice, as package authors name them. */
const LICENCE_FILE = /^(licen[cs]e|copying|notice|ofl)([-._].*)?(\.(md|txt|markdown))?$/i;

/** The licence and notice files directly in a package's folder, sorted, with their text. */
export function licenceTexts(folder) {
  if (!folder || !existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((name) => LICENCE_FILE.test(name) && statSync(join(folder, name)).isFile())
    .sort()
    .map((name) => ({ name, text: readFileSync(join(folder, name), 'utf8').trim() }));
}

/** Whitespace-insensitive, so the same licence text matches however it was wrapped. */
const normal = (text) => text.replace(/\s+/g, ' ').trim();

/**
 * One component's section of the notices. A text many components share, such as the Apache
 * License, is printed once at the end (`shared`, by normal form, gives its number).
 */
export function section(component, shared = new Map()) {
  const lines = [
    `${component.name}${component.version ? ` ${component.version}` : ''}`,
    `Licence: ${component.licence || 'not stated'}`,
  ];
  if (component.source) lines.push(`Source: ${component.source}`);
  for (const note of component.notes ?? []) lines.push(note);
  if (/MPL-2\.0/.test(component.licence ?? '')) {
    lines.push(
      'This component is used unmodified under the Mozilla Public License 2.0; its source code is available at the address above.',
    );
  }
  if (component.texts.length === 0) {
    lines.push('', 'Its package includes no licence file; the licence named above applies.');
  }
  for (const text of component.texts) {
    const number = shared.get(normal(text.text));
    lines.push(
      '',
      `--- ${text.name} ---`,
      number ? `(Shared licence text ${number}, at the end.)` : text.text,
    );
  }
  return lines.join('\n');
}

/** The whole file: a heading, the components in name order, then the shared texts. */
export function notices(components) {
  const sorted = [...components].sort(
    (a, b) => a.name.localeCompare(b.name, 'en') || a.version.localeCompare(b.version, 'en'),
  );
  const counts = new Map();
  const first = new Map();
  for (const component of sorted) {
    for (const text of component.texts) {
      const key = normal(text.text);
      counts.set(key, (counts.get(key) ?? 0) + 1);
      if (!first.has(key)) first.set(key, text.text);
    }
  }
  const shared = new Map();
  for (const [key, count] of counts) if (count > 1) shared.set(key, shared.size + 1);
  const rule = '='.repeat(78);
  const sections = sorted.map((component) => `${rule}\n${section(component, shared)}`);
  const appendix = [...shared].map(
    ([key, number]) => `${rule}\nShared licence text ${number}\n\n${first.get(key)}`,
  );
  return `Haoua Studio: third-party notices

Haoua Studio includes the components below. Each is used under the licence named with it; the
licence texts their authors include follow each one. A text that several components include is
printed once, at the end, and numbered.

${[...sections, ...appendix].join('\n\n')}
`;
}

function run(command, args) {
  return execFileSync(command, args, {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    shell: process.platform === 'win32' && command === 'pnpm',
  });
}

function javascript() {
  const listing = JSON.parse(
    run('pnpm', ['licenses', 'list', '--json', '--prod', '--filter', '@haoua/editor...']) || '{}',
  );
  const out = [];
  for (const [licence, packages] of Object.entries(listing)) {
    for (const item of packages) {
      if (item.name.startsWith('@haoua/')) continue;
      item.versions.forEach((version, index) => {
        out.push({
          name: item.name,
          version,
          licence: item.license ?? licence,
          source: item.homepage ?? '',
          texts: licenceTexts(item.paths?.[index]),
        });
      });
    }
  }
  return out;
}

function rust() {
  const metadata = JSON.parse(
    run('cargo', [
      'metadata',
      '--format-version',
      '1',
      '--locked',
      '--filter-platform',
      'x86_64-pc-windows-msvc',
    ]),
  );
  const packages = new Map(metadata.packages.map((p) => [p.id, p]));
  const nodes = new Map(metadata.resolve.nodes.map((n) => [n.id, n]));
  const root = metadata.packages.find((p) => p.name === 'haoua-editor');
  const seen = new Set();
  const queue = [root.id];
  while (queue.length) {
    const id = queue.shift();
    if (seen.has(id)) continue;
    seen.add(id);
    for (const dep of nodes.get(id)?.deps ?? []) {
      // Normal dependencies only: build scripts and tests don't ship.
      if (dep.dep_kinds.some((kind) => kind.kind === null)) queue.push(dep.pkg);
    }
  }
  return [...seen]
    .map((id) => packages.get(id))
    .filter((p) => p.source !== null)
    .map((p) => ({
      name: p.name,
      version: p.version,
      licence: p.license ?? (p.license_file ? `see ${p.license_file}` : ''),
      source: p.repository ?? '',
      texts: licenceTexts(dirname(p.manifest_path)),
    }));
}

function fonts() {
  const folder = join(ROOT, 'packages', 'player', 'fonts');
  // The Noto fonts for added languages (stage AP, ADR 0054): which official release, and its zip.
  const noto = new Map(
    JSON.parse(readFileSync(join(ROOT, 'scripts', 'noto', 'noto.json'), 'utf8')).families.map(
      (family) => [family.folder, family],
    ),
  );
  return readdirSync(folder)
    .filter((name) => statSync(join(folder, name)).isDirectory())
    .map((family) => {
      const pin = noto.get(family);
      return {
        name: `${pin?.family ?? family} (font)`,
        version: pin?.release ?? '',
        licence: 'OFL-1.1',
        source: pin
          ? `https://github.com/notofonts/${pin.repo}/releases/download/${pin.release}/${pin.zip.name} (SHA-256 ${pin.zip.sha256}), regular and bold, converted to WOFF2 unchanged`
          : '',
        texts: licenceTexts(join(folder, family)),
      };
    });
}

/**
 * Haoua's FFmpeg build (stage Z, ADR 0031): run as a separate program, never linked in, under the
 * LGPL 2.1 or later. Its notice says which source it was built from, how, and where that source
 * is: the release of Haoua Studio's repository, and next to each installer (scripts/release.mjs).
 */
export function ffmpeg(
  pin = JSON.parse(readFileSync(join(ROOT, 'scripts', 'ffmpeg', 'ffmpeg.json'), 'utf8')),
  licence = readFileSync(join(ROOT, 'scripts', 'ffmpeg', 'COPYING.LGPLv2.1'), 'utf8'),
) {
  return {
    name: 'FFmpeg',
    version: `${pin.version} (Haoua Studio's build ${pin.build})`,
    licence: 'LGPL-2.1-or-later',
    source: `${pin.source.url} (SHA-256 ${pin.source.sha256})`,
    notes: [
      `The same source, with the build script and its record, is next to each Haoua Studio installer, as ${pin.source.file}, and in the release ${pin.release} of Haoua Studio's repository.`,
      'Haoua Studio runs FFmpeg as a separate program (ffmpeg.exe, ffprobe.exe); it is not linked into Haoua Studio and has not been modified.',
      "Video and sound are encoded by Windows' own Media Foundation encoders; this build contains no encoder for H.264, AAC or MP3.",
      `Built with Microsoft's C compiler, configured with: ${pin.configure.join(' ')}`,
    ],
    texts: [{ name: 'COPYING.LGPLv2.1', text: licence }],
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const output = resolve(ROOT, process.argv[2] ?? 'out/notices/THIRD-PARTY-NOTICES.txt');
  const components = [...javascript(), ...rust(), ...fonts(), ffmpeg()];
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, notices(components));
  console.log(`Wrote ${output}: ${components.length} components.`);
}
