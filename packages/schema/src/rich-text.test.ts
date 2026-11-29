import type { RichText } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { readRichText, writeRichText } from './rich-text';

function fragment(): Y.XmlFragment {
  return new Y.Doc().getXmlFragment('text');
}

const SAMPLE: RichText = [
  {
    type: 'paragraph',
    align: 'start',
    dir: 'auto',
    content: [
      { type: 'text', text: 'Your score: ', marks: { bold: true, size: 32, color: '#0F766E' } },
      { type: 'variable', variableId: 'builtin.score', format: 'percent' },
      { type: 'text', text: ' ' },
      { type: 'variable', variableId: 'attempts' },
    ],
  },
  {
    type: 'orderedList',
    items: [
      [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'عنوان مرسل لا يطابق الجهة، مثل ' },
            { type: 'text', text: 'it-support@examp1e-mail.com', marks: { italic: true } },
          ],
        },
      ],
      [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Line one', marks: { underline: true, font: 'Montserrat' } },
            { type: 'lineBreak' },
            { type: 'text', text: 'Line two' },
          ],
        },
        { type: 'bulletList', items: [[{ type: 'paragraph', content: [] }]] },
      ],
    ],
  },
];

describe('rich text', () => {
  it('round-trips through a Y.XmlFragment', () => {
    const target = fragment();
    writeRichText(target, SAMPLE);
    expect(readRichText(target)).toEqual(SAMPLE);
  });

  it('stores content the way y-prosemirror does for TipTap', () => {
    const target = fragment();
    writeRichText(target, SAMPLE);
    const [paragraph, list] = target.toArray() as Y.XmlElement[];
    expect(paragraph?.nodeName).toBe('paragraph');
    expect(paragraph?.getAttribute('textAlign')).toBe('start');
    const [run, variable] = paragraph?.toArray() ?? [];
    expect((run as Y.XmlText).toDelta()).toEqual([
      {
        insert: 'Your score: ',
        attributes: {
          bold: {},
          textStyle: { color: '#0F766E', fontSize: '32px', fontFamily: null },
        },
      },
    ]);
    expect((variable as Y.XmlElement).nodeName).toBe('variable');
    expect((variable as Y.XmlElement).getAttribute('format')).toBe('percent');
    expect(list?.nodeName).toBe('orderedList');
    expect((list?.toArray()[0] as Y.XmlElement | undefined)?.nodeName).toBe('listItem');
  });

  it('replaces earlier content', () => {
    const target = fragment();
    writeRichText(target, SAMPLE);
    const replacement: RichText = [{ type: 'paragraph', content: [{ type: 'text', text: 'New' }] }];
    writeRichText(target, replacement);
    expect(readRichText(target)).toEqual(replacement);
  });

  it('joins neighbouring runs with the same marks and drops empty ones', () => {
    const target = fragment();
    writeRichText(target, [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Act ', marks: { bold: true } },
          { type: 'text', text: '' },
          { type: 'text', text: 'now', marks: { bold: true } },
        ],
      },
    ]);
    expect(readRichText(target)).toEqual([
      { type: 'paragraph', content: [{ type: 'text', text: 'Act now', marks: { bold: true } }] },
    ]);
  });

  it('skips blocks and attributes it does not know', () => {
    const target = fragment();
    const unknown = new Y.XmlElement('horizontalRule');
    const paragraph = new Y.XmlElement('paragraph');
    paragraph.setAttribute('textAlign', 'left');
    target.insert(0, [unknown, paragraph]);
    expect(readRichText(target)).toEqual([{ type: 'paragraph', content: [] }]);
  });

  it('reads a missing fragment as empty text', () => {
    expect(readRichText(undefined)).toEqual([]);
  });
});

describe('links (Phase 5)', () => {
  it('round-trips a link as TipTap’s link mark', () => {
    const rich: RichText = [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Read ' },
          {
            type: 'text',
            text: 'the policy',
            marks: { bold: true, link: { href: '{PolicyURL}' } },
          },
        ],
      },
    ];
    const target = fragment();
    writeRichText(target, rich);
    const text = (target.toArray()[0] as Y.XmlElement).toArray()[0] as Y.XmlText;
    expect(JSON.stringify(text.toDelta())).toContain('"link":{"href":"{PolicyURL}"}');
    expect(readRichText(target)).toEqual(rich);
  });
});
