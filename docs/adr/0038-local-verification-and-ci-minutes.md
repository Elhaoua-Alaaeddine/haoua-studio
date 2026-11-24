# 0038. Local verification while CI is paused, and fewer CI minutes

Date: 2026-11-23
Status: Decided (user, 23 Nov 2026)

## Context

On 21 Nov GitHub stopped starting this repository's jobs over billing. The pre-push hook kept every push to lint, typecheck, unit and Rust tests, but nothing ran Playwright in all browsers, the real app or Moodle unless someone remembered each command. CI had been spending about 40 minutes per push, documentation pushes included, most of it Playwright in three browsers on Windows, whose minutes count double.

## Decision

**While CI is paused:**
- Both workflows are disabled (`gh workflow disable`) so pushes don't queue runs that can't start.
- `pnpm verify` runs everything CI runs that can run on this PC, plus the real-app tests and both Moodle harnesses. `pnpm verify --fresh` runs it in a fresh clone in a temp folder, so anything missing from git fails there.
- It runs at the end of each stage and before any release. The pre-push hook keeps running the quick checks.
- While CI is paused, the hook also runs Playwright in Chromium when a push changes player or app code (user, 24 Nov 2026). Firefox and WebKit, the real app and Moodle stay with `pnpm verify --fresh`.

**For when CI returns** (workflow edits only):
- Windows runs only what needs Windows.
- A newer push cancels the run before it.
- Documentation-only pushes skip the Windows job.
- The Moodle harness and the full browser set run on version tags, weekly and on demand.

The numbers and the steps for turning CI back on are in `docs/ci.md`.

## Consequences

- A stage isn't finished until `pnpm verify --fresh` passes, which takes about 40 minutes and needs Docker Desktop.
- Between tags, Firefox, WebKit, Chrome and Edge run weekly in CI, not on every push. `pnpm verify` still runs them at the end of each stage.
- Moodle moves to Linux in CI, since Windows runners can't run its Linux containers. Until GitHub is back, that job is untested.
