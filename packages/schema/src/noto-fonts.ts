/**
 * The Noto fonts Haoua ships for added languages (stage AP, ADR 0054), regular and bold, by the
 * scripts they draw (ISO 15924, as `Intl.Locale` names them). In step with
 * scripts/noto/noto.json, which scripts/noto/noto.test.mjs checks.
 */
export interface NotoFont {
  family: string;
  scripts: readonly string[];
  /** How authors tell two fonts for one script apart: Urdu's Nastaliq and its plain choice. */
  style?: 'nastaliq' | 'plain';
}

export const NOTO_FONTS: readonly NotoFont[] = [
  { family: 'Noto Nastaliq Urdu', scripts: ['Arab'], style: 'nastaliq' },
  { family: 'Noto Sans Arabic', scripts: ['Arab'], style: 'plain' },
  { family: 'Noto Sans Devanagari', scripts: ['Deva'] },
  { family: 'Noto Sans Bengali', scripts: ['Beng'] },
  { family: 'Noto Sans Malayalam', scripts: ['Mlym'] },
  { family: 'Noto Sans Tamil', scripts: ['Taml'] },
  { family: 'Noto Sans Telugu', scripts: ['Telu'] },
  { family: 'Noto Sans Kannada', scripts: ['Knda'] },
  { family: 'Noto Sans Gujarati', scripts: ['Gujr'] },
  { family: 'Noto Sans Gurmukhi', scripts: ['Guru'] },
  { family: 'Noto Sans Sinhala', scripts: ['Sinh'] },
  { family: 'Noto Sans Thai', scripts: ['Thai'] },
  { family: 'Noto Sans Myanmar', scripts: ['Mymr'] },
  { family: 'Noto Sans Ethiopic', scripts: ['Ethi'] },
  { family: 'Noto Sans Hebrew', scripts: ['Hebr'] },
  { family: 'Noto Sans', scripts: ['Cyrl', 'Grek', 'Latn'] },
];

/** The script a language is written in, as the browser knows it (`Arab`, `Deva`), or null. */
export function scriptOf(tag: string): string | null {
  try {
    return new Intl.Locale(tag).maximize().script ?? null;
  } catch {
    return null;
  }
}

/** The Noto fonts that draw a language's script, Urdu's Nastaliq first; every one if unknown. */
export function notoFontsFor(tag: string): NotoFont[] {
  const script = scriptOf(tag);
  const fitting = NOTO_FONTS.filter((font) => script !== null && font.scripts.includes(script));
  return fitting.length ? fitting : [...NOTO_FONTS];
}

/**
 * The font a language starts with when it is added (the user, 23 Dec 2026): Urdu in Noto
 * Nastaliq Urdu; any other script the course fonts don't draw in its Noto font, Arabic script
 * included, as Persian's and Pashto's letters go beyond Arabic's; Vietnamese in Noto Sans, for
 * its letters beyond Latin's. Other Latin-script languages keep the course font, and Chinese,
 * Japanese and Korean, which Haoua doesn't ship, a font file of the author's.
 */
export function defaultFontFor(tag: string): string | undefined {
  const language = tag.toLowerCase().split('-')[0] ?? '';
  if (language === 'ur') return 'Noto Nastaliq Urdu';
  const script = scriptOf(tag);
  if (script === null) return undefined;
  if (script === 'Latn') return language === 'vi' ? 'Noto Sans' : undefined;
  if (script === 'Arab') return 'Noto Sans Arabic';
  return NOTO_FONTS.find((font) => font.scripts.includes(script))?.family;
}
