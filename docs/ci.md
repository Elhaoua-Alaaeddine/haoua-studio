# Continuous integration

## CI is paused (since 23 Nov 2026)

GitHub stopped starting this repository's jobs on 21 Nov: "recent account payments have failed or your spending limit needs to be increased". Both workflows (CI and FFmpeg build) are disabled with `gh workflow disable`, so pushes don't queue runs that can't start. Pushing carries on as usual.

Until GitHub Actions is available again, checks are local only:
- **Every push:** the pre-push hook (`.githooks/pre-push`) runs lint, typecheck, unit tests, and Rust formatting, clippy and tests.
- **A push that changes player or app code:** the hook also runs the Playwright suite in Chromium (`scripts/pre-push-e2e.mjs`, about 4 minutes). App code is `packages/`, `apps/`, `crates/`, `e2e/`, Playwright's set-up and the dependency files; a push of documentation or scripts alone skips it. The hook reads what is being pushed from git, and runs the suite when that can't be worked out.
- **The end of each stage, and before any release:** `pnpm verify --fresh` (below).

**When GitHub is back** (the user says so):
1. `gh workflow enable CI` and `gh workflow enable "FFmpeg build"`.
2. `gh workflow run CI` to start the whole set (all browsers and Moodle) by hand, and check it is green.
3. Fix the three Playwright failures of the last run that did start (21 Nov), so they don't depend on timing or machine speed:
   - `e2e/editor/overflow.spec.ts`, "what doesn't fit moves to a copy of the slide right after it" (a click timed out);
   - `e2e/player/chrome.spec.ts` in Firefox, "Arabic: everything mirrors…" (the progress fill's end, off by a pixel or more);
   - `e2e/player/panel-scrollbar.spec.ts` in Firefox (the page didn't load within 30 s).
4. Confirm the run is green, then remove this section.

## `pnpm verify`

One command runs everything CI runs that can run on this PC, and the checks CI can't run:

| Step | What runs |
| --- | --- |
| Lint | `pnpm lint` |
| Typecheck | `pnpm typecheck` |
| Unit tests | `pnpm test` |
| Rust | `cargo fmt --check`, clippy with warnings as errors, Haoua's FFmpeg fetched and checked, `cargo test --workspace` with the FFmpeg tests required, crate licences |
| Playwright, all browsers | Chromium, Firefox, WebKit, Chrome and Edge, then the player bundle's boundary check |
| Real app | `pnpm test:app` (not in CI) |
| cmi5 conformance | ADL's cmi5 Content Test Suite against our package in Docker (`node scripts/cmi5/cmi5.mjs test`, `docs/verification/cmi5.md`) |
| Moodle 4.5 and 5.3 | `pnpm test:moodle all`: SCORM, and cmi5 with ADL's plugin, player and an LRS (in CI only for version tags, weekly and on demand) |

- `pnpm verify` runs it in this checkout, as it is.
- `pnpm verify --fresh` clones this repository's HEAD into `%TEMP%\haoua-verify\repo` and runs it there, so a file missing from git fails. Uncommitted changes aren't in the clone. The Rust build folder (`%TEMP%\haoua-verify\target`) is kept between runs, so later runs don't build every dependency again.
- Before it starts, it checks that Docker Desktop is running, that the test ports are free, that cargo is on the PATH and that the GitHub CLI is signed in (it fetches Haoua's FFmpeg build).
- Every step runs even when an earlier one fails. It ends with each step's result and time, and fails if any step failed.
- It sets `CI=true`, as on GitHub: Playwright starts its own servers rather than reusing one from another checkout, refuses `test.only`, and keeps traces of failures.

On this laptop, a fresh run took about 30 minutes (23 Nov): Playwright 14, Moodle 10, Rust 2, the rest 4. The first run in a new build folder takes about 10 minutes more, while Rust builds every dependency.

## The workflows

`.github/workflows/ci.yml`:
- **Every push:**
  - Linux runs lint, typecheck, unit tests, Rust formatting and crate licences.
  - Windows runs only what needs Windows: clippy and the Rust tests (the Tauri app, the named pipe, Haoua's FFmpeg), and Playwright in Chromium. The player's screenshot baselines and the editor's layouts were made on Windows. Both run in one Windows job, so the Rust setup is paid once.
  - A push that changes only documentation (files under `docs/` and Markdown files, except the AI authoring guide, which is built into the app) skips Windows.
- **Version tags, every Monday at 04:00 UTC, and on demand** (`gh workflow run CI`): also Firefox, WebKit, Chrome and Edge on Windows, and the Moodle 4.5 and 5.3 harness on Linux, where Docker runs Moodle's containers.
- **Cancelling:** a newer push cancels the run of the push before it. Tags, the weekly run and runs started by hand are never cancelled by pushes.
- **Time limits:** each job has one (15 to 60 minutes), so a hung job can't use hours.
- **No pull_request trigger.** The branch's push already ran the same commit.

`.github/workflows/ffmpeg.yml` only runs when started by hand.

### Minutes per push, before and after

GitHub rounds each job up to whole minutes, and a Windows minute counts as two Linux minutes against the included minutes (at the time of writing; check Billing & plans). Job times are from the last successful runs (20 Nov). The "after" times are estimates until the new workflow has run: Chromium was 59% of the Playwright test time in the last local run.

| | Before | After |
| --- | --- | --- |
| A push that changes code | Linux 1 to 2, Windows Rust 3 to 4 (×2 = 6 to 8), Windows Playwright in all browsers 16 (×2 = 32): **about 40** | Linux 3 (what changed, lint to licences), Windows Rust and Chromium about 14 (×2 = 28): **about 31** |
| A push that changes only documentation | The same as code: **about 40** | Linux only: **about 3** |
| A version tag, the weekly run or one started by hand | (the same as any push) | Linux 3, Windows Rust and all browsers about 20 (×2 = 40), Moodle on Linux about 25 with cmi5, cmi5 conformance on Linux about 10: **about 78** |
| Pushes that a newer push overtakes | Cancelled already | Cancelled |

For a month of 60 pushes, a third of them documentation only, plus four weekly runs and one tag: about 2,400 minutes before, and about 1,700 after.
