// Part of the pre-push hook (.githooks/pre-push; docs/ci.md, ADR 0038): the checks run on the
// working tree, so the hook first makes sure the working tree is exactly what is pushed (user,
// 12 Dec 2026). Twice a push broke main for a few minutes: the commit lacked a change that
// was still uncommitted, so the checks passed here and failed on GitHub.
// Reads what git gives the hook on stdin, one line per ref:
//   <local ref> <local sha> <remote ref> <remote sha>
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = resolve(import.meta.dirname, '..');
const ZERO = /^0+$/;

function git(args) {
  const result = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  return { ok: result.status === 0, out: result.stdout.trimEnd() };
}

/**
 * Why the checks wouldn't test what is pushed, in words for the author, or null when they
 * would. Every commit pushed is the one checked out (HEAD), or already on GitHub, as a tag on
 * a commit pushed before is; and when HEAD is pushed, nothing differs from it: no changed,
 * staged or new file that git doesn't ignore.
 */
export function treeProblem(stdin, run = git) {
  const head = run(['rev-parse', 'HEAD']).out;
  const pushed = stdin
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .filter(([ref, sha]) => ref && sha && !ZERO.test(sha)) // A deleted ref sends nothing.
    .map(([ref, sha]) => ({ ref, sha }));
  const elsewhere = pushed.filter(
    ({ sha }) => sha !== head && !run(['branch', '-r', '--contains', sha]).out,
  );
  if (elsewhere.length) {
    const [first] = elsewhere;
    return [
      `pre-push: ${first.ref} is ${first.sha.slice(0, 7)}, not the commit checked out, so the checks can't test it.`,
      'Check it out (git switch, or git checkout), then push it from there.',
    ].join('\n');
  }
  if (!pushed.some(({ sha }) => sha === head)) return null;
  const status = run(['status', '--porcelain', '--untracked-files=normal']);
  if (!status.ok) return 'pre-push: git status failed, so the working tree could not be checked.';
  if (!status.out) return null;
  const files = status.out.split('\n');
  return [
    'pre-push: these files differ from the commit being pushed, so the checks would test them, not what you push:',
    ...files.slice(0, 20).map((line) => `  ${line}`),
    ...(files.length > 20 ? [`  … and ${files.length - 20} more`] : []),
    'Commit them, or put them aside with "git stash push --include-untracked", push, then "git stash pop".',
  ].join('\n');
}

function main() {
  const problem = treeProblem(readFileSync(0, 'utf8'));
  if (!problem) return 0;
  console.error(problem);
  return 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exit(main());
