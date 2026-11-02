/**
 * Numbers as people type them in English and Arabic: Western digits (0–9), Arabic-Indic
 * digits (٠–٩, U+0660–U+0669) and the Persian or Urdu forms (۰–۹, U+06F0–U+06F9) all mean
 * the same. Numeric questions (Phase 2) and the editor's number fields read input with these.
 */

const ARABIC_INDIC_ZERO = 0x0660;
const EXTENDED_ARABIC_INDIC_ZERO = 0x06f0;

/** Invisible direction marks that Arabic text often carries around numbers. */
const DIRECTION_MARKS = /[\u200E\u200F\u061C\u202A-\u202E\u2066-\u2069]/g;

/**
 * Western digits for Arabic-Indic and Persian ones, `.` for the Arabic decimal separator (٫)
 * and `,` for the Arabic thousands separator (٬). Direction marks are removed. Everything
 * else is left as it is.
 */
export function normalizeDigits(text: string): string {
  let out = '';
  for (const char of text.replace(DIRECTION_MARKS, '')) {
    const code = char.codePointAt(0) ?? 0;
    if (code >= ARABIC_INDIC_ZERO && code <= ARABIC_INDIC_ZERO + 9) {
      out += String(code - ARABIC_INDIC_ZERO);
    } else if (code >= EXTENDED_ARABIC_INDIC_ZERO && code <= EXTENDED_ARABIC_INDIC_ZERO + 9) {
      out += String(code - EXTENDED_ARABIC_INDIC_ZERO);
    } else if (char === '٫') {
      out += '.';
    } else if (char === '٬') {
      out += ',';
    } else {
      out += char;
    }
  }
  return out;
}

/**
 * A number typed in any of those digits, or null when the text is not one number. Accepts a
 * sign (`-`, `+` or the minus sign −), spaces around it, and thousands separators. A lone
 * comma is a decimal comma ("2,5" is 2.5) unless it groups thousands ("1,000" is 1000).
 */
export function parseNumber(text: string): number | null {
  let value = normalizeDigits(text)
    .trim()
    .replace(/^−/, '-')
    // Spaces, no-break spaces and thin spaces group thousands too.
    .replace(/[\s  ]/g, '');
  const hasPoint = value.includes('.');
  const groups = /^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(value);
  if (hasPoint || groups) value = value.replace(/,/g, '');
  else value = value.replace(',', '.');
  if (!/^[-+]?(\d+(\.\d*)?|\.\d+)$/.test(value)) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
