import { readdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Plugin } from 'vite';

/**
 * The icon library (stage M, ADR 0019): Phosphor's outline ("regular") and filled icons,
 * MIT licensed, read from @phosphor-icons/core at build time into three modules the editor
 * loads when the icon picker first opens:
 *
 * - `virtual:phosphor-icons`: the searchable list, `[name, words]` per icon;
 * - `virtual:phosphor-icons/regular` and `/fill`: each icon's path data, by name.
 *
 * Brand logos are left out: they are other companies' trademarks, not icons to reuse.
 */
const LIST = 'virtual:phosphor-icons';
const WEIGHTS = ['regular', 'fill'] as const;

function packageRoot(): string {
  const require = createRequire(import.meta.url);
  return join(dirname(require.resolve('@phosphor-icons/core')), '..');
}

/** Each path's `d`; the library's SVGs are paths in `currentColor` and nothing else. */
function paths(svg: string): string[] {
  return [...svg.matchAll(/<path\b[^>]*\sd="([^"]+)"/g)].flatMap((match) =>
    match[1] ? [match[1]] : [],
  );
}

/** The searchable list's code. */
async function listModule(): Promise<string> {
  const { icons } = await import('@phosphor-icons/core');
  const list = icons
    .filter((icon) => !icon.categories.includes('brands' as never))
    .map((icon) => [
      icon.name,
      [icon.name.replaceAll('-', ' '), ...icon.tags.filter((tag) => !tag.startsWith('*'))]
        .join(' ')
        .toLowerCase(),
    ]);
  return `export default ${JSON.stringify(list)};`;
}

/** One weight's path data, read in parallel. */
async function glyphModule(weight: (typeof WEIGHTS)[number]): Promise<string> {
  const folder = join(packageRoot(), 'assets', weight);
  const suffix = weight === 'regular' ? '.svg' : `-${weight}.svg`;
  const files = (await readdir(folder)).filter((file) => file.endsWith(suffix));
  const svgs = await Promise.all(files.map((file) => readFile(join(folder, file), 'utf8')));
  const glyphs: Record<string, string[]> = {};
  files.forEach((file, index) => {
    glyphs[file.slice(0, -suffix.length)] = paths(svgs[index] ?? '');
  });
  return `export default ${JSON.stringify(glyphs)};`;
}

export function phosphorIcons(): Plugin {
  // Each module on its own, so the list never waits for the 3,000 drawing files.
  const modules = new Map<string, Promise<string>>();
  const ready = (id: string): Promise<string> => {
    let code = modules.get(id);
    if (!code) {
      const weight = WEIGHTS.find((candidate) => id === `\0${LIST}/${candidate}`);
      code = weight ? glyphModule(weight) : listModule();
      modules.set(id, code);
    }
    return code;
  };
  return {
    name: 'haoua-phosphor-icons',
    // Read as soon as the dev server or build starts, without blocking it. Read on the first
    // request, one file at a time, the 3,000 files took 20 s on a cold disk and stalled every
    // other request to the server meanwhile.
    buildStart() {
      for (const id of [LIST, ...WEIGHTS.map((weight) => `${LIST}/${weight}`)]) {
        ready(`\0${id}`).catch(() => undefined);
      }
    },
    resolveId(id) {
      if (id === LIST || WEIGHTS.some((weight) => id === `${LIST}/${weight}`)) return `\0${id}`;
      return null;
    },
    async load(id) {
      if (!id.startsWith(`\0${LIST}`)) return null;
      return ready(id);
    },
  };
}
