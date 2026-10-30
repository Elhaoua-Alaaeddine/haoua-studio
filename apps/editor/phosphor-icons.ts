import { readdirSync, readFileSync } from 'node:fs';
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

export function phosphorIcons(): Plugin {
  return {
    name: 'haoua-phosphor-icons',
    resolveId(id) {
      if (id === LIST || WEIGHTS.some((weight) => id === `${LIST}/${weight}`)) return `\0${id}`;
      return null;
    },
    async load(id) {
      if (!id.startsWith(`\0${LIST}`)) return null;
      const weight = id.slice(`\0${LIST}/`.length);
      if (id === `\0${LIST}`) {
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
      const folder = join(packageRoot(), 'assets', weight);
      const suffix = weight === 'regular' ? '.svg' : `-${weight}.svg`;
      const glyphs: Record<string, string[]> = {};
      for (const file of readdirSync(folder)) {
        if (!file.endsWith(suffix)) continue;
        glyphs[file.slice(0, -suffix.length)] = paths(readFileSync(join(folder, file), 'utf8'));
      }
      return `export default ${JSON.stringify(glyphs)};`;
    },
  };
}
