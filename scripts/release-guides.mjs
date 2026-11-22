// The guides that go into the release folder name the version colleagues install. 0.2.0 shipped
// saying 0.1.0, so `pnpm release` and a unit test check them (scripts/release-scripts.test.mjs).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** What each guide must say for `version`. */
export const versionLines = (version) => [
  ['installing', `Haoua Studio_${version}_x64-setup.exe`],
  ['user-guide', `This guide is for version ${version}.`],
];

/** One message per guide that doesn't name `version`; none when they all do. */
export function staleGuides(root, version) {
  return versionLines(version)
    .filter(
      ([guide, text]) =>
        !readFileSync(join(root, 'docs/guides', `${guide}.md`), 'utf8').includes(text),
    )
    .map(
      ([guide, text]) =>
        `docs/guides/${guide}.md still names another version: it should say "${text}"`,
    );
}
