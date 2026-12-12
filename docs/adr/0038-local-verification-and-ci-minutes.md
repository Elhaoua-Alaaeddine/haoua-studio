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

## Amended 1 Dec 2026 (user)

GitHub has reset. Before the workflows were turned back on, the user moved the Windows job off pushes: pushes run only the Linux jobs (lint, typecheck, unit tests, Rust formatting and crate licences), and the Windows job (clippy, the Rust tests and Playwright in every browser) joins the tag, weekly and on-demand runs with Moodle and cmi5. `pnpm verify --fresh` already runs everything the Windows job does at the end of each stage and before each release.

- With every push on Linux, a documentation-only push no longer needs to be told apart, so the "What changed" job is gone.
- GitHub now gives the free allowance as $12 a month, a Windows minute taking $0.010 and a Linux one $0.006: Windows counts 1.67 times, not double. `docs/ci.md` counts the month that way, from the first runs' measured times: about 500 of 2,000 Linux minutes, down from about 1,700 with the 23 Nov workflow.
- Between tags and the weekly run, clippy and the Rust tests on Windows run only in the pre-push hook and `pnpm verify`, and Playwright only in the hook (Chromium, for player or app code) and `pnpm verify`.
- Turned back on the same day. The three Playwright failures of 21 Nov, and a fourth that the second whole run found (a slide's fade in Firefox), now wait for what they test, not a fixed time; the whole set then ran green.
- Both local rules stay for good (user, 1 Dec): the pre-push hook's Playwright run in Chromium for a push that changes player or app code, and `pnpm verify --fresh` at the end of each stage and before any release. They are no longer "while CI is paused"; CLAUDE.md, the hook and its script say so.

## Amended 12 Dec 2026 (user)

Twice a push broke main for a few minutes: the commit lacked a change still uncommitted beside it, so the hook's checks passed on the working tree and CI's failed on the commit. The pre-push hook now runs everything CI's push job runs, the install from the lockfile and the crates' licences included, and first makes sure the working tree is exactly what is pushed (`scripts/pre-push-tree.mjs`): the commit checked out, with no changed, staged or new file beside it. A tag on a commit GitHub already has is let through. Other work is stashed for the push.
