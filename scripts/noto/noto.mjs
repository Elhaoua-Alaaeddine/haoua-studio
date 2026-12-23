// The Noto fonts' pin and fonts.css rules (stage AP, ADR 0054), shared by scripts/fetch-noto.mjs
// and its test.
import { createHash } from 'node:crypto';

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** The SHA-256 of a font's tables sorted by tag, each its tag then its bytes. */
export function tablesDigest(tables) {
  const hash = createHash('sha256');
  for (const [tag, bytes] of [...tables].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    hash.update(tag);
    hash.update(bytes);
  }
  return hash.digest('hex');
}

/** The WOFF2 file of a family's weight, under packages/player/fonts. */
export const woff2Path = (family, weight) => `${family.folder}/${family.folder}-${weight}.woff2`;

const START = '/* Noto fonts for added languages';
/** The rules fonts.css carries for the Noto families: each family whole, regular and bold. */
export function notoRules(pin) {
  const rules = pin.families.flatMap((family) =>
    Object.keys(family.weights).map(
      (weight) => `@font-face {
  font-family: "${family.family}";
  font-style: normal;
  font-weight: ${weight};
  font-display: swap;
  src: url("${woff2Path(family, weight)}") format("woff2");
}`,
    ),
  );
  return `${START} (stage AP, ADR 0054): the official Noto releases, pinned in
 * scripts/noto/noto.json and written by scripts/fetch-noto.mjs. Do not edit below this line. */

${rules.join('\n\n')}
`;
}

/** fonts.css with the Noto rules in place of any there before. */
export function withNotoRules(css, pin) {
  const at = css.indexOf(START);
  const before = (at < 0 ? css : css.slice(0, at)).trimEnd();
  return `${before}\n\n${notoRules(pin)}`;
}
