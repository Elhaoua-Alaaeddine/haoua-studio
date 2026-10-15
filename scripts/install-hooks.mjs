// Points git at .githooks so the pre-push checks run. Called by `pnpm install` (prepare).
// Outside a git checkout (a tarball, a CI cache) it does nothing.
import { execFileSync } from 'node:child_process';

try {
  execFileSync('git', ['rev-parse', '--git-dir'], { stdio: 'ignore' });
  execFileSync('git', ['config', 'core.hooksPath', '.githooks']);
} catch {
  // Not a git checkout, or git is missing: nothing to install.
}
