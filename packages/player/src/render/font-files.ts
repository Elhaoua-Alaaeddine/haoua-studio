import type { CustomFont, FontFile } from '@haoua/course-format';

/**
 * Added languages (ADR 0053): `@font-face` rules for each language's own font file, by the
 * family the course names it by, loaded from wherever the page reads the course's assets. The
 * player puts them in the page; the editor in its window, so the stage shows the same letters.
 */
export function fontFileRules(
  files: readonly FontFile[],
  assetUrl: (key: string) => string,
): string {
  const quote = (value: string) => value.replace(/["\\\n]/g, '');
  return files
    .map(
      (file) =>
        `@font-face { font-family: "${quote(file.family)}"; src: url("${quote(assetUrl(file.asset))}"); font-display: block; }`,
    )
    .join('\n');
}

/**
 * Custom fonts (stage AQ, ADR 0060): an `@font-face` rule for each face the course carries,
 * with its weight (a variable font's range) and style, so bold and italic text uses the
 * family's own bold and italic and the browser fakes them only where the family has none.
 */
export function customFontRules(
  fonts: readonly CustomFont[],
  assetUrl: (key: string) => string,
): string {
  const quote = (value: string) => value.replace(/["\\\n]/g, '');
  return fonts
    .flatMap((font) =>
      font.faces.map((face) => {
        const weight =
          face.maxWeight !== undefined && face.maxWeight > face.weight
            ? `${face.weight} ${face.maxWeight}`
            : String(face.weight);
        return `@font-face { font-family: "${quote(font.family)}"; src: url("${quote(assetUrl(face.asset))}") format("woff2"); font-weight: ${weight}; font-style: ${face.italic ? 'italic' : 'normal'}; font-display: block; }`;
      }),
    )
    .join('\n');
}
