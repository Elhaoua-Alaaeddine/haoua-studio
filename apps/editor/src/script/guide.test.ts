import { MARKER_NAMES, questionRules } from '@haoua/schema';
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

  // Stage AD (ADR 0044): it is also the source of the AI guide's rules for marking a question.
  it('gives the AI guide each question marker’s meaning', () => {
    const rules = questionRules(guide).split('\n');
    expect(rules).toHaveLength(6);
    for (const rule of rules) expect(rule).toMatch(/in a marked script: \S.+\. In the outline: /);
  });
});
