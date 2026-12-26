# Continuous integration

## Back since 1 Dec 2026

GitHub stopped starting this repository's jobs on 21 Nov over billing; the workflows were disabled until it reset on 1 Dec (ADR 0038). They were turned back on after the change below (pushes run only Linux), and the whole set ran green by hand. The three Playwright failures of 21 Nov, and one more found on 1 Dec, now wait for what they test instead of a fixed time.

Checks on this PC:
- **Every push:** the pre-push hook (`.githooks/pre-push`) runs everything CI's push job runs, so a push can't turn main red: the install from the lockfile, lint, typecheck, unit tests, Rust formatting and the crates' licences. It also runs clippy and the Rust tests, and a push that changes player or app code also runs Playwright in Chromium (`scripts/pre-push-e2e.mjs`, about 4 minutes). App code is `packages/`, `apps/`, `crates/`, `e2e/`, Playwright's set-up and the dependency files.
  - **It checks exactly what is pushed** (user, 12 Dec 2026). The checks run on the working tree, so first `scripts/pre-push-tree.mjs` stops the push if the commit pushed isn't the one checked out, or if any file is changed, staged or new beside it. Twice a push broke main for a few minutes because a change it needed was still uncommitted: the checks passed here, on the working tree, and failed on GitHub, on the commit. To push while other work is under way: `git stash push --include-untracked`, push, `git stash pop`. A tag on a commit GitHub already has is let through.
- **The end of each stage, and before any release:** `pnpm verify --fresh` (below).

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
- Every failed Playwright test, in any run here or in verify, keeps its trace, screenshot, error context and a log in `e2e/.output/failures/<day>/` for 14 days (`scripts/keep-failures.mjs`; not committed). Verify's clone keeps them in this checkout. Open a trace with `pnpm exec playwright show-trace <folder>/trace.zip`.
- The real-app tests can run while your own Haoua is open: each copy they start has its own profile folder, and the one-copy lock belongs to it (ADR 0064). `pnpm test:older` and `measure-startup.mjs --against` start an earlier release: close Haoua first if that release is 0.8.12 or earlier.
- Not in it: `pnpm test:older`, a course made by this version opened and saved in the last release's kept exe (`out/builds/<version>`), run by hand before a release that changes the course file.
- Not in it either: `pnpm test:older-code` (stage AP, user 23 Dec 2026), the last release's own course code, from its tag and without its exe, opening and saving a course this version made. It clones the tag into `%TEMP%\haoua-older-code`, builds the release's store with `e2e/older/code/older_store.rs` standing in for its Tauri commands, and runs `e2e/older/code/older-code.test.ts` with the release's own Vitest, as the app opens a project (`openProjectFile`: read, migrate, compact after 200 updates), then renames a slide, saves and closes. This version then checks that everything but the rename came back, and that the font file and recordings are unchanged. Use it where the release's exe can't run.
- `pnpm verify --fresh` clones this repository's HEAD into `%TEMP%\haoua-verify\repo` and runs it there, so a file missing from git fails. Uncommitted changes aren't in the clone. The Rust build folder (`%TEMP%\haoua-verify\target`) is kept between runs, so later runs don't build every dependency again.
- Before it starts, it checks that the test ports are free, that cargo is on the PATH and that the GitHub CLI is signed in (it fetches Haoua's FFmpeg build).
- **Without Docker** (user, 23 Dec 2026: this PC has none for now), the cmi5 conformance and Moodle steps don't run. They show as `skipped, needs Docker`, never as passed, and the summary names them (`scripts/verify-summary.mjs`). Before tagging a release, run CI's on-demand jobs on the same commit: `gh workflow run ci.yml --ref main`, which runs both on Linux.
- Every step runs even when an earlier one fails. It ends with each step's result and time, and fails if any step that ran failed. It says every step passed only when every step ran.
- **Ports.** All through the run, and through the hook's Playwright run, `scripts/port-watch.mjs` samples every 3 seconds which processes hold the most TCP and UDP ports (`netstat -anoq`, `tasklist`; read only, no admin rights). This PC has run out of ephemeral ports at times (System log, Tcpip events 4231 for TCP and 4266 for UDP), and a test then fails with `ERR_NO_BUFFER_SPACE`. Our tests hold under a thousand sockets, so something else takes them in bursts. When a step's output shows that error, or Windows logs running out while it runs, the step says ports ran out and names the top holders at that moment. The summary ends with the fullest moment of the run. Windows' reserved port ranges (`netsh int ipv4 show excludedportrange`) were checked on 12 Dec, with Docker Desktop stopped and running: 661 TCP ports and 560 UDP ports, the same both ways, too few to be the cause. They move with restarts, though: on 13 Dec a new one, 63373 to 63472, covered the cmi5 harness's ports, so the harness's fixed ports are now all below 49152, outside the dynamic range Windows reserves from (43380, 43390, 43398 and 43399 for cmi5).
- **Ports in CI, and what the tests leave behind** (14 Dec 2026). GitHub's clean Windows runner also ran out of ports once (the v0.8.6 tag's run), so CI's Windows job runs Playwright through `scripts/e2e-watched.mjs`: the same watcher, ending every run with its fullest moment on the run's summary page. The watcher also counts TCP sockets by state and by the port they serve: a socket in TIME_WAIT belongs to no process, so its port is what says whose connection it was. A whole `pnpm e2e` here (613 tests, 9.7 minutes) never had more than 54 connections open at once, and one waiting to be closed (CLOSE_WAIT): the tests don't leave connections open. They do leave closed ones, each holding a port for Windows' 120 seconds (TcpTimedWaitDelay isn't set): at most 682 in TIME_WAIT, almost all with our test servers (5176 the editor page, 5174 the player, 5175 the test LMS). That is about 4% of the 16,384 dynamic ports, so the tests alone can't run a machine out; when it happens, the report names what else held them.
- It sets `CI=true`, as on GitHub: Playwright starts its own servers rather than reusing one from another checkout, refuses `test.only`, and keeps traces of failures.
- **Every test file runs** (user, 23 Dec 2026). A test runner that can't find a file doesn't fail on it, it just runs the others: in the first `verify --fresh` of stage AP, a short temp path (`ADMINI~1`) kept 42 of Vitest's files from loading. So `pnpm verify`, CI (`env` in `ci.yml`) and the pre-push hook set `HAOUA_ALL_TEST_FILES=1`. Then Vitest (`scripts/test-files-vitest.mjs`) and each Playwright config (`scripts/test-files-playwright.mjs`) compare the files they ran with the repository's test files, committed or new, and fail the run naming each one they didn't find. `scripts/test-files.mjs` says which runner runs which folder, and its test fails if a test file has none. A run with a filter (`pnpm test player`, `pnpm e2e --grep …`) doesn't set the flag, so it isn't affected.

On this laptop, a fresh run took about 30 minutes (23 Nov): Playwright 14, Moodle 10, Rust 2, the rest 4. The first run in a new build folder takes about 10 minutes more, while Rust builds every dependency.

## The workflows

`.github/workflows/ci.yml`:
- **Every push:** only Linux: lint, typecheck, unit tests, Rust formatting and crate licences (user, 1 Dec 2026).
- **Version tags, every Monday at 04:00 UTC, and on demand** (`gh workflow run CI`): the whole set.
  - Windows runs what needs Windows: clippy and the Rust tests (the Tauri app, the named pipe, Haoua's FFmpeg), and Playwright in Chromium, Firefox, WebKit, Chrome and Edge. The player's screenshot baselines and the editor's layouts were made on Windows. Both run in one Windows job, so the Rust setup is paid once.
  - Linux runs the Moodle 4.5 and 5.3 harness and ADL's cmi5 suite, where Docker runs their containers.
- **Locally:** `pnpm verify --fresh` runs everything the Windows job does, and more, at the end of each stage and before each release, and the pre-push hook runs everything the push job runs, and more, on exactly what is pushed.
- **Cancelling:** a newer push cancels the run of the push before it. Tags, the weekly run and runs started by hand are never cancelled by pushes.
- **Time limits:** each job has one (15 to 60 minutes), so a hung job can't use hours.
- **No pull_request trigger.** The branch's push already ran the same commit.

`.github/workflows/ffmpeg.yml` only runs when started by hand.

### What a month costs

GitHub Free includes $12 of Actions use a month for private repositories. Each minute takes its runner's rate from it: $0.006 for Linux (2 cores) and $0.010 for Windows (2 cores), so a Windows minute uses the allowance 1.67 times as fast as a Linux one. Each job is rounded up to whole minutes. Below, Windows minutes are counted at that rate, as Linux minutes: $12 is 2,000 of them. (GitHub's billing pages, read 1 Dec 2026; check Billing & plans for the current rates.)

This repository is public, and GitHub doesn't count standard runners in public repositories against the allowance. The estimate assumes it does, in case the repository goes private or a billing hold like 21 Nov's applies anyway.

"Now" is measured from the first runs of this workflow (1 Dec: three whole sets and two pushes), taking the longer time of each job. "Before" is the 23 Nov workflow, estimated from the runs of 20 Nov.

| | Before (23 Nov workflow, estimated) | Now (measured 1 Dec) |
| --- | --- | --- |
| A push that changes code | Linux 3, Windows Rust and Chromium 14 (×1.67 = 23): **26** | Linux 1 to 2: **2** |
| A push that changes only documentation | Linux 3: **3** | Linux 1 to 2: **2** |
| A version tag, the weekly run or one started by hand | Linux 3, Windows Rust and all browsers 22 (×1.67 = 37), Moodle with cmi5 on Linux 25, cmi5 conformance on Linux 10: **75** | Linux 2, Windows Rust and all browsers 10 to 16 (×1.67 = 27), Moodle with cmi5 on Linux 15 to 16, cmi5 conformance on Linux 3: **48** |
| Pushes that a newer push overtakes | Cancelled | Cancelled |

A month of 60 pushes, 40 of them code; four weekly runs, two tags and two runs started by hand; and one FFmpeg build (Windows, about 8 minutes on 15 Nov, ×1.67 = 14):

| | Before | Now |
| --- | --- | --- |
| Pushes | 40 × 26 + 20 × 3 = 1,100 | 60 × 2 = 120 |
| Whole sets | 8 × 75 = 600 | 8 × 48 = 384 |
| FFmpeg build | 14 | 14 |
| **The month** | **1,714 of 2,000 ($10.28 of $12)** | **518 of 2,000 ($3.11 of $12)** |

Each extra whole set is 48 (29 cents); the allowance has room for 30 more a month.
