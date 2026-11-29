import type { RichText } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { outlineText, splitLinks, withLinks } from './links';

// Links in outline text (Phase 5, ADR 0041): shown as [words](address), kept only when the
// script has the address.

const script: RichText = [
  {
    type: 'paragraph',
    content: [
      { type: 'text', text: 'Read ' },
      { type: 'text', text: 'the policy', marks: { link: { href: 'https://example.com/policy' } } },
      { type: 'text', text: ' before you start.' },
    ],
  },
];

describe('outline links', () => {
  it('shows a link in exported text as [words](address)', () => {
    expect(outlineText(script)).toBe(
      'Read [the policy](https://example.com/policy) before you start.',
    );
  });

  it('takes the markup off for matching, keeping the links in order', () => {
    expect(splitLinks('Read [the policy](https://example.com/policy) first')).toEqual({
      text: 'Read the policy first',
      links: [{ words: 'the policy', href: 'https://example.com/policy' }],
    });
  });

  it('keeps a link the script has, and drops one an AI made up', () => {
    const kept = withLinks(
      'Read the policy',
      [{ words: 'the policy', href: 'https://example.com/policy' }],
      script,
    );
    expect(kept).toEqual([
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Read ' },
          {
            type: 'text',
            text: 'the policy',
            marks: { link: { href: 'https://example.com/policy' } },
          },
        ],
      },
    ]);
    expect(
      withLinks(
        'Read the policy',
        [{ words: 'the policy', href: 'https://phish.example' }],
        script,
      ),
    ).toBeNull();
  });
});
