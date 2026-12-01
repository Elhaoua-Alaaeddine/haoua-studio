import { describe, expect, it } from 'vitest';
import { appCode, pushedFiles } from './pre-push-e2e.mjs';

// The pre-push hook's Chromium e2e run (ADR 0038: user, 24 Nov 2026; kept for good, 1 Dec).

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const ZERO = '0'.repeat(40);

/** git as the hook would call it, answering from a table. */
function fakeGit(answers) {
  return (args) => {
    const key = args.join(' ');
    return key in answers ? { ok: true, out: answers[key] } : { ok: false, out: '' };
  };
}

describe('which pushes run Playwright', () => {
  it('player, editor, crates, tests and dependencies are app code; docs and scripts are not', () => {
    expect(
      appCode([
        'packages/player/src/player.ts',
        'packages/lms/src/cmi5/adapter.ts',
        'apps/editor/src/App.tsx',
        'crates/packager/src/lib.rs',
        'e2e/lms/cmi5.spec.ts',
        'playwright.config.ts',
        'scripts/e2e-global-setup.mjs',
        'pnpm-lock.yaml',
        'Cargo.lock',
      ]),
    ).toHaveLength(9);
    expect(
      appCode([
        'docs/ci.md',
        'CLAUDE.md',
        'scripts/cmi5/compose.cmi5.yml',
        'scripts/verify.mjs',
        '.githooks/pre-push',
      ]),
    ).toEqual([]);
  });

  it('reads the files changed since what the remote has', () => {
    const git = fakeGit({
      [`cat-file -e ${B}^{commit}`]: '',
      [`diff --name-only ${B} ${A}`]: 'docs/ci.md\npackages/player/src/player.ts',
    });
    expect(pushedFiles(`refs/heads/main ${A} refs/heads/main ${B}\n`, git)).toEqual([
      'docs/ci.md',
      'packages/player/src/player.ts',
    ]);
  });

  it('compares a new branch with where it left main, and skips a deleted one', () => {
    const git = fakeGit({
      [`merge-base ${A} origin/main`]: B,
      [`diff --name-only ${B} ${A}`]: 'docs/PLAN.md',
    });
    expect(
      pushedFiles(
        `refs/heads/new ${A} refs/heads/new ${ZERO}\nrefs/heads/old ${ZERO} refs/heads/old ${B}\n`,
        git,
      ),
    ).toEqual(['docs/PLAN.md']);
  });

  it('runs to be safe when what the push changes can’t be worked out', () => {
    expect(pushedFiles(`refs/heads/main ${A} refs/heads/main ${B}\n`, fakeGit({}))).toBeNull();
  });
});
