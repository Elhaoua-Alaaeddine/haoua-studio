# Haoua Studio: working rules

A bilingual (Arabic/English) e-learning authoring tool: a Tauri 2 editor and a DOM player that ships inside SCORM packages.

## At the start of every session, and after any context compaction

Read these before doing anything else. They are the source of truth and override anything vague elsewhere:

- `docs/DECISIONS.md`: design decisions. **Decided** rows are final.
- `docs/CHECKLIST.md`: what is done and what is next.
- `docs/INVENTORY.md`: what the current Storyline courses use. It sets priorities within a phase.
- `docs/PLAN.md`: the approved plan, the stage order (A, B, C, …) and the approved dependency table.

## Hard stops

Stop and wait for the user's answer. Don't work around these:

- D5: player chrome layout. (Answered 15 Oct: option B, decision 27.)
- F9: language-switch and side-by-side EN/AR layout. (Answered 16 Oct: option A with a Compare preview, F8 and an EN | ع toggle.)
- Any dependency not in the approved table in `docs/PLAN.md`. That includes dev-only and type packages (`@types/*`).
- Any change to a **Decided** row in `docs/DECISIONS.md`.
- Any manual verification step (SCORM Cloud, the real LMS, a second machine, a teammate's test).

## Rules

- Work one lettered section of `docs/PLAN.md` per run. At the end of each section, stop and summarize what changed, what's next and anything you need from the user.
- Small, reviewable commits: one checklist item, or a few tiny ones, per commit. Push after each commit.
- Tick a checklist item in the same commit that completes it. Never tick it while tests fail, and never tick an item you haven't verified.
- Write tests alongside the code.
- When a test fails, fix the app or how the test waits, never what the test checks, unless you report why.
- A new design decision not covered by `docs/DECISIONS.md` gets a short ADR in `docs/adr/NNNN-title.md` (context, decision, consequences) and a one-line row in DECISIONS.md. Tell the user about it.
- Text in the editor follows `docs/guides/ui-writing.md`: labels of 1 to 3 words, short messages, the rest behind an ⓘ. `ui-writing.test.ts` checks it.
- When a UX choice is unclear, describe two options and ask. Don't guess.
- Dependency licences:
  - Player runtime (anything that ships inside a course): only MIT, Apache, BSD, ISC or OFL. `pnpm lint` checks it (`scripts/check-player-boundary.mjs`).
  - Editor and Rust dependencies: those, plus Zlib and Unicode-3.0 (approved 20 Oct).
  - Named exceptions for the editor app and build tools only, never the player runtime (approved 21 Oct): MPL-2.0 for cssparser, cssparser-macros, selectors, dtoa-short, option-ext and lightningcss; 0BSD for tslib. Never modify MPL-licensed files.
  - `pnpm lint` checks every JavaScript package and CI checks every crate (`scripts/check-licences.mjs`, lists in `scripts/licences.mjs`).
  - Never GPL or AGPL code in the player runtime.
- Never commit anything under `private/` or any real course content. Sample content in `samples/` is synthetic.
- Never force push or rewrite pushed history.
- The pre-push hook (`.githooks/pre-push`, enabled by `pnpm install`) runs everything CI's push job runs, on exactly what is pushed: it stops a push while files are changed or new beside the commit. Stash other work first (`git stash push --include-untracked`), push, then `git stash pop`. Never bypass it with `--no-verify`.
- The hook also runs Playwright in Chromium when a push changes player or app code (`scripts/pre-push-e2e.mjs`). Before pushing a change to the player, the LMS layer or `e2e/`, still run the whole `pnpm e2e` suite, all three browsers, not just the spec you touched.
- Run `pnpm test:app` before pushing a change to the preview, its protocol, the CSP or the Tauri setup.
- Run `pnpm verify --fresh` at the end of each stage and before any release (`docs/ci.md`, ADR 0038). It needs Docker Desktop running.
- Close or kill only processes you started yourself, by PID. Never match processes or windows by title.
- Never start Haoua Studio (`haoua-editor.exe`, any build) outside the test harness, not even to read its version: `--version` opens the real app. Every launch uses a throwaway WebView2 profile and projects folder in temp (`WEBVIEW2_USER_DATA_FOLDER`, `HAOUA_PROJECTS_DIR`), as `pnpm test:app`, `pnpm verify` and `scripts/measure-startup.mjs` do, never the user's settings or Documents. Read a version from the build files or the exe's file details, never by running it.
- Real-app checks use a throwaway project in a temp folder. Never modify projects in Documents, or anywhere outside the repo and temp folders.
- At the end of each phase, give the user a usability test script with 5 real tasks.
- Keep `docs/PLAN.md` current: when the plan changes, update it and note the change in its change log.

## Commitments for later stages

- ADR 0005 (storage, stage E) must cover:
  - Compaction keeps a device's old log files for 14 days after the snapshot that replaces them is written, then deletes them.
  - One append-only log file per device per session (length-prefixed, checksummed records; a torn tail is skipped on read; rotated by size) instead of one file per flush, to keep OneDrive file counts low. If you disagree, explain why in the ADR.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm lint` | Biome, plus checks for hard-coded editor strings, sample asset hashes and invisible or bidi control characters in source files |
| `pnpm typecheck` | `tsc -b` across all packages |
| `pnpm test` | Vitest for all packages and the editor |
| `pnpm test:rust` | `cargo test --workspace` |
| `pnpm e2e` | Playwright |
| `pnpm test:app` | Playwright against the real desktop app on a throwaway folder (not in CI or the hook) |
| `pnpm test:older` | A course made by this version, opened and saved in the last release's kept exe (`out/builds/<version>`, `HAOUA_OLDER_VERSION`), on a throwaway folder (not in CI, the hook or `pnpm verify`) |
| `pnpm test:older-code` | The last release's own course code, from its tag and without its exe, opens and saves a course made by this version, in a temp folder (`docs/ci.md`; not in CI, the hook or `pnpm verify`) |
| `pnpm verify` | Everything CI runs that can run here, plus the real app and both Moodle harnesses; `--fresh` runs it in a fresh clone in a temp folder (`docs/ci.md`) |
| `pnpm build:app` | Release build with the player and fonts bundled for the preview |
| `pnpm editor` | Runs the editor (`tauri dev`) |
| `pnpm install` | Also points git at `.githooks`, enabling the pre-push checks |
