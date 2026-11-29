import { type Inline, type RichText, textLinks } from '@haoua/course-format';

/**
 * Links in outline text (Phase 5, ADR 0041), written `[words](address)`: the exported script
 * shows its links that way, and an outline copies them. On import the markup comes off before
 * the verbatim check, which compares the words only, and a link is kept only when the script
 * has that address: an AI can copy a link, never invent one.
 */
const LINK_MARKUP = /\[([^\]\n]+)\]\(([^()\s]+)\)/g;

export interface OutlineLink {
  words: string;
  href: string;
}

/** Rich text as outline text: the plain text, with each link as `[words](address)`. */
export function outlineText(rich: RichText): string {
  const block = (blocks: RichText): string =>
    blocks
      .map((item) => {
        if (item.type !== 'paragraph') return item.items.map(block).join('');
        let line = '';
        let open: { href: string; words: string } | null = null;
        const close = () => {
          if (open) line += `[${open.words}](${open.href})`;
          open = null;
        };
        for (const inline of item.content) {
          const href = inline.type === 'text' ? inline.marks?.link?.href : undefined;
          if (inline.type === 'text' && href) {
            if (open && (open as { href: string }).href !== href) close();
            if (!open) open = { href, words: '' };
            (open as { words: string }).words += inline.text;
            continue;
          }
          close();
          if (inline.type === 'text') line += inline.text;
          else if (inline.type === 'lineBreak') line += '\n';
        }
        close();
        return `${line}\n`;
      })
      .join('');
  return block(rich).replace(/\n$/, '');
}

/** Outline text without its link markup, and the links it wrote, in order. */
export function splitLinks(text: string): { text: string; links: OutlineLink[] } {
  const links: OutlineLink[] = [];
  const plain = text.replace(LINK_MARKUP, (_whole, words: string, href: string) => {
    links.push({ words, href });
    return words;
  });
  return { text: plain, links };
}

/**
 * The script's words with the outline's links on them: each link whose address the script's
 * own text has goes on the first place its words appear, after the last one placed. Null when
 * no link applies, so the words stay plain.
 */
export function withLinks(
  exact: string,
  links: readonly OutlineLink[],
  script: RichText,
): RichText | null {
  const allowed = new Set(textLinks(script).map((link) => link.href));
  const content: Inline[] = [];
  let at = 0;
  for (const link of links) {
    if (!allowed.has(link.href)) continue;
    const start = exact.indexOf(link.words, at);
    if (start < 0) continue;
    if (start > at) content.push({ type: 'text', text: exact.slice(at, start) });
    content.push({ type: 'text', text: link.words, marks: { link: { href: link.href } } });
    at = start + link.words.length;
  }
  if (at === 0) return null;
  if (at < exact.length) content.push({ type: 'text', text: exact.slice(at) });
  return [{ type: 'paragraph', content }];
}
