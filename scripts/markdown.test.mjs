import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { inline, markdown, page } from './markdown.mjs';

// The guides that go out with a release, as web pages (rollout preparation).

describe('markdown', () => {
  it('marks code, bold and links, and escapes the rest', () => {
    expect(inline('Press **Run anyway** in `C:\\x` <now> [docs](https://example.com/a)')).toBe(
      'Press <strong>Run anyway</strong> in <code>C:\\x</code> &lt;now&gt; <a href="https://example.com/a">docs</a>',
    );
    // Inside code nothing is marked.
    expect(inline('`**not bold**`')).toBe('<code>**not bold**</code>');
  });

  it('makes headings, paragraphs and nested lists, ordered or not', () => {
    const html = markdown(
      [
        '# Title',
        '',
        'One line',
        'continues here.',
        '',
        '1. First',
        '2. Second, with:',
        '   - a point',
        '   - another',
        '',
        '- Bullet',
        '  wrapped.',
      ].join('\n'),
    );
    expect(html).toBe(
      [
        '<h1>Title</h1>',
        '<p>One line continues here.</p>',
        '<ol>',
        '<li>First</li>',
        '<li>Second, with:',
        '<ul>',
        '<li>a point</li>',
        '<li>another</li>',
        '</ul></li>',
        '</ol>',
        '<ul>',
        '<li>Bullet wrapped.</li>',
        '</ul>',
      ].join('\n'),
    );
  });

  it('makes tables and code blocks', () => {
    const html = markdown('| A | B |\n| --- | --- |\n| **x** | y |\n\n```\na < b\n```');
    expect(html).toContain('<thead><tr><th>A</th><th>B</th></tr></thead>');
    expect(html).toContain('<tr><td><strong>x</strong></td><td>y</td></tr>');
    expect(html).toContain('<pre><code>a &lt; b</code></pre>');
  });

  it('turns the guides into whole pages with nothing lost', () => {
    for (const guide of ['user-guide', 'installing']) {
      const source = readFileSync(new URL(`../docs/guides/${guide}.md`, import.meta.url), 'utf8');
      const html = page('Guide', source);
      expect(html).toMatch(/^<!doctype html>/);
      // Every heading and list item of the source is in the page.
      const headings = source.match(/^#{1,4} /gm)?.length ?? 0;
      expect(html.match(/<h[1-4]>/g)?.length).toBe(headings);
      const items = source.match(/^ *(?:[-*]|\d+\.) /gm)?.length ?? 0;
      expect(html.match(/<li>/g)?.length).toBe(items);
      expect(html).not.toMatch(/\*\*|^#|\]\(/m);
    }
  });
});
