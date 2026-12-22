import type { FontFile } from '@haoua/course-format';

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
