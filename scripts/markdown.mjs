// A small Markdown to HTML converter for the guides that go out with a release (rollout
// preparation): headings, paragraphs, lists nested by indentation, tables, code, bold, inline
// code and links. Only what our guides use; no dependency.

const escapeHtml = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Inline marks: `code`, **bold**, [links](https://…). Everything else is escaped. */
export function inline(text) {
  const parts = text.split(/(`[^`]+`)/);
  return parts
    .map((part) => {
      if (part.startsWith('`') && part.endsWith('`') && part.length > 1) {
        return `<code>${escapeHtml(part.slice(1, -1))}</code>`;
      }
      return escapeHtml(part)
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>');
    })
    .join('');
}

const indentOf = (line) => line.match(/^ */)[0].length;
const ITEM = /^( *)([-*]|\d+\.) (.*)$/;

/** Markdown to HTML body content. */
export function markdown(source) {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  let index = 0;

  function block(minIndent) {
    const out = [];
    let paragraph = [];
    const flush = () => {
      if (paragraph.length) out.push(`<p>${inline(paragraph.join(' '))}</p>`);
      paragraph = [];
    };
    while (index < lines.length) {
      const line = lines[index];
      if (line.trim() === '') {
        flush();
        index++;
        continue;
      }
      if (indentOf(line) < minIndent) break;
      const text = line.slice(minIndent);
      const heading = text.match(/^(#{1,4}) (.*)$/);
      const fence = text.match(/^```/);
      const item = line.match(ITEM);
      if (heading) {
        flush();
        out.push(`<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`);
        index++;
      } else if (fence) {
        flush();
        index++;
        const code = [];
        while (index < lines.length && !lines[index].slice(minIndent).startsWith('```')) {
          code.push(lines[index].slice(minIndent));
          index++;
        }
        index++;
        out.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
      } else if (text.startsWith('|')) {
        flush();
        const rows = [];
        while (index < lines.length && lines[index].slice(minIndent).startsWith('|')) {
          rows.push(lines[index].slice(minIndent));
          index++;
        }
        out.push(table(rows));
      } else if (item && indentOf(line) === minIndent) {
        flush();
        out.push(list(minIndent));
      } else {
        paragraph.push(text.trim());
        index++;
      }
    }
    flush();
    return out.join('\n');
  }

  function list(indent) {
    const ordered = /^\d+\./.test(lines[index].trim());
    const items = [];
    while (index < lines.length) {
      const match = lines[index].match(ITEM);
      if (!match || match[1].length !== indent || /^\d+\./.test(match[2]) !== ordered) break;
      // The item's own content starts where its text does.
      const contentIndent = indent + match[2].length + 1;
      const first = match[3];
      index++;
      const rest = [];
      let body = '';
      // Lines that continue the item's first paragraph.
      while (
        index < lines.length &&
        lines[index].trim() !== '' &&
        indentOf(lines[index]) >= contentIndent &&
        !ITEM.test(lines[index]) &&
        !lines[index].trim().startsWith('```') &&
        !lines[index].trim().startsWith('|')
      ) {
        rest.push(lines[index].trim());
        index++;
      }
      // Blank lines inside the item, and anything indented under it.
      let nested = '';
      while (index < lines.length) {
        const next = lines.slice(index).find((l) => l.trim() !== '');
        if (next === undefined || indentOf(next) < contentIndent) break;
        nested += block(contentIndent);
      }
      body = inline([first, ...rest].join(' '));
      items.push(`<li>${body}${nested ? `\n${nested}` : ''}</li>`);
      while (index < lines.length && lines[index].trim() === '') {
        const next = lines.slice(index).find((l) => l.trim() !== '');
        const nextItem = next?.match(ITEM);
        if (!nextItem || nextItem[1].length !== indent) break;
        index++;
      }
    }
    const tag = ordered ? 'ol' : 'ul';
    return `<${tag}>\n${items.join('\n')}\n</${tag}>`;
  }

  return block(0);
}

function table(rows) {
  const cells = (row) =>
    row
      .trim()
      .replace(/^\||\|$/g, '')
      .split('|')
      .map((cell) => cell.trim());
  const [head, , ...body] = rows;
  const th = cells(head)
    .map((cell) => `<th>${inline(cell)}</th>`)
    .join('');
  const trs = body.map(
    (row) =>
      `<tr>${cells(row)
        .map((c) => `<td>${inline(c)}</td>`)
        .join('')}</tr>`,
  );
  return `<table>\n<thead><tr>${th}</tr></thead>\n<tbody>\n${trs.join('\n')}\n</tbody>\n</table>`;
}

/** A whole page, readable in any browser, with no outside files. */
export function page(title, source) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
body { font-family: "Segoe UI", system-ui, sans-serif; line-height: 1.55; max-width: 48rem; margin: 2rem auto; padding: 0 1rem; color: #1f2937; background: #fff; }
h1 { font-size: 1.9rem; } h2 { margin-top: 2rem; border-bottom: 1px solid #e5e7eb; padding-bottom: .25rem; }
code { background: #f3f4f6; padding: .1rem .3rem; border-radius: .25rem; font-size: .9em; }
pre { background: #f3f4f6; padding: .75rem; overflow-x: auto; border-radius: .375rem; }
pre code { background: none; padding: 0; }
table { border-collapse: collapse; width: 100%; font-size: .95em; }
th, td { border: 1px solid #d1d5db; padding: .4rem .5rem; text-align: start; vertical-align: top; }
th { background: #f9fafb; }
</style>
</head>
<body>
${markdown(source)}
</body>
</html>
`;
}
