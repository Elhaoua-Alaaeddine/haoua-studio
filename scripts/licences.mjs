// The dependency licence lists (CLAUDE.md) and an SPDX expression check, shared by
// check-player-boundary.mjs and check-licences.mjs.

/** Anything that ships inside a course: the player runtime. */
export const PLAYER_LICENCES = new Set([
  'MIT',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'ISC',
  'OFL-1.1',
]);

/** The editor app, build tools and Rust crates: the player's list plus Zlib and Unicode-3.0. */
export const EDITOR_LICENCES = new Set([...PLAYER_LICENCES, 'Zlib', 'Unicode-3.0']);

/**
 * Licences approved for named packages only, in the editor app and build tools, never the
 * player (user, 21 Oct 2026). MPL-2.0 files are never modified.
 */
export const NAMED_EXCEPTIONS = [
  {
    licence: 'MPL-2.0',
    // Through Tauri (cssparser, selectors, dtoa-short via tauri-utils; option-ext via dirs),
    // and lightningcss with its per-platform binaries through Tailwind and Vite.
    packages: /^(cssparser|cssparser-macros|selectors|dtoa-short|option-ext|lightningcss(-.+)?)$/,
  },
  { licence: '0BSD', packages: /^tslib$/ },
];

/**
 * Licences approved for test tools only (user, 10 Nov 2026): axe-core checks pages for
 * accessibility problems in the end-to-end tests. Never in the editor's or the player's
 * shipped code; check-licences.mjs checks their run-time dependencies without these.
 */
export const TEST_ONLY_EXCEPTIONS = [{ licence: 'MPL-2.0', packages: /^axe-core$/ }];

/**
 * Whether an SPDX expression can be used under licences `isAllowed` accepts: one side of an
 * OR, both sides of an AND. "A/B" is the old way of writing "A OR B"; an exception (WITH)
 * keeps the licence it adds to.
 */
export function allowedBy(expression, isAllowed) {
  const tokens = expression.replace(/\//g, ' OR ').match(/[()]|[^\s()]+/g) ?? [];
  let at = 0;
  const either = () => {
    let ok = both();
    while (tokens[at] === 'OR') {
      at++;
      ok = both() || ok;
    }
    return ok;
  };
  const both = () => {
    let ok = one();
    while (tokens[at] === 'AND') {
      at++;
      ok = one() && ok;
    }
    return ok;
  };
  const one = () => {
    if (tokens[at] === '(') {
      at++;
      const ok = either();
      at++;
      return ok;
    }
    const licence = tokens[at++];
    if (tokens[at] === 'WITH') at += 2;
    return isAllowed(licence);
  };
  return tokens.length > 0 && either() && at === tokens.length;
}

/**
 * Whether a package outside the player may be used under `expression`; with `tests`, in
 * test tools, where the test-only exceptions apply too.
 */
export function editorAllows(name, expression, { tests = false } = {}) {
  const exceptions = tests ? [...NAMED_EXCEPTIONS, ...TEST_ONLY_EXCEPTIONS] : NAMED_EXCEPTIONS;
  return allowedBy(
    expression,
    (licence) =>
      EDITOR_LICENCES.has(licence) ||
      exceptions.some((e) => e.licence === licence && e.packages.test(name)),
  );
}
