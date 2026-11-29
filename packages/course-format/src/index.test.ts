import { describe, expect, it } from 'vitest';
import {
  COURSE_FORMAT_VERSION,
  followableHref,
  type Geometry,
  hasText,
  linkProblem,
  type MediaRef,
  plainText,
  type RichText,
  resolveGeometry,
  resolveMedia,
  textLinks,
} from './index';

describe('course-format', () => {
  it('starts at format version 1', () => {
    expect(COURSE_FORMAT_VERSION).toBe(1);
  });
});

describe('resolveGeometry', () => {
  const geometry: Geometry = {
    base: { x: 80, y: 170, width: 720, height: 220, rotation: 0 },
    ar: { x: 480 },
  };

  it('applies the language override over the shared geometry', () => {
    expect(resolveGeometry(geometry, 'ar')).toEqual({
      x: 480,
      y: 170,
      width: 720,
      height: 220,
      rotation: 0,
    });
  });

  it('falls back to the shared geometry when a language has no override', () => {
    expect(resolveGeometry(geometry, 'en')).toEqual(geometry.base);
  });
});

describe('resolveMedia', () => {
  it('uses the language variant when there is one', () => {
    const media: MediaRef = { base: 'shared.png', ar: 'arabic.png' };
    expect(resolveMedia(media, 'ar')).toBe('arabic.png');
    expect(resolveMedia(media, 'en')).toBe('shared.png');
  });

  it('can have variants without a shared file', () => {
    const media: MediaRef = { base: null, en: 'english.png' };
    expect(resolveMedia(media, 'en')).toBe('english.png');
    expect(resolveMedia(media, 'ar')).toBeNull();
  });
});

describe('plainText', () => {
  const rich: RichText = [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Your score: ', marks: { bold: true } },
        { type: 'variable', variableId: 'builtin.score' },
        { type: 'text', text: '%' },
      ],
    },
    {
      type: 'orderedList',
      items: [
        [{ type: 'paragraph', content: [{ type: 'text', text: 'الإلحاح أو التهديد' }] }],
        [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'it-support@' },
              { type: 'lineBreak' },
              { type: 'text', text: 'examp1e-mail.com' },
            ],
          },
        ],
      ],
    },
  ];

  it('joins paragraphs and list items with newlines and drops variables', () => {
    expect(plainText(rich)).toBe(
      'Your score: %\nالإلحاح أو التهديد\nit-support@\nexamp1e-mail.com',
    );
  });

  it('treats whitespace-only text as empty', () => {
    expect(hasText([{ type: 'paragraph', content: [{ type: 'text', text: '  ' }] }])).toBe(false);
    expect(hasText([])).toBe(false);
    expect(hasText(rich)).toBe(true);
  });
});

describe('links (Phase 5)', () => {
  it('judges an address: web and email are fine, http is insecure, the rest unsupported', () => {
    expect(linkProblem('https://example.com/policy?x=1')).toBeNull();
    expect(linkProblem('mailto:it@example.com?subject=Help')).toBeNull();
    expect(linkProblem('http://example.com')).toBe('insecure');
    expect(linkProblem('  ')).toBe('empty');
    expect(linkProblem('javascript:alert(1)')).toBe('unsupported');
    expect(linkProblem('file:///c:/x.pdf')).toBe('unsupported');
    expect(linkProblem('{PolicyURL}')).toBe('unsupported');
    expect(followableHref(' https://example.com ')).toBe('https://example.com');
    expect(followableHref('http://example.com')).toBe('http://example.com');
    expect(followableHref('javascript:alert(1)')).toBeNull();
  });

  it('lists a text’s links in order, one per run of linked words', () => {
    const link = (href: string) => ({ link: { href } });
    const rich: RichText = [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'the ', marks: link('https://a.example') },
          { type: 'text', text: 'policy', marks: { ...link('https://a.example'), bold: true } },
          { type: 'text', text: ' and ' },
          { type: 'text', text: 'help', marks: link('mailto:it@a.example') },
        ],
      },
      {
        type: 'bulletList',
        items: [
          [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'x', marks: link('https://b.example') }],
            },
          ],
        ],
      },
    ];
    expect(textLinks(rich).map((l) => l.href)).toEqual([
      'https://a.example',
      'mailto:it@a.example',
      'https://b.example',
    ]);
  });
});
