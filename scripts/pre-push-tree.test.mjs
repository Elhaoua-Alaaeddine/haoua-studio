import { describe, expect, it } from 'vitest';
import { treeProblem } from './pre-push-tree.mjs';

// The pre-push hook checks exactly what is pushed (user, 12 Dec 2026).

const HEAD = 'a'.repeat(40);
const OLD = 'b'.repeat(40);
const OTHER = 'c'.repeat(40);
const ZERO = '0'.repeat(40);

/** git as the hook would call it, answering from a table. */
function fakeGit(answers) {
  return (args) => {
    const key = args.join(' ');
    return key in answers ? { ok: true, out: answers[key] } : { ok: true, out: '' };
  };
}

const line = (ref, sha) => `${ref} ${sha} ${ref} ${ZERO}`;

describe('what the pre-push checks test', () => {
  it('passes a push of HEAD from a clean working tree', () => {
    const git = fakeGit({ 'rev-parse HEAD': HEAD });
    expect(treeProblem(line('refs/heads/main', HEAD), git)).toBeNull();
  });

  it('stops a push while changes are left out of the commit, and lists them', () => {
    const git = fakeGit({
      'rev-parse HEAD': HEAD,
      'status --porcelain --untracked-files=normal':
        ' M apps/editor/src/recordings/RecordingsDialog.tsx\n?? e2e/editor/layout.spec.ts',
    });
    const problem = treeProblem(line('refs/heads/main', HEAD), git);
    expect(problem).toContain('these files differ from the commit being pushed');
    expect(problem).toContain(' M apps/editor/src/recordings/RecordingsDialog.tsx');
    expect(problem).toContain('?? e2e/editor/layout.spec.ts');
    expect(problem).toContain('git stash push --include-untracked');
  });

  it('stops a push of a commit other than HEAD, unless GitHub already has it', () => {
    const git = fakeGit({
      'rev-parse HEAD': HEAD,
      [`branch -r --contains ${OLD}`]: 'origin/main',
    });
    // A tag on a commit pushed before: nothing new can break main.
    expect(treeProblem(line('refs/tags/v0.8.2', OLD), git)).toBeNull();
    expect(treeProblem(line('refs/heads/topic', OTHER), git)).toMatch(
      /refs\/heads\/topic is ccccccc, not the commit checked out/,
    );
  });

  it('ignores a deleted ref', () => {
    const git = fakeGit({ 'rev-parse HEAD': HEAD });
    expect(treeProblem(`(delete) ${ZERO} refs/heads/old ${OLD}`, git)).toBeNull();
  });
});
