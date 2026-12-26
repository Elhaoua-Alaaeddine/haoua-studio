import { describe, expect, it } from 'vitest';
import en from './en.json';

// The rules of docs/guides/ui-writing.md (ADR 0063) that a test can check: how long each text is
// before its tooltip or its details, which hold the rest.

/** "In about 12 words", with a little room for the names a message carries. */
const MESSAGE_WORDS = 14;
/** The words authors use, and the ones they don't. */
const BANNED = /\bdialects?\b|\bbrand kits?\b/i;

/** Texts longer than the rule, each with its reason. */
const EXCEPTIONS: ReadonlyArray<readonly [test: RegExp, reason: string]> = [
  [/(Help|Hint|Tip|\.help|\.hint|HelpMuted|HelpNotReported)$/, 'shown in a tooltip'],
  [/^states\.help\./, 'shown in a tooltip'],
  [/nstructions$/, 'read by screen readers only'],
  [/^ai\./, 'sent to an AI app, which needs the whole sentence'],
  [/^illustrations\..*Use$/, 'what a picture is for: shown in its tooltip and the AI guide'],
];

const texts = Object.entries(en as Record<string, string>);
const firstLine = (text: string) => text.split('\n\n')[0] ?? '';
const words = (text: string) =>
  firstLine(text)
    // A name filled in counts as one word.
    .replace(/\{[^}]+\}/g, 'x')
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word)).length;

describe('the editor’s text', () => {
  it('is short: what doesn’t fit goes in a tooltip or under Details', () => {
    const long = texts
      .filter(([key]) => !EXCEPTIONS.some(([test]) => test.test(key)))
      .filter(([, text]) => words(text) > MESSAGE_WORDS)
      .map(([key, text]) => `${key} (${words(text)} words): ${firstLine(text)}`);
    expect(long).toEqual([]);
  });

  it('says “language”, not “dialect”, and “client profile”, not “brand kit”', () => {
    const said = texts
      .filter(([, text]) => BANNED.test(text.replace(/\{[^}]+\}/g, '')))
      // The folder an earlier version made, by the name it has on disk.
      .filter(([key]) => !/^profiles\.folder/.test(key))
      .map(([key, text]) => `${key}: ${text}`);
    expect(said).toEqual([]);
  });

  it('has no details without a line, and no line that is only its details again', () => {
    for (const [key, text] of texts) {
      const [line = '', ...details] = text.split('\n\n');
      if (details.length === 0) continue;
      expect(line.trim(), key).not.toBe('');
      expect(details.join(' '), key).not.toContain(line);
    }
  });
});
