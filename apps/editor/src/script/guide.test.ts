import { MARKER_NAMES } from '@haoua/schema';
import { describe, expect, it } from 'vitest';
import guide from '../../../../docs/guides/script-writing.md?raw';

// The writers' guide is also the script template's first page (haoua-docx reads it when Haoua
// is built), so it must name exactly the markers the importer reads.
describe('the writers’ guide', () => {
  it('lists exactly the markers the importer reads', () => {
    const section = guide.slice(guide.indexOf('\n## Markers\n'), guide.indexOf('\n## Example\n'));
    const named = new Set([...section.matchAll(/^\| `\[([A-Z]+)/gm)].map((match) => match[1]));
    expect([...named].sort()).toEqual([...MARKER_NAMES].sort());
  });
});
