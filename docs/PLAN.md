# Haoua Studio: Phase 0 + Phase 1 plan

## Context

The repo is empty apart from `docs/DECISIONS.md`, `docs/CHECKLIST.md` and `docs/INVENTORY.md`, and `main` has no commits. The goal is the first milestone: a synthetic bilingual course authored in the app, exported as SCORM, and verified in SCORM Cloud and your LMS in both languages. This plan covers the repo layout, package boundaries, key design choices, the dependencies to approve, and the commit-by-commit order.

**Already settled with you:**
- I install the toolchain via winget.
- I push after each commit.
- Quiz choices are one choice-list box.
- The app ID `com.elhaoua.studio` is confirmed.

**Environment:**
- Present: Node 22.23, pnpm 11.17, git, WebView2 155, Rust stable (MSVC), VS 2022 Build Tools, gh (authenticated).
- Remote: `github.com/Elhaoua-Alaaeddine/haoua-studio` (private).

## Repo layout

```
haoua-studio/
├─ apps/editor/              Tauri app
│  ├─ src/                   React UI: app/, doc/, stage/, panels/, text/, preview/, publish/, i18n/, components/ui/
│  └─ src-tauri/             thin Rust layer: commands, capabilities, CSP, file associations
├─ packages/
│  ├─ course-format/         @haoua/course-format: plain course.json types, formatVersion, default player labels. Zero deps
│  ├─ schema/                @haoua/schema: Yjs model, IDs, migrations, undo scope, toCourseJson(), pre-publish checks,
│  │                         sample and template builders
│  ├─ player/                @haoua/player: runtime, DOM renderers, trigger interpreter, chrome, logical CSS, fonts
│  └─ lms/                   @haoua/lms: LmsAdapter, plus mock, scorm2004 and scorm12 adapters
├─ crates/
│  ├─ store/                 project folder IO: manifest, update logs, snapshots, sha256 assets, .haouapkg
│  └─ packager/              SCORM zip: manifests, index.html, player bundle, course.json, assets, fonts, JPEG q80;
│                            a library plus a small CLI used by tests and CI
├─ e2e/                      Playwright: player (en/ar, RTL screenshots), LMS harness (scorm-again), editor UI
├─ samples/                  synthetic sample course script and fixtures
├─ docs/ + docs/adr/ + docs/verification/
├─ private/                  gitignored
└─ Cargo.toml · pnpm-workspace.yaml · package.json · tsconfig.base.json · biome.json · .github/workflows/ci.yml
```

**Two additions to your proposed packages:**
- **`packages/course-format`.** The player must never touch Yjs. If the player imported types from `@haoua/schema`, Yjs would be resolvable and one stray import would pull it in. A zero-dependency package makes that boundary structural. It is also the stable contract for course.json.
- **`crates/store`.** All project-folder logic lives in a plain Rust crate, so `cargo test` covers it without Tauri, and `src-tauri` stays thin.

**Boundary rules (enforced in CI):**
- **player** depends only on course-format, lms and lz-string. CI fails if the player bundle contains Yjs. A license check allows only MIT/Apache/BSD/ISC/OFL in the player's production dependencies, and the bundle size is tracked.
- **schema** depends on course-format and yjs. No DOM, no React.
- **lms** depends on course-format types only.
- **editor** depends on everything. The stage draws objects with the player's own renderers (`@haoua/player/render`), so the stage looks exactly like the published course.
- **src-tauri** depends on store and packager. All file IO goes through our own commands; there is no generic fs plugin.
- **Build:** internal TS packages are consumed as source with no build step. Only the player is bundled: Vite library mode, one IIFE JS file plus one CSS file.

## Key design (each area gets an ADR when it is built)

### Yjs doc model (ADR 0003)
- **Structure.** Root has `meta` (schemaVersion, courseId), `settings`, `variables` and `slides`.
  - A slide has layers; a layer has objects and triggers.
  - Every collection is a Y.Map by ID plus a Y.Array for order. For objects, that order is the z-order.
- **IDs** are 12 random `[0-9A-Za-z]` characters from `crypto.getRandomValues`. This needs no dependency.
- **Day-one object fields:**
  - geometry `{base, en?, ar?}`: per-language overrides fall back to `base`
  - altText `{en, ar}`
  - decorative, tabOrder
  - timeline `{startMs, endMs}`
  - an empty `animations` list
  - hiddenAtStart, style
  - `dir` override per language
- **Text.** Rich text is one Y.XmlFragment per language: `content.en` and `content.ar`. Short localized strings (titles, alt text, choice text, labels) are one Y.Map per field, keyed by language, so a translator and an author editing the same field in different languages both keep their edits.
- **Media references** (image now; audio, video and captions in Phase 3, which must reuse this) are `{base?, en?, ar?}` asset references, like geometry: a language variant falls back to the shared one. The pre-publish check lists objects that have an English variant but no Arabic one.
- **Triggers** have the shape `{id, enabled, event, conditions[], actions[]}`.
  - Events can target objects or player buttons (Next/Previous/Submit). That makes "When the user clicks Next, show layer Feedback" expressible.
  - New slides get Storyline's default trigger, "When the user clicks Next, jump to next slide".
- **Actions** are your Phase 1 list plus four small additions the milestone needs:
  - change language, for the language-choice slide in the starter template
  - submit answer and submit results, kept separate as in Storyline
  - retry quiz
- **Quiz (ADR 0007).** The question's data lives on the slide.
  - Reporting IDs are ASCII and generated automatically (`Q01`, `Q01_A`). They can only be edited under Advanced.
  - Choices appear as one choice-list object on the stage, with native radio buttons.
  - Correct/incorrect feedback uses layers. The result slide shows its passed or failed layer automatically.
- **Undo.** One Y.UndoManager per session, tracking only the local origin.

### course.json (ADR 0004)
- A plain file with its own `formatVersion`, independent of schemaVersion.
- Rich text is a small AST: paragraphs with dir and alignment, marks, lists and variable references. The player renders it without TipTap.
- Assets are referenced by hash.

### Storage (ADR 0005, which also settles decision 13)
- **Files.**
  - `<Name>.haoua` is written only at creation and on migration.
  - Autosave flushes local updates about 1 s after the last edit and on blur or close. Preferred layout (from the user): one append-only log file per device per session under `updates/<deviceId>/`, made of length-prefixed, checksummed records; a torn tail is skipped on read; the file rotates by size. This keeps OneDrive file counts low compared with one file per flush. If I disagree, the ADR explains why.
  - Snapshots go in `snapshots/<deviceId>/<hash>.ysnap`. A device compacts and deletes only its own files.
  - Compaction keeps the old log files for 14 days after the snapshot that replaces them is written, then deletes them.
- **Loading** merges all snapshots and all logs. Partial files (OneDrive mid-sync) and unknown names (OneDrive conflict copies) are skipped and never deleted.
- **Device ID** is created once and stored under `%APPDATA%\com.elhaoua.studio`. One copy of the app per profile folder guarantees no device ever has two writers (ADR 0064).
- **Crash recovery** is just reloading the logs, so at most about 1 s of work is lost. Ctrl+S forces a flush and shows "Saved".

### Player
- DOM only. The fixed stage is scaled with a CSS transform and letterboxed.
- **Bidi and numerals.** Switching language sets `dir` and `lang` on the root. Variables in text render inside `<bdi>`. Numbers use `Intl.NumberFormat` with an explicit `-u-nu-latn` or `-u-nu-arab`.
- **Chrome CSS** uses logical properties only. A test scans the CSS and fails on physical properties such as `margin-left`.
- **Triggers.** The interpreter is pure: `(state, event) → {state, effects}`.
- **SVG** renders as `<img>`, so scripts inside SVG can't run.
- **Fonts** are vendored woff2 files, each family with its OFL.txt.
- **Chrome layout (ADR 0008).** Decided 15 Oct (option B): one bar under the slide with menu, language switch, progress and Previous/Next, leaving room for the later seekbar, captions, volume and music-mute controls. The course title and logo sit at the top of the menu panel, which slides in from the inline-start side. Everything mirrors in Arabic.
- **Variables in text** carry a display format (`number` or `percent`), formatted with `Intl.NumberFormat` inside the `<bdi>`, so a percent sign stays with its number in Arabic and becomes ٪ with Arabic-Indic numerals. The numeral setting applies to variables only, not to digits typed in text.

### LMS and suspend data (ADR 0006)
- The LmsAdapter interface is as you specified. `initialize` also returns the learner's language preference and the entry mode.
- One player bundle holds all adapters, and `index.html` tells it which one to use.
- **suspend_data** is versioned compact JSON, compressed with lz-string to ASCII. It uses short stable keys and stores visited slides as a bitset.
- **Budget test.** It enforces the 4096-character SCORM 1.2 limit against a synthetic course larger than any you have: 60 slides, 40 variables, 15 questions.
- **Exit.** The player commits on pagehide and when the page is hidden, and terminates exactly once. `cmi.exit` is always `suspend`, even after a pass (ADR 0006, changed 20 Oct).
- **Interactions.**
  - SCORM 2004: id is the question's reporting ID, learner_response is the choice's reporting ID, and the description carries `{lang=ar}` or `{lang=en}`.
  - SCORM 1.2: choices report as letters.

### Packaging
- The editor runs `toCourseJson` and calls the Tauri `publish` command, which uses `crates/packager` to write the zip.
- The packager CLI lets Playwright and CI build packages without the app.
- The standard ADL schema files go at the package root. I'll check their redistribution terms before committing them.

### Tauri security (ADR 0002)
- **CSP:** `default-src 'self'`. Scripts come only from `'self'`. Images and media come through the asset protocol, scoped at runtime to the open project folder.
- **Capabilities:** only our own commands plus dialog open/save.
- **Path checks:** every command canonicalizes paths and rejects anything outside the project root. Path-traversal tests cover this.
- **Preview** runs in a sandboxed iframe on the editor's own origin (ADR 0010).

### Editor
- **Layout** follows Storyline/PowerPoint: slide list on the left, stage in the center, Properties and Triggers on the right, layers at the bottom.
- **Backend interface.** A `ProjectBackend` interface has a Tauri implementation and an in-memory one. The in-memory one lets the UI run in a plain browser for Playwright tests.
- **Strings** live in `src/i18n/en.json` behind a tiny `t()`. A test fails on hard-coded JSX text.

### Testing and CI
- **Unit tests:** Vitest per package, and `cargo test`.
- **Playwright:**
  - player e2e in en and ar on Chromium, Firefox and WebKit, with RTL screenshots
  - the SCORM harness
  - editor UI tests
- **ubuntu job:** lint, typecheck, Vitest, plus the license, bundle-size and no-Yjs checks.
- **windows job:** cargo fmt, clippy and test; a Tauri build check; Playwright. Screenshot baselines come from Windows CI to match the team's platform.

## Dependencies to approve

Approving this plan approves this list. I'll ask before adding anything else, including dev-only and type packages.

| Group | Packages (license) |
| --- | --- |
| Dev tooling | typescript (Apache-2.0), vite (MIT), vitest (MIT), @playwright/test (Apache-2.0), @biomejs/biome (MIT/Apache), @testing-library/react (MIT), happy-dom (MIT). Biome covers lint and format in one tool, replacing ESLint and Prettier |
| Editor | react, react-dom (MIT); @types/react, @types/react-dom (MIT, approved 15 Oct); @vitejs/plugin-react (MIT, approved 15 Oct); @tauri-apps/api, @tauri-apps/cli, @tauri-apps/plugin-dialog (MIT/Apache); tailwindcss, @tailwindcss/vite (MIT); shadcn/ui-generated code with radix-ui (MIT), class-variance-authority (Apache-2.0), clsx, tailwind-merge, tw-animate-css (MIT), lucide-react (ISC); yjs (MIT); @tiptap/core, react, pm, starter-kit, text-style, text-align and collaboration extensions (MIT), with y-prosemirror (MIT), or TipTap's MIT fork of it if TipTap 3 requires that; @dnd-kit/core and sortable (MIT), for keyboard-accessible reordering |
| Player runtime | lz-string (MIT). This is the only runtime dependency |
| Test only | scorm-again (MIT), the SCORM API in the test LMS page |
| Rust | tauri, tauri-plugin-dialog, tauri-plugin-single-instance (removed 26 Dec 2026, ADR 0064), serde, serde_json, thiserror, sha2, image (JPEG/PNG features only), tempfile (dev only), all MIT/Apache; zip (MIT). Later in Phase 1, for the translation table: rust_xlsxwriter (MIT/Apache) and quick-xml (MIT), approved 20 Oct in place of calamine (MIT), which drops formatting. Stage AQ (approved 24 Dec 2026): brotli 9.0 (BSD-3-Clause AND MIT, with alloc-no-stdlib and alloc-stdlib, BSD-3-Clause), already in the tree through Tauri, a direct dependency of `crates/packager` to write WOFF2; never in the player |
| Test only, Phase 4 (approved 23 Nov) | Docker images and a Moodle plugin for the cmi5 harness, never shipped, images pinned by digest: SQL LRS (`yetanalytics/lrsql`, Apache-2.0); ADL's CATAPULT Content Test Suite and cmi5 player (Apache-2.0, built from a pinned commit on node base images pinned by digest, which also run our own small proxy script); MySQL 8 (GPL-2.0, a test container only); ADL's cmi5 Launch Link Moodle plugin (`mod_cmi5launch`, Apache-2.0 LICENSE, GPL-3.0-or-later file headers), in the test Moodle only |
| CI actions | actions/checkout, actions/setup-node, pnpm/action-setup, dtolnay/rust-toolchain, Swatinem/rust-cache (MIT) |
| Fonts (vendored files) | Tajawal, Raleway, Montserrat woff2 + OFL.txt; Cairo, IBM Plex Sans Arabic, IBM Plex Sans, Open Sans, Lato, Titillium Web woff2 + OFL.txt (Fontsource 5.3.0, requested by the user 29 Oct). Noto Nastaliq Urdu, Noto Sans Arabic, Devanagari, Bengali, Malayalam, Tamil, Telugu, Kannada, Gujarati, Gurmukhi, Sinhala, Thai, Myanmar, Ethiopic, Hebrew and Noto Sans, regular and bold, woff2 + OFL.txt from the official notofonts releases pinned in scripts/noto/noto.json (approved by the user 23 Dec, stage AP, ADR 0054). A package carries only the fonts its course uses |
| Licences in the tree (21 Oct) | Allowed outside the player: Zlib and Unicode-3.0 (20 Oct); MPL-2.0 for cssparser, cssparser-macros, selectors, dtoa-short, option-ext (through Tauri) and lightningcss (through Tailwind and Vite); 0BSD for tslib. MPL files are never modified. `scripts/check-licences.mjs` checks the whole tree |
| Phase 1.5 | @phosphor-icons/core 2.1.1 (MIT), editor and build only, approved 21 Oct for stage M. For the MCP server (stage P): no protocol library; windows-sys 0.61 (MIT or Apache-2.0) as a direct dependency of `crates/pipe`, with only the named-pipe features, approved 22 Nov. See `docs/proposals/phase-1.5.md` |

**Deliberately not used:**
- zustand/redux: Yjs is the store.
- i18next: replaced by `t()`.
- zod.
- react-moveable: I write our own select/resize/snap code, about 600 lines, so zoom and 125–150% scaling behave.
- nanoid: replaced by our own ID function.
- yrs: Rust doesn't read the doc in Phase 1.

## Task order

One line is one commit, pushed right after. ✓ marks the checklist items it ticks.

**A. Phase 0 repo items**
1. First commit:
   - the existing docs
   - `.gitignore` (private/, node_modules, target, dist, test output) and `.gitattributes` (LF, binary types)
   - `docs/adr/README.md` with the ADR template
   - decision 15 marked Decided

   ✓ Create repo, ✓ private/ gitignored, ✓ app name
2. `samples/sample-course.md`: a synthetic 5-slide script in en and ar. Slides: language choice, intro with a click-to-reveal layer, content, MC question, result. ✓

**B. Phase 1a foundations**
1. ~~Install rustup and VS 2022 Build Tools via winget.~~ Skipped: already installed.
2. Workspace skeleton: pnpm and Cargo workspaces, tsconfig, Biome, Vitest, every package and crate with a smoke test, and ADR 0001. ✓ workspace, ✓ ADR 0001
3. CI workflow. ✓ ticked after the first green run.
4. Tauri shell: Vite, React, Tailwind, shadcn base, single-instance, the first screen built from `en.json`, and the hard-coded-string test. ✓ shell, ✓ strings
5. Tauri security: CSP, capabilities, path-scope helper with traversal tests, and ADR 0002. ✓

**C. Phase 1b data model, in memory**
1. course-format types and the ID function.
2. Yjs mapping for course, slides, layers, objects, triggers, variables, quiz and settings. ✓ schema, ✓ stable IDs
3. Per-language fragments, geometry overrides, per-language media variants and day-one fields. ✓ ✓ ✓
4. schemaVersion, migration framework and one test migration. ✓
5. UndoManager scoped to local edits. ✓
6. Concurrent-edit convergence test. ✓
7. `toCourseJson`, the rich-text AST, a sample-course builder and the golden course.json. ADRs 0003 and 0004.

**D. Walking skeleton to SCORM.** This pulls the riskiest milestone parts forward: Arabic in a real LMS.
1. Player loads course.json, scales and letterboxes the stage, and renders text, image, shape, button and hotspot. ✓ ✓
2. Trigger interpreter and these actions: jump, set variable, show/hide object, show/hide layer, open URL. ✓ ✓ (open layers are saved for resume in H2)
3. Variables with `<bdi>` references, and numerals via Intl. ✓ ✓
4. Fonts vendored and loaded locally, plus the no-network-requests test. ✓ ✓ (the cross-browser part is finished in I4)
5. Chrome (option B, see Player): prev/next, menu panel with title and logo, progress, language switch, RTL mirroring, labels in both languages. ✓ ✓ ✓ ✓
6. Player settings (restricted menu, resume prompt), keyboard operation, visible focus, tab order, reduced motion. ✓ ✓ ✓
7. LmsAdapter, mock adapter, SCORM 2004 adapter (Passed/Failed, score, session time, safe exit). ✓ ✓ ✓
   - Minimal quiz path for the checkpoint: choice list, submit answer, feedback layers, interactions with `{lang=…}` descriptions, results and retry. Quiz items are ticked in G and H, once authoring exists.
8. Packager: 2004 manifest, index.html, zip, CLI, golden manifest.
9. Playwright harness with scorm-again in en and ar. ✓

   **Checkpoint:** you upload this early package to SCORM Cloud and your LMS.

**E. Phase 1b storage**
1. Store crate: manifest, plus a device ID created once per install. ✓ device ID
2. Update-log append and read, then merging on load, with tolerant reads. ✓
3. Autosave and crash recovery, tested by killing the app mid-edit. ✓
4. Snapshots and compaction, ADR 0005 (14-day retention of replaced logs; per-session append-only log files, see Storage). ✓
5. Content-addressed assets. ✓ project folder layout
6. `.haouapkg` export and re-import. ✓
7. OneDrive simulation test (copies, out-of-order arrival, partial files, conflict copies) and a manual two-machine script in `docs/verification/`. ✓ after your manual run.

**F. Phase 1c editor**
1. Home screen: create, open, recent files. First launch opens the sample course. Empty states. Opening a `.haouapkg` whose folder already exists creates "Name (2)", "Name (3)" and so on, never overwrites, and shows where it went. ✓
2. Slide list: add, delete, duplicate (Ctrl+D), reorder by drag or Alt+↑/↓. ✓
3. Stage: select, move, resize, multi-select, snapping, zoom. ✓
4. TipTap text per language, with formatting. Windows' Right Ctrl+Shift switches the paragraph to right-to-left, as Arabic typists expect. ✓
5. Text direction controls. ✓
6. Images: import via dialog or by dragging in from Explorer, crop/fit, and SVG. ✓ ✓
7. Shape, button and hotspot objects. ✓
8. Layers panel. ✓
9. Language toggle and missing-translation markers. Decided 16 Oct (option A): one language on the full-size stage, switched with F8 or an EN | ع toolbar toggle (shortcut in its tooltip); a Compare toggle shows the other language as a smaller read-only preview beside the stage; editing always happens on the full-size stage. ✓ ✓
10. Mirror layout for Arabic. Hotspots move with the image they sit on instead of flipping (decision 26). ✓
11. Properties panel. ✓
12. Trigger panel as a sentence builder from dropdowns, with the enabled toggle. ✓ ✓ ✓
13. Variable manager and "insert variable" in text. ✓
14. Course settings, with a hint next to the numerals setting that it applies to variables only, not to digits typed in text. ✓
15. Copy/paste, shortcuts and right-click menus. ✓ ✓
16. Instant preview from any slide in either language: an iframe player with the mock LMS log panel. ✓

**G. Phase 1e quiz**
1. MC and TF with the choice-list object and ASCII IDs. ✓ ✓
2. Feedback layers and submit answer. ✓
3. Result slide with score, pass/fail and retry. ✓
4. Shuffle, with the order kept for resume. ✓
5. Digit normalization helper. ✓

**H. Phase 1f completion**
1. Starting language from the learner preference. ✓
2. Full resume, plus the suspend codec and the 4096 budget test (ADR 0006). ✓ ✓ ✓
3. Interactions with lang-tagged descriptions. ✓ ✓
4. SCORM 1.2 adapter and manifest. ✓
5. JPEG q80 compression in the packager. ✓
6. Complete golden tests, and the harness for both standards in both languages. ✓
7. One-click Publish, and the pre-publish check with Fix links (including objects with an English media variant but no Arabic one, and hotspots over an image that has an Arabic variant). ✓ ✓

**I. Remaining Phase 1 usability**
1. Translation table with Excel export and import. ✓
2. Starter template, and the Phase-1-buildable slide templates (click-to-reveal, MC, results). ✓
3. Polish pass and its timing checks:
   - error messages
   - keyboard navigation of the editor
   - 125/150% scaling
   - startup under 3 s
   - progress for anything over 100 ms

   ✓ ✓ ✓
4. Fonts verified across browsers (Playwright engines here; Safari on a real device by you). ✓
5. `docs/verification/milestone-1.md` (SCORM Cloud and local Moodle 4.5 and 5.3, en and ar; the real LMS waits for "Before team rollout"), plus the Phase 1 usability test script with 5 tasks. You run the Excel round trip, and then we sign off. The colleague usability test comes before team rollout; where the timed benchmark goes is open.

Stage I continues only as far as your usability and Excel results allow (21 Oct).

**Phase 1.5: competitive core.** After the milestone 1 sign-off and before the rest of Phase 2. Approved overall by you on 21 Oct (`docs/proposals/phase-1.5.md`, ADRs 0015 and 0016), with your order: J1, K, a value check, then J2, L, M, N, O; P later. Nothing here starts until milestone 1 is signed off. The checklist items are under "Phase 1.5" in `docs/CHECKLIST.md`.

**J1. Colour roles** (ADR 0015)
1. Colour roles in the schema (four brand roles, plus body text and background), with tints; the migration from fixed colours; roles in the starter, templates and sample.

**K. Segments and the script importer**
1. Segments with stable IDs and codes; the Script tab.
2. .docx reading (zip and quick-xml); import of today's scripts without markers (rows paired by order, real and typed bullets, heading-aware grouping, "Correct Answer" and green Arabic answers, the pass mark, scenarios), flagging anything uncertain.
3. Company-detail placeholders (`{ClientName}`) become variable references.
4. Pairing view; import report; the writing convention's markers, its Word template (.dotx), a one-page guide for writers (`docs/guides/script-writing.md`), and strict mode for marked scripts.

**Value check.** Stop: you build one real course from a real script with the importer and the templates, timed against Storyline, before we commit to L to O.

**J2. Client profiles and brand kits** (ADR 0015)
1. Client profile files in a shared folder chosen in Settings; logo slots; apply with a preview, including the LMS standard and default company details.
2. Company details as bilingual variables, also in the course title (the zip name and manifest title use the resolved title); "Make a copy for a client"; placeholders a script import kept become company-detail references when a project opens; the fixed-colour warning; a contrast warning below 4.5:1 when applying a kit and in the pre-publish check (a warning with a Fix link, never a block or an automatic change).

**L. Animations, the timeline and layouts**
1. Entrance/exit engine (fade, fly, float) with logical directions, reduced motion.
2. The timeline, as in Storyline (moved from Phase 3, 22 Oct): a row per object, appear and disappear bars, a playhead, drag to change timing, cue points.
3. Named presets; named layouts that mirror for Arabic.

**M. Icons and illustrations**
1. Phosphor icons (approved 21 Oct) with a picker, recoloured by roles; icon motion presets (sway, pulse, float, draw-on, swap).
2. Illustration format (named parts, pivots, role colours) and player; the first 12, drawn by a designer to our spec; licences recorded.

**N. Voiceovers and captions**
1. Audio playback per slide and layer, per language; a Start overlay when the browser blocks sound.
2. Recording list export; recording folder import (our naming, ranges such as `S04_02-03_en.mp3`, and the studio's pattern).
3. Starts tied to clips, shown and edited on the same timeline; captions from script text; WebVTT in the package.

**O. AI authoring** (ADR 0016)
1. Outline format, validator and builder; export and update.
2. Verbatim check: lenient finding, the script's exact span on the slide; review screen.
3. Generated AI authoring guide, with the note on confidential material; tested with two assistants (by you).

**P. MCP server** bundled with Haoua (done 22 Nov, ADR 0037): `Haoua Studio.exe --mcp`, local only, off until turned on, each app asked once, client profiles can rule AI out. The two-assistant test and trying it in Claude Desktop and LM Studio are in Before team rollout.

**Phase 1.5 is built** (2 Nov 2026), apart from the designer's illustrations and P. What is left needs people, devices or systems and is listed in "Before team rollout"; the usability test is `docs/verification/phase-1.5-usability.md`.

**Phase 2: quizzes, advanced layers, states, animations.** Approved by the user on 3 Nov 2026 (`docs/proposals/phase-2.md`), in this order. Same rules as Phase 1.5: manual checks go to "Before team rollout", each stage adds its features to the outline format and the AI guide, and each stage ends with a stop. Effort in working days.

**Q. States, layers and the course background** (about 14)
1. Built-in states (normal, hover, pressed, selected, visited, disabled) for buttons, shapes, text and choices, edited in Properties with colour roles; a visited tick on reveal buttons; a "change state" action and a "state changes" event.
2. Layer settings: hide other layers when one opens, modal layers, pause the slide's timeline while a layer is open; the click-to-reveal template and the outline's reveal layers use them.
3. The course background: a layer behind every slide with pictures, shapes in colour roles and logo slots; "Hide background" per slide.

**R. Motion and more effects** (about 11): motion paths (line and arc) mirrored for Arabic; zoom, grow, wipe, split, bounce and swivel; fade slide transitions.

**S. Scrolling panels** (about 7), with a scrolling policy panel template.

**T. Conditions and events** (about 5): AND/OR condition groups; "a variable changes" ("a state changes" came with stage Q).

**U. Player media and built-ins** (about 6): background music with mute; volume and seekbar; the course expiry date, with "This course is no longer available. Contact your administrator." in both languages, never a silent close.

**V. Quizzes, more** (about 9): quiz review slides, several result slides, multiple response, graded checkbox interactions.

**W. Smaller items** (about 5): copy and paste between projects; per-slide navigation settings.

**Phase 2 is built** (4 Nov 2026), stages Q to W. What is left needs people, devices or systems and is listed in "Before team rollout"; the usability test is `docs/verification/phase-2-usability.md`. What comes next is proposed in `docs/proposals/after-phase-2.md`; the user chose rollout preparation (5 Nov), then Phase 3 and stage P later.

**Rollout preparation** (about 12 to 15, option 1 of the proposal; ADR 0028): a per-user installer that registers `.haoua` and `.haouapkg`; the updater built in and off until hosting is decided; a local error log and Copy diagnostics; generated third-party notices; the English user guide and the installing guide; unsigned until a certificate exists (`docs/guides/code-signing.md`); a first release from `pnpm release`.

Question banks, lightbox slides and the .story salvage tool are in the checklist's backlog; the full .story importer is dropped; cmi5/xAPI stays in Phase 4.

**Phase 4: cmi5 and xAPI.** Started 23 Nov 2026 at the user's request. Proposed in `docs/proposals/phase-4.md` and ADR 0039 (Proposed, decision 64), with a guide for our Moodle team (`docs/guides/moodle-cmi5.md`): stages 4A to 4E, about 25 days. Approved 23 Nov with the user's answers (ADR 0039 and decision 64 Decided; decision 65 supersedes 37; decision 27 has one exception), built in order:

**4A. Tracking layer** (about 3; done 23 Nov): between the player and the adapters; SCORM's calls proved unchanged.

**4B. cmi5 publish and launch** (about 8; done 24 Nov): Publish choice and profile default; `cmi5.xml`; launch, token, launch data, language preference; resume in the State API; moveOn, mastery, Review and Browse; the window setting and Exit course; the queue and closing.

**4C. Statements and the two levels** (about 5; done 24 Nov): statements in both languages; slides seen and time; scenario choices; video; Standard and Detailed, with the list at Publish.

**4D. Test harness** (about 5; done 24 Nov; ADL's suite found two real bugs, both fixed): SQL LRS, CATAPULT and Moodle's cmi5 plugin in Docker; `pnpm verify` and the CI job for tags.

**4E. Detailed tracking to an LRS, for SCORM too** (about 4; done 24 Nov): per-profile LRS and write-only key; the learner ID; the queue kept for the next launch.

**Phase 5: everyday editing, quizzes and new question types.** Proposed 26 Nov 2026 from `docs/storyline-comparison.md` (`docs/proposals/phase-5.md`). Approved 29 Nov with the user's answers (ADR 0041 and decision 67 Decided; decision 64 extended for typed answers). Built in this order: hyperlinks and find and replace first, then the rest of 5A, then 5B, then 5C, with `pnpm verify --fresh` at the end of each stage. Built 30 Nov (ADR 0041's "As built", ADR 0042).

**5A. Everyday editing** (about 6 to 8 weeks): group and ungroup, align and distribute, format painter, find and replace in both languages with the translation table, hyperlinks in text, tables.

**5B. Quizzes** (about 4 to 5 weeks): question banks with a random draw, attempt limits, time limits, reported alike in SCORM 1.2, SCORM 2004 and cmi5.

**5C. New question types** (about 6 to 8 weeks): drag and drop, matching, sequence, text entry and numeric, with a keyboard way to answer, an Arabic mirror and the right interaction type.

**Phase 3: accessibility and media.** Proposed on 10 Nov 2026 (`docs/proposals/phase-3.md`); the user asked for the stages to be proposed and then built one at a time. Approved the same day: FFmpeg as an LGPL sidecar (a separate, unmodified executable, never linked in; its licence and source in the notices), and axe-core as a test-only MPL-2.0 exception that must never reach the editor's or the player's shipped code (the licence check enforces it). Stage P waits for the two-assistant AI test.

**X. Accessibility: audit, fixes, focus and names** (about 9; done 10 Nov, ADR 0029): axe-core over every slide of the sample and the feature courses in both languages and three browsers, and the editor's screens; the fixes; a WCAG 2.2 AA review of what axe can't check; focus on slide change and layers; names in both languages; a contrast warning while editing. Its two review findings were fixed on 12 Nov (option A for both): a play/pause button with Space, and zoom that enlarges the slide.

**Y. Video with captions** (about 8; done 14 Nov, ADR 0030; the bar is its controls): a video object with its own accessible controls, per-language versions and a poster, on the timeline; play and stop media actions; WebVTT and SRT captions per language; the pre-publish check for missing captions.

**Z. The FFmpeg sidecar** (about 6; done 15 Nov, ADR 0031; our own minimal build, Windows' encoders, AAC instead of MP3 for sound): a pinned LGPL FFmpeg beside the app; probing, converting to H.264/AAC with Windows' own encoder, loudness normalisation; progress; licence and source in the notices.

**AA. Emphasis animations** (about 3; done 15 Nov, ADR 0032): emphasis on an object, started on the timeline, at a cue point or by a trigger; still under reduced motion.

**After Phase 3 (19 Nov):** release 0.2.0, then the dry run.

**AB. Dry run with real material** (done 19 Nov, `docs/verification/dry-run.md`): three courses from the real scripts through the 0.2.0 build, published both ways and taken as a learner 72 times on Moodle 4.5 and 5.3; 18 gaps.

**AC. Fix-up from the dry run** (about 13; approved 20 Nov with the user's additions), most serious first:
1. Courses that come out wrong: the results slide lets learners reach what follows; the check finds unreachable slides and courses that can't be completed, also for courses built from an outline; scenario outcomes go onto their layers with their narration; template placeholder text on any slide or layer is an error; missing Arabic blocks Publish in a bilingual course, each item opening the translation table there, with a one-language setting (decision 59).
2. Recordings that went in unconverted are marked, warned about, and converted on a PC with Windows' encoders (decision 58).
3. Make a reveal from a slide's script, keeping script links, narration and triggers.
4. Text that doesn't fit: a warning on the slide and in the check, per language, with shrink to fit, move the rest to a reveal, or to a new slide.
5. Layouts that place Script-tab boxes and inserted illustrations, and keep the logo slots clear.
6. A script-started course as complete as the starter: brand bar and logo slots filled by the profile, a language-choice slide, the Arabic course title from the script, a profile chosen at creation.
7. Importer quality for scripts without markers, and pairing at line breaks.
8. Arabic mirroring made visible.
9. The AI guide: titles and scenarios.
10. Smaller fixes: dialog widths with a test in both languages at 100%, 125% and 150% scaling; layers, buttons, selection and paste; recording-list rows without Arabic; wording; the outline file picker.
11. The flaky video timing test; win back first-launch margin (2.98 s against 3 s).
12. The dry run again on the same scripts, with `docs/verification/dry-run.md` showing each finding fixed or open.

**AD. Building from our real scripts** (approved 1 Dec 2026 with the user's answers to `docs/proposals/real-script-workflow.md`; ADR 0044, decision 70; answer 9 of Phase 5 and decision 41 amended):
1. Nothing in a script is dropped silently: lines after a question's choices become a part of the script, listed in the import's summary, which also says what it read.
2. Recording codes from the script's own numbers (Slide 4 is S04, Q2 is Q02), never another slide's; the script's heading kept and shown in the recording list.
3. Codes fixed once the recording list is exported: a listed part's code can't be renamed, and pairing again keeps each listed code with its words.
4. The outline's `question` on a content slide: every string verbatim or the question left out; the right answer agreeing with the script or confirmed in the review; a numeric question's number in the script. The slide becomes a question in place. The MCP precheck checks its words too.
5. The Script tab's role menu and Make a question, with a preview, in one undo step, through the outline's checker.
6. Wording: the unmarked script first in the app and the user guide; the template under Help as "Script markers (optional)…"; the marker guide renamed, and the source of the AI guide's quiz rules.
7. `final-checks.md` and CHECKLIST.md: import one of our normal scripts instead of checking the template's first page; the recording list goes to the studio with the reviewed script.
8. `pnpm verify --fresh`.

**AE. Scenario video slides** (asked 7 Dec 2026; ADR 0045, decision 71):
1. The importer reads a slide titled "Interactive scenario" as a scenario video: an empty video place, no text, options or outcome layers; its script kept; "Scenario video: add the video" in the summary.
2. Left out of the recording list unless the slide's "The studio records its voices" is on; the check flags a scenario video with no video; "Make it an interactive scenario" rebuilds it.
3. The video's captions can start from the slide's script.
4. Outlines and the AI guide keep it as it is; the user guide and `final-checks.md` sitting 3.
5. `pnpm verify --fresh`.

**AF. Importing the audio we have** (asked 8 Dec 2026; ADR 0046, decision 72; decision 70 amended):
1. A forgiving matcher for our file names, to the script's own slide numbers; files named by code still go to their parts.
2. A review table: slide, language and order editable, unmatched files to assign, one-language slides flagged, scenario video files marked; nothing changes until Place.
3. Several files per slide in order; the slide's parts spread across them by text length in each language.
4. On any recording: Replace audio… (or a dropped file), Edit captions…, Remove; replacing keeps the timing and says what moved.
5. Importing again replaces only changed files; corrections remembered.
6. The user guide and `final-checks.md` session 3; `pnpm verify --fresh`.

**AG. Session 3 findings on 0.8.0** (asked 10 Dec 2026; ADR 0047, decision 73; ADR 0046 and decision 72 amended). Until Session 3 is finished, releases are numbered 0.8.1, 0.8.2 and so on:
1. Import audio: an × on every row, removed files remembered and brought back from Show removed files; scenario video files not shown; "Slide Intro" reads as the intro.
2. Add audio… on the timeline, and sound dropped on it: on the slide or layer being edited, in the language shown, at the playhead, with no matching or checks.
3. The top bar starts with the menus; one Insert menu; the painters and Mirror for Arabic as icons with tooltips.
4. The slide list, right panel and bottom panel resize by their edges, reset by a double-click, remembered; tabs keep their words whole; every Arabic field right to left.
5. Checked at 100% and 150% scaling in both languages; the user guide and `final-checks.md` session 3; `pnpm verify --fresh`; release 0.8.1.

**AH. More Session 3 findings, on 0.8.1** (asked 11 Dec 2026; ADR 0048, decision 74; decisions 41 and 70 amended). Release 0.8.2:
1. Copy buttons say "Copied ✓" on themselves for two seconds, announced; no "Copied." line under the box.
2. The Moodle login in tests waits for Moodle to leave its login page, so the time-limit test doesn't depend on timing.
3. Choice labels (A., a), أ-, 1., (B)) are stripped on import, in Make a question and in an outline's question.
4. A script's Arabic course title comes from its cover, or New project asks for it.
5. The exported outline carries question slides in full, a result's "passMark" and "languageChoice": true.
6. The outline review: what Haoua won't build, by slide, why and what to send instead; changes beyond the defaults listed in plain words, each ticked before Build; a right answer no one named chosen in the review. Words not in the script; kind between content and question; questions changed in place; results' pass mark, attempts, time limit and Review quiz; slides added, removed and reordered. The MCP check and the check without the window list the changes.
7. The AI guide: the defaults first, then "When the author asks"; "Marking a question" with a full example, the right answer only where named, no marker table.
8. The user guide and `final-checks.md` session 3; `pnpm verify --fresh`; release 0.8.2.

**AI. Session 3 AI tests on 0.8.2** (asked 12 Dec 2026; ADR 0049, decision 75). Release 0.8.3:
1. `pnpm verify` and the pre-push hook sample which processes hold the most ports, and name them when ports run out (ERR_NO_BUFFER_SPACE); Windows' reserved port ranges checked, read only.
2. "edited": true on text the author asked to change, listed as words not from the script; other text that differs from the script's exact words listed, each kept as the script's or taken from the outline.
3. A layout replaces the import's text boxes and unmentioned boxes of script text, reusing the title box when the outline keeps the title.
4. Points sized by their measured text in each language, shrunk to a minimum, and what still doesn't fit listed before Build, per slide and language.
5. The AI guide: each layout's capacity, and a point as its heading with the details heard or on a reveal layer.
6. One slide in the singular.
7. The user guide and `final-checks.md` session 3; `pnpm verify --fresh`; release 0.8.3.

**AJ. Session 3 AI tests on 0.8.3** (asked 12 Dec 2026; ADR 0050, decision 76; decisions 44 and 75 amended). For release 0.8.4:
1. An outline that changes the words of a slide's title on it changes the slide's own title too, where the two matched.
2. What the author approved before Build counts as accepted in "Check the text against the script".
3. A question whose script gives no right answer: the question and each answer their own parts, for Make a question.
4. Every point on a layer shrinks to one size, the smallest any of them needs.
5. The course title's "&": checked in Haoua's log (typed after New project refused a name already taken); nothing to fix.
6. The export describes each slide exactly: layout, both columns, each point's icon and colour; a slide sent back unchanged isn't built again; a round-trip test.
7. Placeholders: no dashed frame in the editor, Preview or a published course; Properties says it's a placeholder.
8. A starter set of 16 animated illustrations of our own, to the illustration spec, in colour roles but for natural skin and hair and near-black outlines; named in the AI guide with a use each, one illustration on at most two slides unless asked. The first six, then stop: a preview page of them playing in two client profiles' colours, the picker and a slide. `pnpm verify --fresh` before stopping.
9. After the user's look (12 Dec: approved in style): very simple, no hands, people as head-and-shoulders figures with devices beside them, Gulf office dress among them; "Pairing headphones" and "A file from a stranger" redrawn; the other ten.
10. Each illustration's Arabic alt text in `docs/verification/arabic-labels.html`.
11. New project, finding a project of the same name: open it, or use a free name ("… 2").
12. The user guide and `final-checks.md` session 3; `pnpm verify --fresh`; release 0.8.4.

## How I'll work
- Each commit is one checklist item, or a few tiny ones. I tick items in the same commit, include the tests, and push.
- I never tick an item while tests are failing.
- **ADRs** are written as I go, each with a one-line row in DECISIONS.md. I'll tell you each time. Expected: 0001–0008 above.
- **Waiting on you:** UX questions at D5 (chrome layout) and F9 (language-switch key, side-by-side layout), plus any others as they come up.
- **Dependencies:** I'll ask before adding anything not in the table.
- **Content:** only synthetic sample content; nothing under `private/` is ever committed.

## What I need from you
- **After A2:** a native-speaker review of the Arabic sample text.
- **By the D checkpoint:**
  - a SCORM Cloud account
  - the LMS name, plus a test course and learner
  - one existing Storyline export uploaded to your LMS (Phase 0)
- **At the end:** run the manual verification, the usability test and the timed benchmark.

## Verification
- **Every commit:**
  - `pnpm lint`, `pnpm typecheck`, `pnpm test` and `cargo test --workspace`
  - `pnpm e2e` when the player or LMS changed
  - CI green after the push
- **UI changes:** I launch `pnpm --filter editor tauri dev` and exercise the feature in the running app.
- **Milestone end to end:**
  1. Author the sample course in the editor.
  2. Publish SCORM 2004 and 1.2 zips.
  3. The Playwright harness passes in en and ar.
  4. You upload to SCORM Cloud and your LMS and follow `milestone-1.md`: Arabic renders and mirrors, the language switch works, resume works, and score, completion and interactions report with Arabic intact.


**AK. More Session 3 findings, for 0.8.6** (asked 13 Dec 2026; ADR 0051, decision 77; decision 76 amended):
1. Haoua Studio started only by the test harness, on a throwaway profile and projects folder (CLAUDE.md); the release and startup scripts read versions from the build files; `pnpm release` keeps each build for the next comparison.
2. The verbatim check always uses the course's own script; an outline's changed "script" or "slideTitle" ignored and the author told by slide; the messages for the assistant start by asking it to change only what they say; unknown icon and illustration names with the closest real one, all in one pass.
3. A reveal button's words not also a point on its slide: in the AI guide, and flagged in the review.
4. The AI guide prefers a different illustration on every slide.
5. The user guide and `final-checks.md`; `pnpm verify --fresh`; release 0.8.6.

**AL. Session 3 findings on 0.8.6, for 0.8.7** (asked 14 Dec 2026; ADR 0052, decision 78):
1. The changed-script warning, and a slide sent back as exported, compare words, not spacing.
2. A script's no-break spaces between words become ordinary spaces on import, counted in the summary; a one-click clean-up for courses already imported, and a warning before publishing.
3. FFmpeg build 3 with the silencedetect filter. After a slide's parts are spread by length, each part's start snaps to the nearest pause in its recording, in each language; the import report says how many.
4. Version words in audio file names ("v2", "final", "new", "updated"): the highest version kept, the others removed with a note, Bring back remembered.
5. Cutting a recording on the timeline: Split at playhead, Split at pauses…, Move to layer…, Join with next; the original file unchanged; Replace audio… keeps the cuts where it can.
6. The user guide and `final-checks.md`; `pnpm verify --fresh`; release 0.8.7.

**AM. Dialects** (asked 15 Dec 2026; ADR 0053, accepted for dialects; decision 79). For the next 0.8.x patch:
1. The course file: variants of English or Arabic, their own text where given, their own recordings; publishing one flavour of each language in its parent's place; the dialect's tag everywhere; courses without dialects unchanged.
2. Course settings, Publish and client copies: dialects, names learners see, file words, languages per package.
3. Editing: a language menu, F8 cycling, Compare with any two, the stage and timeline in a dialect.
4. The translation table with a column per dialect.
5. Word scripts and Import audio for dialects.
6. The check before publishing; outlines and the AI guide.
7. Decided rows amended, the user guide, "Dialects" in `final-checks.md`; `pnpm verify --fresh`.

**AN. Before 0.8.8** (asked 18 Dec 2026). Release 0.8.8 carries stages AM and AN:
1. Any click on the timeline (the ruler, an empty track, a recording) gives it the keyboard straight away, so S and Ctrl+B work right after; a test clicks the ruler and presses S with nothing selected, run 20 times. CLAUDE.md: when a test fails, fix the app or how the test waits, never what it checks, unless reported.
2. A course with a dialect opened in 0.8.7 through the test harness, then edited and saved: if the dialect's words and recordings survive, carry on; if not, stop before releasing. Courses without a dialect stay exactly as they are.
3. The Translations Excel export and import with a column per dialect; an empty cell follows its language, as in the table.
4. Release notes in plain words; `pnpm verify --fresh`; release 0.8.8.

**AO. Languages, not just dialects** (asked 22 Dec 2026; ADR 0053 accepted for full languages, decision 79 and the rows it touches amended). For the next 0.8.x patch, 0.8.9, built and checked but not released until the user says:
1. The course file: an added language (code, tag, name for authors and learners, direction, digits, file word, English or Arabic player labels, a font) with its own words and recordings only, never another language's; dialects of any course language; a text size of its own where its script needs one; a package carrying any number of languages, one version of each; courses and packages without added languages exactly as before.
2. The player: any number of languages, each played in the layout of its direction with its own words, recordings, labels, digits and font; the bar's language button a menu with three or more (user, 22 Dec); a package with one language skips the language choice slide and hides the button (user, 22 Dec); the LMS's preference and the page matched by tag; resume, SCORM, cmi5, the LRS and the player page with its tag.
3. Course settings › Languages and dialects: a searchable list of common languages named by the browser (`Intl.DisplayNames`), filling in code, direction, digits, file word and learner name, all editable, or Other; dialects of any language; a font file per language; adding a language adds a button to the language choice slide in the author's style, wrapping onto a new row (user, 22 Dec).
4. Editing: the language menu, F8, Compare, the stage and timeline in an added language.
5. The translation table and its Excel file with a column per added language.
6. Word scripts: a column in the same table or a separate script; Project › Import a language's script….
7. Import audio file words and the recording list for added languages.
8. The check before publishing: an added language's missing text and recordings, as for Arabic; letters the chosen fonts can't show, per language.
9. Publish and client copies with any number of languages.
10. Outlines, the AI guide and the MCP check with added languages.
11. A course with an added language opened, edited and saved in 0.8.8 (`pnpm test:older`).
12. ADR 0053 and the decided rows; the user guide; `final-checks.md`; the fonts to consider, in the report; version 0.8.9 and its release notes; `pnpm verify --fresh`. Stop before releasing.

**AP. Before 0.8.9** (asked 23 Dec 2026). Release 0.8.9 carries stages AO and AP:
1. Videos and captions in every language: a video of its own and captions for each added language and dialect, in the video's properties and the captions editor; the check before publishing lists a language's missing video or captions; a scenario video slide counts every language.
2. The slide list's missing-translation tags count every language, as the check before publishing does.
3. Noto fonts for added languages (user, 23 Dec): regular and bold of Noto Nastaliq Urdu, Noto Sans Arabic, Devanagari, Bengali, Malayalam, Tamil, Telugu, Kannada, Gujarati, Gurmukhi, Sinhala, Thai, Myanmar, Ethiopic, Hebrew and Noto Sans (Cyrillic, Greek, Vietnamese), not Korean, Japanese or Chinese; from the official Noto releases, pinned by SHA-256 like FFmpeg, with their OFL text in the app and in every package that carries one. Each language picks one, filled in by its script: Urdu Noto Nastaliq Urdu, with Noto Sans Arabic as the plain choice. Nastaliq text gets enough line height.
4. `pnpm verify` without Docker on this machine: the Docker steps say "skipped, needs Docker", never passed (user, 23 Dec); CI's on-demand cmi5 and Moodle jobs run on the release commit before it is tagged.
5. 0.8.8's own course code, from its tag, opens and saves a course with added languages and a font file, without the exe (`pnpm test:older-code`).
6. The release notes: a one-language package skips the language choice slide, existing courses too. Everything committed and pushed, main clean; `pnpm verify --fresh`; release 0.8.9.

**AQ. Custom fonts, like Storyline** (asked 24 Dec 2026; no release). Fonts read and written with our own code and `brotli` only (approved 24 Dec); any font may be used, the author answers for its licence (user, 24 Dec):
1. Font files in Rust: the faces of a TrueType, OpenType, collection (.ttc, .otc) or WOFF2 file, with family, weight, italic and a variable font's weight range; one face as WOFF2 with every table unchanged; the fonts installed in Windows' and the user's font folders, with the letters each lacks.
2. The course's own fonts: each face a WOFF2 copy in the course, loaded by the player, preview and stage with its real weight and style (bold and italic faked only where the family has none); packages carry only the fonts their slides use; the letters check reads them.
3. The font menu, in the text toolbar (for the language being edited), Course settings (each language) and client profiles (a brand font, copied into its client copies): the course's fonts, then this computer's, those lacking the language's letters listed apart, then Add a font file… (.ttf, .otf, .woff, .woff2, .ttc).
4. ADR 0060, the user guide, a line in `docs/verification/final-checks.md`; lint, typecheck, unit, Rust, the whole Playwright suite and `pnpm test:app`; commit and push. No release.

## Change log

- **14 Oct 2026:** plan approved. Toolchain and gh were already installed, so the winget step (B1) was skipped.
- **15 Oct 2026:**
  - Every media reference (image now; audio, video and captions later) gets per-language variants that fall back to the shared one; recorded in ADR 0003. Geometry overrides cover both languages, not only Arabic.
  - Short localized strings are one Y.Map per field (per-language merge), not a single last-write-wins value.
  - ADR 0005 requirements added: 14-day retention of replaced logs, and per-session append-only log files instead of one file per flush.
  - Approved: @vitejs/plugin-react; @types/react and @types/react-dom retroactively. Dependency approval now covers dev-only and type packages.
  - Checklist: "app shell starts" applies to Windows 11 only (Windows 10 is out of support and untested).
- **15 Oct 2026 (after stage C):**
  - Decision 2 is now "Windows 11 only".
  - D5 decided: option B with the title and logo in the menu panel (decision 27).
  - Hotspot rule for the Arabic layout (decision 26).
  - Variable references get a display format (number, percent); the numeral setting applies to variables only, with a hint in course settings.
  - A pre-push hook runs lint, typecheck and unit tests.
  - Stage D also gets a minimal quiz path (choice list, submit answer, feedback layers, interactions, results and retry) so the checkpoint package reports a score and Arabic interactions. Shuffle, digit normalization and quiz authoring stay in G; the G and H checklist items are ticked there.
- **15 Oct 2026 (after stage D):**
  - Arabic player labels reviewed and approved as they are.
  - Approved: Arabic-Indic digits for Arabic only (recorded in decision 9), emails and links kept as one left-to-right unit, the minimal quiz in stage D, resume asked in the last-used language with Escape keeping progress, the optional course logo.
  - Stage E starts while the user runs the SCORM checkpoint; issues it reveals in the player or package are fixed before E continues. The SCORM Cloud and LMS checklist items wait for the user's confirmation.
- **16 Oct 2026 (SCORM checkpoint):**
  - SCORM Cloud passed scenarios 1 to 6 apart from two bugs in quiz feedback; a relaunch after passing keeps completed/passed.
  - Fixed before stage F: feedback layers draw above the slide and keep the learner inside until Continue (decision 29); selection is neutral and the answer is marked ✓ or ✗ after Submit, with a per-question setting (decision 28, ADR 0007); no-break spaces between numbers and units in the sample; the exit policy and interactions are recorded in ADR 0006 (decision 30), with a harness test for retries. The package was rebuilt for the user to re-test scenarios 1 to 3.
  - Decision 9 is Decided.
  - F9 decided: option A plus a Compare preview; F8 and an EN | ع toolbar toggle switch the language; the text editor honours Right Ctrl+Shift.
  - Opening a `.haouapkg` never overwrites: it creates "Name (2)", "Name (3)" and so on, and shows where.
  - Stage F starts once the package is rebuilt; stop at the end of F.
- **17 Oct 2026 (stage F16):**
  - The preview frame is sandboxed but keeps the editor's origin (`allow-scripts allow-same-origin`), because an opaque-origin frame can't load the editor's module scripts or its picture URLs. Recorded as decision 32 (Proposed) and ADR 0010.
- **17 Oct 2026 (end of stage F):**
  - Answers: the language switch stays usable while a feedback layer is open (decision 7 stands; decision 29 amended); `cmi.exit` is `suspend` after a fail and `normal` only after a pass (decision 30 Decided); the Arabic answer-mark labels, the blue accent and the neutral sample panel are approved (per-course themes come in Phase 2); `y-protocols` stays out.
  - Decision 32 reworked before stage G: the preview must not share the editor's origin. It is served from its own Tauri protocol, cross-origin and fully sandboxed, with no access to editor commands.
  - New working rules in CLAUDE.md: stop only processes started in the session, by PID; real-app checks use a throwaway project in a temp folder.
- **17 Oct 2026 (stage G):**
  - Quiz authoring as decided in ADR 0011 (decisions 33 to 35): quiz slides from the New slide split button, a Question or Result tab in the side panel, reporting IDs under Advanced, one result slide per course in Phase 1.
  - Shuffle keeps the order for the attempt (resume, language switch) and shuffles again for a retry.
  - Added to H7: the pre-publish check also flags empty choices, a question without a right answer and an empty question text.
- **19 Oct 2026 (after stage G):**
  - Our LMS is a customised, self-hosted Moodle 4.5 LTS, moving to 5.3 LTS; packages must work on both (decision 36). Moodle supports SCORM 2004 only partly and 1.2 fully: stage H keeps that in mind.
  - Before stage H: a local Moodle harness (moodle-docker, Moodle 4.5 and 5.3 one at a time, `pnpm test:moodle`) runs checkpoint scenarios 1 to 7 and reads the results back. It replaces manual LMS runs until the real LMS can be reached; "Package passes our LMS" stays unticked until then. Approved by the user; moodle-docker and Moodle are run as tools outside the repo, not dependencies.
  - H7 pre-publish check: text missing in one language is a warning; text missing in both, an empty question or no right answer is an error that blocks publishing.
  - Shuffle: a new order on every retry (decision 34 Decided). The Arabic failed-result message is approved.
  - A release checklist (`docs/verification/release.md`) runs `pnpm test:app` before every release.
- **20 Oct 2026 (local Moodle harness):**
  - `pnpm test:moodle` runs checkpoint scenarios 1 to 7 and relaunch after a pass in local Moodle 4.5 and 5.3 (`docs/verification/moodle.md`). Both pass, apart from one bug it found.
  - Stage H inputs from it:
    - H2: relaunching after a pass in the same attempt ("Force new attempt: No") reports incomplete over Moodle's completed. The player must not lower a status the LMS already holds; the Moodle test is marked as an expected failure until then.
    - H1: Moodle doesn't pass the learner's profile language (`cmi.learner_preference.language` is empty on a first launch).
    - H4: Moodle's Interactions report shows only SCORM 1.2 interactions; our 2004 data is stored correctly and readable on each attempt's details page.
- **20 Oct 2026 (stage H):**
  - SCORM Cloud passes scenarios 1 to 3 in both languages with the rebuilt package; the checklist item is ticked.
  - The player never lowers what the LMS already holds: a passed learner stays passed and completed, and a retake reports the best score (ADR 0006). It works with SCORM 1.2 in Moodle; with SCORM 2004, Moodle hands a relaunch after a normal exit a blank data model, so the pass is invisible. Exiting with `suspend` after a pass would fix it but changes decision 30, so it waits for the user, and that Moodle test stays an expected failure.
  - Decision 1 stays: SCORM 2004 is the default, and the standard (2004 or 1.2) is chosen at Publish (decision 37, ADR 0012). The Moodle harness publishes the sample both ways and saves the Interactions report and attempt details for each.
  - Starting language: the LMS learner preference, then the `lang` of the top-most readable page (inside try/catch), then the course default (ADR 0006).
  - The Storyline comparison runs in the local Moodle once the user puts an export at `private/storyline-comparison.zip`; nothing from it is committed.
- **20 Oct 2026 (after stage H):**
  - Decision 30 changed: `cmi.exit` is always `suspend`, even after a pass, so Moodle hands a SCORM 2004 relaunch its data and the pass stays. The Moodle relaunch test passes on 4.5 and 5.3.
  - Licences: Zlib and Unicode-3.0 are allowed for editor and Rust dependencies; the player runtime list is unchanged. `scripts/check-player-boundary.mjs` now does the player checks ADR 0001 promised (allowed licences, no Yjs in the bundle), in `pnpm lint` and in CI after the Playwright run.
  - Reporting IDs: a new question's ID gets a short ASCII label from its English text (`Q01_receive_email_technical`), made once when the author first leaves the question text box with English in it, and never changed automatically afterwards. Choices stay `Q01_A` (letters in SCORM 1.2). Existing IDs stay.
  - The user runs the Storyline comparison in the local Moodle as learner `story`.
  - Stage I order: translation table (I1), then starter templates (I2). The polish pass (I3) waits for the user's usability test results; stop after I2 if they haven't arrived.
  - I1: Excel cells use real formatting (bold, italic, underline), with variables as `{Name}` in a distinct colour and in-cell line breaks between paragraphs. Import reads the formatting back from the xlsx XML; it lists rows whose variables differ from the other language instead of importing them, and shows a summary of changed rows to confirm or cancel.
- **20 Oct 2026 (stage I1 and I2):**
  - I1: the translation table and its Excel round trip (decision 38, ADR 0013). The checklist item waits for a round trip through real Excel (`docs/verification/translation-table.md`).
  - I2: New project's "Start from" (the user's choice: in the dialog, starter selected by default), the security-awareness starter and the Click to reveal slide template (decision 39, ADR 0014). The starter's Arabic text needs a native-speaker review.
  - Found while checking the starter: lists on the editor's stage had no bullets or numbers, because the editor's CSS reset removes list markers. The player now sets them itself.
  - I3 (polish) waits for the user's usability test results.
- **21 Oct 2026 (new direction, proposal):**
  - Licences: MPL-2.0 (cssparser, cssparser-macros, selectors, dtoa-short, option-ext, lightningcss) and 0BSD (tslib) approved for the editor app and build tools only, never the player; MPL files are never modified. `scripts/check-licences.mjs` checks the whole tree (JavaScript in `pnpm lint`, Rust in CI). A generated third-party notices file for the installer is planned (Cross-cutting checklist).
  - The starter's Arabic text is approved. The pre-publish check now blocks publishing while a template's instruction to the author is left as it is, in either language (decision 37 amended at the user's request).
  - Phase 1.5 added after milestone 1 and before the rest of Phase 2: brand kits, the script importer, AI authoring (outline file and generated guide first, MCP later), animations and illustrations, voiceovers and captions. Checklist items merged from the user's update (Themes moved out of Phase 2; audio, timeline sync and captions for audio moved out of Phase 3). Proposal in `docs/proposals/phase-1.5.md`, ADR drafts 0015 and 0016, stages J to P above. **Waiting for the user's review; nothing built yet.**
  - The user runs the Excel round trip, the usability test and the Storyline comparison; stage I continues as far as those results allow.
- **21 Oct 2026 (Phase 1.5 review):**
  - The proposal is approved overall. Order: J1 (colour roles), K (script importer), a stop for a value check (one real course from a real script, timed against Storyline), then J2, L, M, N, O; P later. Nothing in Phase 1.5 starts until milestone 1 is signed off.
  - Changes: client profiles (brand kit plus default LMS standard and company details), company details in the course title (zip name and manifest title resolved), neutral colour roles, company-detail placeholders in scripts, clip ranges, a Start overlay when sound is blocked, lenient matching that always uses the script's exact span, a note on confidential material in the AI guide, and a first set of illustrations covering data classification, physical security, web safety and social media. `@phosphor-icons/core` 2.1.1 is approved. ADRs 0015 and 0016 and decisions 40 and 41 are Proposed.
  - Pairing count on today's script, numbers only: 6 of 8 content slides pair fully with heading-aware grouping.
  - Fixes from the ADR review: the pre-publish check flags reporting IDs used twice (ADR 0003's promise; decision 37 and ADR 0012); the ADR index lists 0010 to 0016; ADR 0011 and decisions 33 and 35 are Decided.
- **22 Oct 2026 (before I3):**
  - The Excel line-break proposal is approved: a blank line separates paragraphs, a single line break stays inside its paragraph, list items one per line, and a format version in the fingerprint column so older files use the old rule. Alt+Enter twice goes into the verification steps and the writers' guide.
  - The Storyline comparison is deferred: the export we have closes itself on launch (a built-in expiry date).
  - From the user's first usability run: there is no timeline, and our courses depend on it. The timeline UI moves from Phase 3 into Phase 1.5 stage L, as in Storyline, and stage N's clip-tied timing shows on the same timeline (proposal updated).
  - Milestone 1 is signed off on SCORM Cloud and local Moodle 4.5 and 5.3, as the real LMS can't be reached. "Package passes our LMS", the colleague usability test and the two-machine OneDrive test move to a new "Before team rollout" checklist section.
  - The Moodle script checks that Docker is running and shows Docker's own error when a step fails.
- **22 Oct 2026 (end of stage I):**
  - I3, from a review against the usability checklist (the user's only note, the timeline, moved to Phase 1.5): file errors in plain words without OS codes (new internal crate `haoua-errors`, no dependencies); an error screen instead of an empty window; empty slides and layers say what to do next; Enter selects the first object on the stage; a right-click menu on layers; the base layer no longer announced as disabled; the header and insert bar fit at 150% scaling; slow work (over 100 ms) says so.
  - Found in the review: the single-file export (decision 6, stage E6) had no control in the editor. The user chose a Project menu: Export as single file…, Close project.
  - I4: an automated check that the fonts load from the package and Arabic letters join, in Chromium, Firefox, WebKit and, on Windows, the real Chrome and Edge; WebView2 in `pnpm test:app`. Safari on a real device is left to the user.
  - I5: `docs/verification/milestone-1.md` and the Phase 1 usability script (`docs/verification/phase-1-usability.md`). `scripts/measure-startup.mjs` measures the release build's start (first launch 1.9 to 3.0 s, later 1.2 to 1.8 s) and joins the release checklist.
- **22 Oct 2026 (milestone 1 signed off):**
  - The user's Excel round trip passed, once the import summary showed formatting changes. ADR 0013 and decision 38 are Decided.
  - An audit of every ticked Phase 0 and Phase 1 item found nothing else unreachable: each is in the editor's UI, or internal on purpose (`docs/verification/milestone-1.md`).
  - The real-LMS test account and the timed benchmark move to "Before team rollout".
  - Milestone 1 is signed off on SCORM Cloud and local Moodle 4.5 and 5.3. Phase 1.5 starts with stage J1.
- **22 Oct 2026 (end of stage J1):**
  - Colour roles are built (ADR 0015, "Stage J1 as built"): a colour is `#RRGGBB` or `role:<name>` with an optional tint, in object styles and in text. The palette is edited in Course settings, Colours, and kept in the document; course.json and the player are unchanged because export resolves roles.
  - Schema 2 is the first real migration: the colours the starter, templates and sample used become roles, by exact match only. New objects, the starter, the templates and the sample use roles.
  - Found while building it: the manifest's `schemaVersion` was never rewritten after a migration (ADR 0004). It now is, through a new `set_schema_version` command.
  - The player's own accent colour moves to J2, with client profiles, because it needs a course.json change.
- **22 Oct 2026 (J1 checked by the user):**
  - An older project looks the same, and changing Primary updates buttons and panel borders. A very light Primary makes white button text hard to read; that is the author's choice, so there is no automatic text colour.
  - Added to J2: a contrast warning (below 4.5:1) when applying a kit and in the pre-publish check, with a Fix link, never a block or an automatic change.
  - The player's accent moving to J2 is agreed. ADR 0015 and decision 40 stay Proposed until J2 is built and the user has applied a kit.
- **22 to 26 Oct 2026 (stage K so far):**
  - The pairing count on all three scripts is in the proposal (numbers only): content slides fully paired 6, 7 and 7 of 8; every question's right answer agrees between the languages.
  - The user's choices (26 Oct): import from New project and from Project › Import script…; the Script tab in the right panel; "Put on slide" and dragging, adding to the selected text box as its next point; placeholders the course lacks stay as typed and block publishing, and J2 turns them into company-detail references when a project opens.
  - Segments are stored in two new top-level types rather than on each slide (ADR 0017, schema 3), so older courses need no change. New internal crates `haoua-docx` and `haoua-xml` (the XML tree moved out of `haoua-sheet`); no new dependencies.
- **26 Oct 2026 (end of stage K):** every K item is built and ticked except the value check, which is the user's. The Word template is written from code by `haoua-docx`; the writers' guide is `docs/guides/script-writing.md`. The pre-publish check blocks text that still has a `{Placeholder}` in it.
- **29 Oct 2026 (stage J2):**
  - The user's value check passed: the importer works well for what Haoua can do today. ADR 0017 and decision 42 are Decided. The writers' guide is now the template's first page, in English and Arabic, made from `docs/guides/script-writing.md`.
  - The user's choices: a Client profiles dialog; the Brand kits folder chosen in it; fonts from those Haoua ships, with Cairo, IBM Plex Sans Arabic, IBM Plex Sans, Open Sans, Lato and Titillium Web added and only the used ones packaged; logo slots from Insert and Properties.
  - J2 is built (ADR 0015, "Stage J2 as built"): client profiles, company details (schema 4), placeholders converted on open, the player's accent as a role, the contrast, fixed-colour and empty-logo warnings, and "Make a copy for a client". ADR 0015 and decision 40 stay Proposed until the user has applied a kit.
- **29 Oct 2026 (stage L):**
  - The user deferred every manual check until Phase 1.5 is done: they are listed in "Before team rollout", and own tests are enough to continue. ADR 0015 and decision 40 are Decided. "New from this course" carries the course's logos.
  - Stage L is built (ADR 0018, decision 43, Proposed): layer timelines and cue points, fade, fly and float with logical directions and reduced motion, timeline-end and cue-point triggers (cue points moved forward from Phase 3), the timeline in the bottom panel beside the layers, animation presets and named layouts. Schema 5.
- **30 Oct 2026 (stage M):**
  - ADR 0018 and decision 43 are Decided.
  - Stage M is built (ADR 0019, decision 44, Proposed): Phosphor icons with a searchable picker, recoloured by colour roles; icon motion (sway, pulse, float, draw-on, swap); the illustration format with named parts, pivots and part motion (adding spin and blink, which the agreed eye needs); icons and illustrations on the timeline like any object; Phosphor's MIT notice in packages with icons; `docs/licences.md`. Schema 6.
  - The designer's spec is `docs/guides/illustration-spec.md`, with the twelve agreed on 21 Oct. No designer is arranged yet: the library has two placeholders of our own, marked as such, and "Designer delivers the first 12 illustrations" is in "Before team rollout".
- **31 Oct 2026 (stage N):**
  - ADR 0019 and decision 44 are Decided, with both choices confirmed: new icons and illustrations start decorative, and illustrations never contain words.
  - Stage N is built (ADR 0020, decision 45, Proposed): the recording list, the folder import with its unmatched list, clips on the timeline with segment marks, objects and points timed to their segments in each language, the Start overlay, captions with a CC button and WebVTT in packages. Schema 7.
  - The studio's file naming isn't known yet: ours is used, the patterns are in `recording-names.json`, and "tell Claude Code the studio's file naming" and a test with real recordings are in "Before team rollout".
- **2 Nov 2026 (stage N follow-ups):**
  - At the user's request before stage O: captions in a strip of their own between the slide and the bar, the CC choice kept for the course and in the resume data, and recordings on layers (a segment is heard on a layer, set in the Script tab or by putting it there; its recording plays on that layer's timeline). ADR 0020 and decision 45 are Decided.
- **2 Nov 2026 (stage O):**
  - Stage O is built (ADR 0016 and decision 41 updated, still Proposed): the outline format with layouts, icons, illustrations, presets, narration timing and click-to-reveal layers; the validator with messages to paste back; the lenient verbatim finder that always puts the script's words on the slide; building as one undo step; the review against the script; export as outline with each slide's script; the generated AI authoring guide with the confidentiality note, under 24,000 characters, its copy in `docs/guides/ai-authoring-guide.md` checked against the code (`pnpm guide`).
  - Testing the guide with two assistants, one on a free plan, is in "Before team rollout", with the steps in `docs/verification/ai-authoring.md`.
- **2 Nov 2026 (Phase 1.5 wrap-up):**
  - ADR 0016 and decision 41 are Decided, with both stage O choices.
  - Ten source and test files had raw invisible direction characters: they are escapes now, and `pnpm lint` fails on any raw bidi control or invisible character outside fixture files (`scripts/check-invisible-characters.mjs`).
  - Phase 1.5 is built apart from the designer's illustrations and the MCP server (P), which waits: the outline file already works with any AI. The value check is ticked (done 27 Oct). The Phase 1.5 usability test is in `docs/verification/phase-1.5-usability.md`, and the colleague test is in "Before team rollout".
  - Phase 2's order and a smaller Phase 4 are proposed in `docs/proposals/phase-2.md`, for the user's review before Phase 2 starts.
- **3 Nov 2026 (Phase 2 approved):**
  - Phase 2 is approved in the proposal's order, Q to W, with the user's changes: a course background behind every slide with "Hide background" per slide (in stage Q, about 14 days); question banks and lightbox slides to a backlog; an expired course shows a message in both languages and never closes silently; the .story salvage tool to the backlog, decided after the timed benchmark; cmi5/xAPI separate. The full .story importer is dropped.
- **3 Nov 2026 (stage Q):**
  - Built-in states, layer settings and the course background are done (ADR 0021, decision 46 Proposed). The "state changes" event came with the states, so stage T keeps AND/OR conditions and "a variable changes".
  - Schema 8 adds the background's two top-level types. The outline format and the AI guide have `hideBackground`, and the guide says reveal buttons get their looks and tick by themselves.
  - Manual checks are in "Before team rollout": states and the background by hand, and a native speaker's check of تمّت زيارته.
- **3 Nov 2026 (stage Q signed off):**
  - ADR 0021 and decision 46 are Decided. The user confirmed تمّت زيارته, so its native-speaker check is gone from "Before team rollout".
- **3 Nov 2026 (stage R):**
  - Motion paths, more effects and fade transitions are done (ADR 0022, decision 47 Proposed). Paths start with a "move along" trigger action, as in Storyline, so cue points and clicks work through the existing triggers. Schema 9.
  - The outline format and the AI guide have `paths` (named parts, sides and distances), `transition` and the seven new presets.
  - Manual checks are in "Before team rollout": paths and effects by hand, and in a published course with "Show animations" off.
- **3 Nov 2026 (stage R signed off):**
  - ADR 0022 and decision 47 are Decided, with stage R's defaults. The two flaky tests are looked into before stage S.
- **3 Nov 2026 (flaky tests):**
  - The two flaky tests had causes: the icon plugin read 3,000 files synchronously on the first request (20 s on a cold disk), blocking the dev server for every page and test meanwhile; and feedback.spec measured a layer's objects a timer tick before they appear. Both fixed at the cause; no retries added.
- **3 Nov 2026 (stage S):**
  - Scrolling panels, the end-of-panel event and the scrolling policy template are done (ADR 0023, decision 48 Proposed). A player button whose triggers' conditions don't hold now shows as disabled, so Next can wait for a policy to be read. Schema 10.
  - The outline format and the AI guide have `scrolling`.
  - Manual checks are in "Before team rollout": touch on a tablet, NVDA, the scroll bar in real browsers and Safari, and a native speaker's check of the template's Arabic.
- **3 Nov 2026 (stage S signed off):**
  - ADR 0023 and decision 48 are Decided. The template's Arabic title, panel name and button are confirmed; only its instruction text stays on the native-speaker list. Playwright no longer retries failed tests in CI.
- **3 Nov 2026 (stage T):**
  - Conditions with "all of these" or "any of these", conditions on objects' states, and "when a variable changes" are done (ADR 0024, decision 49 Proposed). A click now marks any object visited, as ADR 0021 says. The click-to-reveal template can have Next wait for every point. Schema 11.
  - The outline format and the AI guide have `next` and `onVariableChange`, and exported outlines list the course's variables.
- **4 Nov 2026 (stage T signed off):**
  - ADR 0024 and decision 49 are Decided. With retries off, CI showed two failures it had hidden: a race in the WebKit scroll-bar test (fixed) and one refused page load (the test servers now listen on 127.0.0.1, with their output in the log).
- **4 Nov 2026 (stage U):**
  - Background music with mute and ducking, volume, the seekbar and the expiry date are done (ADR 0025, decision 50 Proposed). The seekbar is read-only until a slide has played once by default; an expired course never calls the LMS. Schema 12.
  - The outline shows the music, seekbar setting and last day as read-only course information, and the guide says to leave them.
  - Manual checks are in "Before team rollout": music and the seekbar in real browsers and the LMS, expiry with a learner who has progress, and a native speaker's check of the new Arabic labels.
- **4 Nov 2026 (stage U signed off):**
  - ADR 0025 and decision 50 are Decided, with two changes. Slides played through are kept on resume (key `p`, a bitset over the visited slides), so the seekbar stays free on them. For an expired course, "never contact the LMS" was tested in the Moodle harness against "Initialize, exit suspend, Terminate" on 4.5 and 5.3, for a learner with progress, one who passed and one who never started: it changes nothing but Moodle's own launch time, while the other adds a session time everywhere and, in SCORM 1.2, completes a learner who never started with a grade of 0. Neither showed a message. The Moodle suite keeps the check. Volume stays unsaved across visits.
- **4 Nov 2026 (stage V):**
  - Quiz review, several result slides, multiple response and graded slides are done (ADR 0026, decision 51 Proposed). Schema 13.
  - Multiple response reports SCORM 2004 IDs joined by [,] and SCORM 1.2 letters joined by commas; the Moodle harness checks both on 4.5 and 5.3 with a quiz build of the sample, which has a graded slide too.
  - A shown layer no longer blocks clicks on the base layer below it (only a modal layer does): the result slide's buttons under its message needed it.
  - The script importer reads several right answers and "Review Quiz"; the outline format has "graded", and question and result information read only; the AI guide has both.
  - Manual checks are in "Before team rollout": quizzes by hand with NVDA and in the real LMS, and a native speaker's check of the new Arabic.
- **4 Nov 2026 (stage V signed off, stage W):**
  - ADR 0026 and decision 51 are Decided; all five choices kept.
  - Per-slide navigation (resume or reset when revisited, hidden bar buttons, left out of the menu) and copy and paste between projects are done (ADR 0027, decision 52 Proposed). Schema 14.
  - Copying objects now brings their triggers, and copying slides their script and recordings, within a project too. Layers can be copied.
  - The outline format and the AI guide have "navigation".
  - CI: the first Firefox test on each worker failed once more: a freshly launched Firefox took 24 s to make its first page, inside that test's 30 s. Each worker now makes and closes one page when it gets its browser (e2e/test.ts), outside any test; the first Firefox tests went from 31 s and 49 s to 6 s and 5 s. No retries.
  - Phase 2 is complete. Its usability test is `docs/verification/phase-2-usability.md`; the proposal for what comes next is `docs/proposals/after-phase-2.md` (rollout preparation recommended first).
- **5 Nov 2026 (rollout preparation):**
  - ADR 0027 and decision 52 are Decided. Rollout preparation is done (ADR 0028, decision 53 Proposed). The installer, the switchable updater, the error log and Help menu, the notices, the guides and `pnpm release` are in; 0.1.0 is built unsigned, with updates off.
  - `tauri-plugin-updater` approved (user, 5 Nov); used with Windows' own TLS, so no other licence enters.
  - CI failed on 4 Nov in three tests no code change explained. A timeline test spent its time on 55 key presses (now 15), and a headed Firefox drew its first page in over 5 s (that wait now 15 s). A blank editor page had nothing in the log, so CI now keeps a trace for any failing test.
  - Manual steps in "Before team rollout": install 0.1.0 on a clean machine and a colleague's PC, order a certificate, decide update hosting, and a colleague's review of the user guide.
- **10 Nov 2026 (Phase 3 proposed):**
  - ADR 0028 and decision 53 are Decided; "Haoua Studio" stays publisher and copyright holder. The certificate and Cloudflare R2 for updates stay in "Before team rollout".
  - Phase 3 proposed in `docs/proposals/phase-3.md`: X accessibility, Y video with captions, Z FFmpeg, AA emphasis. FFmpeg (LGPL sidecar) and axe-core (test-only, MPL-2.0) approved.
- **10 Nov 2026 (stage X):**
  - axe-core checks the player (the sample in both languages, three browsers, layers, feedback, results, panels) and the editor's screens on every push. The player had nothing to fix; the editor's label-in-name, nested-interactive, target-size and hidden-but-focusable problems are fixed. Menus are no longer modal.
  - The player announces each new slide, keeps or moves focus on slide change, returns it when a layer closes, titles the page in the learner's language, and wraps its bar in narrow windows (it scrolled sideways at 320 px).
  - Properties warns about low contrast while editing, with the pre-publish check's measure.
  - `docs/verification/wcag-2.2.md` reviews every A and AA criterion. Open, for the user: no pause control (2.2.1, 2.2.2) and zoom not enlarging the slide (1.4.4). ADR 0029, decision 54 Proposed.
  - Manual steps in "Before team rollout": screen-reader passes with NVDA and VoiceOver in both languages, and a review of the WCAG document with 200% and 400% zoom.
- **12 Nov 2026 (stage X, pausing and zoom; CI):**
  - ADR 0029 and decision 54 are Decided, with option A for both findings (user, 12 Nov). The player has a play/pause button and Space, and zooming the browser in enlarges the slide with scrolling, checked in Moodle 4.5 and 5.3. The WCAG review has nothing open.
  - CI was red on both stage X pushes of 10 Nov, for three unrelated reasons, none of them in the changes pushed:
    - A test that types a sentence ran out of its 30 s. The tests ran the editor's development build, which takes about three times as long per key typed as the build people install (66 ms against 24 ms here).
    - The dev server dropped one of its many module requests on the runner (ERR_NO_BUFFER_SPACE), so a player page never loaded.
    - A test typed Arabic 20 ms after a double-click, before the text box had focus.
  - The end-to-end tests now build the editor and the player's test page first and serve them as files, so they exercise what ships, and the editor suite takes 3.5 minutes instead of 6. The one test waits for focus.
  - Manual steps in "Before team rollout": zoom on the real LMS and in Safari, pausing with real media, and a native speaker's check of the two new Arabic labels.
- **14 Nov 2026 (stage Y):**
  - Video is in: MP4 with a version per language and a poster frame, on the timeline or started by a trigger ("play a video", "stop a video"), with the bar as its controls; captions per language from WebVTT or SubRip files; the check before publishing asks for missing captions, for video and voiceovers; "video" in the outline format and the AI guide. ADR 0030, decision 55 Proposed. Schema 15.
  - Changed from the proposal: no control strip on the video itself, since the user asked for video to use the bar's play/pause (12 Nov). ADR 0030 records it as left out.
  - The preview serves project files in byte ranges, and MP4 is stored uncompressed in the package. The packager still holds every file in memory: stage Z should stream large ones.
  - Found on the way: the CC button was named "Captions" while showing "CC" (now "CC, Captions"); a paused video jumped on Play because it was moved to the timeline's clock (it now carries on from its own frame); and a real-app test depended on start-up timing (it now opens the sample itself).
  - Test limits, in "Before team rollout": Playwright's WebKit on Windows can't decode MP4, and Firefox can't move through the generated test clip.
- **15 Nov 2026 (stage Z, first part; stopped for a decision):**
  - ADR 0030 and decision 55 are Decided. "When a video finishes" is a trigger event (the user's "when the video ends, jump to the next slide"); looping video is in the backlog.
  - Publishing streams project files into the zip from disk: a 500 MB package took 6 MB of memory instead of 506 MB.
  - The Moodle suite has a video build (the generated clip, captioned in both languages, moving on when it finishes), passing in Moodle 4.5 and 5.3 in both standards.
  - The bar kept two rows in a typical LMS frame (about 920 px) since the play button came in; the progress bar now gives way first, so it keeps one row there.
  - Stopped before the FFmpeg sidecar. The prebuilt LGPL Windows build (BtbN, FFmpeg 9.0) is LGPL v3 and bundles about 60 other libraries, several under licences not on the approved list, each with obligations of its own. A minimal build of our own, with Windows' encoders, is proposed instead; it needs build tools not yet approved, and running FFmpeg needs the user's permission in this environment. The AAC patent position is not settled either (Via LA's pool still lists AAC-LC). See the stop summary of 15 Nov.
- **15 Nov 2026 (stage Z, finished):**
  - The user chose our own minimal FFmpeg build, Windows' AAC encoder, and decoders only for what our sources need (HEVC and VC-1 opt-in). FFmpeg 9.0.2 is built by `.github/workflows/ffmpeg.yml` with MSVC and kept with its exact source as the release `ffmpeg-9.0.2-haoua2` of our repo: 5.5 MB and 5.3 MB, no third-party library. Build 1 lacked the PCM encoder the loudness-measuring pass needs; build 2 has it.
  - Conversion as files come in, with progress and Cancel: video to MP4 unless it is one browsers play; recordings and music to AAC in M4A at the course's bitrate (48 kbit/s by default), loudness evened out. ADR 0031, decision 56 Proposed.
  - Changed from the request: sound is AAC, not MP3. Windows' MP3 encoder makes nothing under 96 kbit/s (tried on 15 Nov), while its AAC encoder makes 48 kbit/s mono; an MP3 encoder of our own would be a library the user hasn't approved.
  - The release script fetches the build and its source, puts the source next to the installer, and the notices record FFmpeg. CI fetches the build and requires its tests.
  - Manual steps in "Before team rollout": legal advice on decoding patents, converting real files on a colleague's PC, and a Windows N edition if the company has any.
- **15 Nov 2026 (stage AA):**
  - Emphasis: pulse, grow and return, spin, teeter and colour pulse, a set time after an object appears or by the new "Emphasise" trigger action. Added to the object's own transform; with reduced motion only the colour pulse plays, at most twice a second. In Properties, the trigger builder, the check before publishing, and the outline format and AI guide. ADR 0032, decision 57 Proposed. Schema 15's marker covers it.
- **15 Nov 2026 (Phase 3 wrap-up):**
  - Phase 3 is complete: stages X, Y, Z and AA. Its usability test is `docs/verification/phase-3-usability.md`; the proposal for what comes next is `docs/proposals/after-phase-3.md` (release 0.2.0 and let the team test it, recommended first), with "Before team rollout" grouped by who does what.
- **19 Nov 2026 (decisions):**
  - ADR 0031 and decision 56 (FFmpeg), and ADR 0032 and decision 57 (emphasis), are Decided. AAC in M4A is approved for recordings and music; no LAME. Recording import keeps accepting the studio's MP3, WAV and M4A files, matched by name whatever the extension; only the published copies are M4A.
  - The colleagues' usability tests and the user's own rollout items come at the end; stages aren't planned around them. Stage P and Phase 4 stay on hold.
  - Next: release 0.2.0 (A), then stage AB, a dry run with real material, which ends with a proposed fix-up stage.
- **19 Nov 2026 (release 0.2.0):**
  - Windows N without the Media Feature Pack: the app now checks for Windows' media encoders before converting and says what to install; sound goes in as it came and an MP4 browsers play still goes in. ADR 0033, decision 58 Proposed.
  - Built and tagged v0.2.0 (from 8c3ad60). First launch took 2.98 s, just under the 3 s limit; later launches 1.54 s. The installer grew from 5.9 to 7.9 MB with FFmpeg.
  - Release notes live in `docs/releases/<version>.md`; `pnpm release` refuses to build without them and adds them, the script-writing guide and the AI authoring guide to the release folder.
- **19 Nov 2026 (stage AB, the dry run):**
  - Three courses built through the 0.2.0 build from the real scripts (two by the script importer and design by hand, one by the AI path), published as SCORM 2004 and 1.2 and taken as a learner 72 times on Moodle 4.5 and 5.3 in Chromium, Firefox and WebKit: every run completed and passed. Compared with the Storyline courses by reading their files.
  - 18 gaps in `docs/verification/dry-run.md` (no course content). Three let a wrong course through: an unreachable slide after the results, scenario outcomes left as template notes with their narration on the base timeline, and untranslated slides publishing in English.
  - Proposed next: stage AC, a fix-up stage in eight items, most serious first (about 11 days). Waiting for the user.
- **20 Nov 2026 (decisions):**
  - ADR 0033 and decision 58 Decided, with unconverted sound marked, warned about and converted later.
  - Stage AC approved with additions: reachability and completability in the check, also for outline-built courses; template text an error everywhere; missing Arabic blocks Publish in a bilingual course (decision 59, ADR 0034) with a one-language setting (the user chose it over no setting); overflow warnings per language with one-click fixes; a dialog test at three scalings in both languages; the flaky video test; startup margin. Don't push until the tests run locally have finished and passed.
- **21 Nov 2026 (stage AC done):**
  - AC1 to AC12 built, each with its tests. ADR 0034 and decision 59 cover missing translations blocking Publish and the one-language setting (schema 16).
  - The dry run, repeated on the same three scripts: 72 learner runs on Moodle 4.5 and 5.3 all completed and passed, and each reached the slide after the results. 16 of the 18 gaps are fixed, 1 is partly open and 1 is open. The run's 7 new findings were fixed before the courses were built again. Details are in `docs/verification/dry-run.md`.
  - First launch is 1.25 to 1.44 s on this PC, later launches 1.06 to 1.26 s.
- **21 Nov 2026 (after stage AC, decisions):**
  - Pushed history stays as it is; "Before sharing the code" in the checklist: publish a fresh copy without history if the repository is ever shared outside the company.
  - A pre-commit and commit-msg hook refuses text from the company scripts (read from private/scripts at run time; skipped where private/ is missing).
  - "Brand kits" became "Client profiles" everywhere, the folder included (ADR 0035 supersedes ADR 0015; decision 60).
  - A video never covers text (ADR 0036; decision 61).
  - Stage P no longer waits for the two-assistant test. Its proposal (`docs/proposals/stage-p.md`) and ADR 0037 (Proposed, decision 62) are written; waiting for the user.
- **22 Nov 2026 (stage P):**
  - ADR 0037 and decision 62 Decided with the user's answers: setup for Claude Desktop and LM Studio, copied setup for other apps; nothing on the AI side starts Haoua, and the guide and the check work without the window; a new project from an outline only through New project, confirmed by the author; each app asked once and listed with Remove; client profiles get "AI assistants allowed", on by default.
  - windows-sys 0.61 approved as a direct dependency of `crates/pipe`, with only the named-pipe features. That crate is the one place `unsafe` is allowed, for the Windows calls.
  - Stage P built and tested with our own MCP client against the real app (`e2e/app/mcp.spec.ts`). Trying it in Claude Desktop on a Free account and in LM Studio is in Before team rollout.
- **22 Nov 2026 (release 0.3.0):**
  - Release 0.3.0 carries stage AC's fixes and stage P. The guides in the release folder named 0.1.0 in 0.2.0; `pnpm release` and a unit test now check that they name the version being released.
  - Built and tagged v0.3.0 (from a4eea3e). First launch 1.95 s, later launches 1.06 s; the installer is 7.7 MB. A smoke test of `--mcp` in the release build found the AI-facing messages naming a Settings menu that doesn't exist, and the crate's version reported; both fixed before the build.
  - Every open item in Before team rollout and Before sharing the code is put in order in `docs/verification/final-checks.md`: first what others take time on, then the user's own checks by sitting.
- **23 Nov 2026 (after release 0.3.0, decisions):**
  - Stage P and 0.3.0 accepted. The outline import dialog links to Help › AI assistants… ("Use an AI app on this PC…").
  - GitHub Actions can't start jobs (billing): both workflows are disabled, and `pnpm verify --fresh` runs every check locally at the end of each stage and before any release (ADR 0038, decision 63, `docs/ci.md`).
  - The workflows are prepared to use fewer minutes when CI returns. When the user says GitHub has reset: re-enable, run, fix the three Playwright failures of 21 Nov so they don't depend on timing or machine speed, and confirm green.
- **23 Nov 2026 (Phase 4 proposed):**
  - Phase 4 (cmi5 and xAPI) starts now. The proposal (`docs/proposals/phase-4.md`), ADR 0039 (Proposed, decision 64) and a one-page guide for our Moodle team are written. Nothing is built until the user answers; the first question is which LMS needs it first.
- **23 Nov 2026 (Phase 4 approved):**
  - The user's answers: our Moodle first (4.5 and 5.3 with the cmi5 Launch Link plugin, reported rather than patched if it fails on 5.3) plus CATAPULT; cmi5 as a third Publish choice (decision 65 supersedes 37); no plain xAPI; Standard by default with the default in the client profile, and neither level sends names, emails, typed text, or device or location details; a write-only key per client profile, no relay yet; unsent statements kept per learner and course; Exit course only in cmi5 courses with a return address (decision 27's one exception); activity IDs on the company's domain from internal IDs; the four test tools approved, pinned by digest.
  - Stages 4A to 4E are built in order, with `pnpm verify --fresh` at the end of each.
- **24 Nov 2026 (Phase 4 built):**
  - Stages 4A to 4E are built, each verified with `pnpm verify --fresh`. SCORM's calls are proved unchanged by snapshots taken before the tracking layer.
  - cmi5 as a third Publish choice, with launch, resume, results, Review and Browse, Exit course, and statements queued and retried. Standard or Detailed reporting, with the lists shown at Publish. Scenario slides (schema 17). Detailed tracking to an LRS next to SCORM, with a write-only key per client profile.
  - ADL's cmi5 Content Test Suite and Moodle 4.5 and 5.3 with ADL's cmi5 Launch Link plugin run in Docker, in `pnpm verify` and on version tags in CI (`docs/verification/cmi5.md`). The plugin worked unchanged on both versions. The suite found two real problems in the cmi5 adapter, both fixed with unit tests: an older resume document overwriting a newer one, and the token used after terminated.
  - Phase 4's usability test is `docs/verification/phase-4-usability.md`. Its manual checks (our real Moodle, a client's LRS, the new Arabic) are in Before team rollout and `docs/verification/final-checks.md`.
- **24 Nov 2026 (Phase 4 accepted, follow-ups):**
  - Learner identity said exactly in Publish, the user guide and the Moodle team guide. ADL's Moodle plugin gives the course the Moodle username, with no name or email. Moodle's SCORM player gives the username as the learner ID. Usernames can be email addresses, so client profiles can send pseudonyms to the LRS instead, with Find pseudonyms to match records back (ADR 0039, decision 64).
  - A held fail reaches the LMS before terminated when the learner closes the window or tab.
  - The LRS option also sends copies of completion, pass or fail and score, marked as copies; the LMS keeps the record.
  - CATAPULT's test images install with npm ci from lockfiles made once and committed, so they are fully reproducible.
  - While CI is paused, the pre-push hook also runs Playwright in Chromium when a push changes player or app code (ADR 0038, decision 63).
- **26 Nov 2026 (after the Storyline comparison):**
  - `docs/storyline-comparison.md` accepted. Haoua never generates audio, written down as ADR 0040 and decision 66, so text-to-speech is left out on purpose. PowerPoint import is missing and not planned, since we work from Word scripts.
  - Release 0.4.0 carries Phase 4 and its follow-ups. `docs/verification/final-checks.md` now names 0.4.0, with Phase 4's checks folded into its sittings.
  - Phase 5 proposed from the comparison, in the user's order: everyday editing, then quizzes (banks, attempt and time limits), then new question types (`docs/proposals/phase-5.md`, ADR 0041 and decision 67, Proposed). Nothing is built until the user answers.
- **26 Nov 2026 (release 0.4.0):**
  - Built and tagged v0.4.0 (from 8cbf19f) after `pnpm verify --fresh` passed every step. The installer is 7.7 MB. First launch 1.73 to 1.76 s (2.67 s straight after the build), later launches 1.14 to 1.28 s.
- **29 Nov 2026 (Phase 5 approved):**
  - The user's answers:
    - groups show, hide and animate as one;
    - an animation painter with the format painter;
    - the script found, never replaced;
    - banks in a tab beside the slide list;
    - a quiz's clock stops while the course is closed and resumes with the time left;
    - "Let learners ask for more time" on by default;
    - all or nothing for the new types;
    - matching dragged or by drop-downs, per question;
    - questions only from the Word script;
    - typed answers to the LMS only (decision 64 extended);
    - a table object.
  - Built in order: hyperlinks, find and replace, the rest of 5A, then 5B and 5C. The Phase 5 usability tasks go into `docs/verification/final-checks.md`.
- **30 Nov 2026 (Phase 5 built):**
  - 5A, 5B and 5C built in that order; stages 5A and 5B passed `pnpm verify --fresh`.
  - The user chose where "the accessibility statement says why" lives (ADR 0042, decision 68): an Accessibility item at the end of every course's menu, a second exception to decision 27.
  - Drag and drop is built from words, items and places, rather than slide objects the author picks, so a Word script can carry it (answer 9); recorded in ADR 0041's "As built".
  - A cmi5 fail is sent at once when no try is left, also in a course without Try again; recorded in ADR 0041's "As built".
- **30 Nov 2026 (Phase 5 accepted; follow-ups before release 0.5.0):**
  - Decision 27's new wording confirmed by the user.
  - Follow-ups, before anything else: Phase 5's quizzes in the Moodle harness and ADL's cmi5 suite; a quiz fingerprint in the resume data; the 4,096-character budget with typed text dropped first; the statement says "designed to meet" until the WCAG review, with a contact from a company detail; pictures on drag and drop items and places; one page of every Arabic player label with screenshots. Then `pnpm verify --fresh` and release 0.5.0.
  - Release 0.5.0 carries Phase 5 and its follow-ups. `docs/verification/final-checks.md` now names 0.5.0, with Phase 5's checks folded into sittings 2, 5 and 6; sitting 2 grows to about 4.5 hours, in two or three parts.
- **1 Dec 2026 (release 0.5.0):**
  - The follow-ups done. Moodle's harness found a sequence bug, fixed before the release: an item moved more than one place from the keyboard was put down after the first step.
  - Built and tagged v0.5.0 (from 2f23952) after `pnpm verify --fresh` passed every step. The installer is 7.7 MB. First launch 1.26 to 1.32 s (3.10 s straight after the build), later launches 0.95 to 0.98 s.
- **1 Dec 2026 (CI back):**
  - GitHub has reset. Before the workflows were turned back on, the user moved the Windows job off pushes: pushes run only the Linux jobs, and Windows joins the tag, weekly and on-demand runs (ADR 0038 amended, decision 63). `docs/ci.md` counts Windows minutes at the rate they use the free allowance: about 800 of 2,000 a month.
  - Turned back on: the whole set ran green by hand once the three Playwright failures of 21 Nov, and a fourth found on 1 Dec, waited for what they test instead of a fixed time. Measured, a month is about 500 of the 2,000.
  - Both local rules kept for good (user): the pre-push hook's Chromium Playwright run for player or app changes, and `pnpm verify --fresh` at the end of each stage and before any release. CLAUDE.md, the hook and its script no longer say "while CI is paused" (ADR 0038's amendment, decision 63).
- **1 Dec 2026 (Arabic labels reviewed):**
  - The native speaker approved 54 of the 63 rows of `docs/verification/arabic-labels.html` and changed nine: الوصول for Accessibility, المحتوى الرقمي for web content, Space written as Space, and minutes by Arabic number rules. The player's own native-speaker items are ticked; the script template's first page, the policy template's instruction text, the Review quiz button and the writers' guide's sentences stay open.
  - Minutes in words by Intl.PluralRules, in the course's digits, also fixing the English "1 minutes"; the approved text is kept, and `pnpm labels:arabic` lists only labels not approved yet (ADR 0043, decision 69).
- **1 Dec 2026 (real scripts):**
  - Proposed `docs/proposals/real-script-workflow.md`: our writers don't use markers, and the studio records before Haoua sees the script.
  - Approved the same day with the user's answers (ADR 0044, decision 70). Stage AD builds it. Answer 9 of Phase 5 (ADR 0041) and decision 41 are amended: a question's words come only from the script, by the importer, the Script tab or an outline, every word verbatim.
  - Stage AD built and pushed in seven commits, one per item; `pnpm verify --fresh` passed every step (unit 967, Rust 183, Playwright 597, real app 12, cmi5 5, Moodle 32 in each version).
- **2 Dec 2026 (stage AD accepted; release 0.6.0):**
  - Stage AD accepted by the user. Its five usability tasks are in `docs/verification/final-checks.md`, sitting 10.
  - Release 0.6.0 carries stage AD and the Arabic label changes of 1 Dec. `final-checks.md` now names 0.6.0.
  - Built and tagged v0.6.0 (from 8d7c32f) after `pnpm verify --fresh` passed every step. The installer is 7.7 MB. First launch 1.06 to 1.20 s (3.04 s straight after the build), later launches 0.77 to 0.97 s.
- **7 Dec 2026 (scenario video slides):**
  - The user asked for the scripts' "Interactive scenario" slide to import as a video slide (ADR 0045, decision 71). Stage AE builds it. Our three scripts each have one, which the importer had made the scenario template.
  - Stage AE built and pushed; `pnpm verify --fresh` passed every step (unit 974, Rust 184, Playwright 598, real app 12, cmi5 5, Moodle 32 in each version). On the way, the cmi5 harness's wait for its suite got a time limit: it had let Node exit before the tests three times.
- **8 Dec 2026 (stage AE accepted; release 0.7.0):**
  - Stage AE accepted with Claude's four choices. Three timing tests that failed once each in `pnpm verify` now wait for what they check, as does the preview tests' first load; the stage measures its area as it mounts.
  - Video captions can be timed by hand (Edit…, Start here and End here, each caption played on its own) and exported as .srt for the video team.
  - Release 0.7.0 carries stage AE and these. `final-checks.md` now names 0.7.0, with the caption timing in sitting 4.
  - Built and tagged v0.7.0 (from d3a7725, after the quiz-clock test's pause was fixed) once `pnpm verify --fresh` passed every step. The installer is 7.7 MB. First launch 2.30 to 2.48 s (5.01 s straight after the build), later launches 1.70 to 1.83 s, with the processor busy with another program.
- **8 Dec 2026 (importing the audio we have):**
  - Our audio comes before the course and is named loosely, by slide and language. The user made importing it the main path, the recording list an option (ADR 0046, decision 72; decision 70 amended). Stage AF builds it.
  - Stage AF built and pushed; `pnpm verify --fresh` passed every step at the first run (unit 983, Rust 186, Playwright 600, real app 12, cmi5 5, Moodle 32 in each version).
- **9 Dec 2026 (stage AF accepted; release 0.8.0):**
  - Stage AF accepted with Claude's choices. One gap closed: in the review table a file can go to one of its slide's layers (a reveal), and that choice is remembered like other corrections (ADR 0046 amended).
  - Release 0.8.0 carries stage AF and the layers. `final-checks.md` now names 0.8.0.
  - Built and tagged v0.8.0 (from 1b20a1b) once `pnpm verify --fresh` passed every step (unit 984, Rust 186, Playwright 601, real app 12, cmi5 5, Moodle 32 in each version), after a damaged Rust cache in the verify folder was deleted. The installer is 7.7 MB. First launch 1.49 to 1.58 s, later launches 1.06 to 1.18 s, the same as 0.7.0 measured alongside it.
- **10 Dec 2026 (Session 3 findings on 0.8.0):**
  - The user's first Session 3 findings: nine, on importing audio, adding audio by hand and the editor's layout (ADR 0047, decision 73; ADR 0046 and decision 72 amended). Stage AG builds them. Releases stay 0.8.x until Session 3 is finished.
  - Release 0.8.1 carries stage AG. `final-checks.md` now names 0.8.1.
  - Built and tagged v0.8.1 (from f488d6b) once `pnpm verify --fresh` passed every step (unit 988, Rust 186, Playwright 611, real app 12, cmi5 5, Moodle 32 in each version). The installer is 7.7 MB. It opens as quickly as 0.8.0, measured side by side.
- **11 Dec 2026 (more Session 3 findings, on 0.8.1):**
  - Nine more findings: the outline review saying what it won't build, assistants changing what the author asks for with every change approved in the review (decision 41 amended), the AI guide's question section, full questions in the exported outline, choice labels, the Arabic course title from a script, the language choice slide in the outline, the Moodle time-limit test, and Copy buttons (ADR 0048, decision 74). Stage AH builds them, for release 0.8.2.
  - Release 0.8.2 carries stage AH. `final-checks.md` now names 0.8.2.
  - Built and tagged v0.8.2 (from d3742bf) once `pnpm verify --fresh` passed every step (unit 1002, Rust 187, Playwright 612, real app 12, cmi5 5, Moodle 32 in each version), at the third run: the first two each lost one Playwright test to a network error at a page's first load. The installer is 7.7 MB. It opens as quickly as 0.8.1, measured side by side.
- **12 Dec 2026 (0.8.2 accepted; Session 3 AI tests):**
  - 0.8.2 accepted, with "remove": true for removals and the order rule. The pre-push hook now checks exactly what is pushed and runs everything CI's push job runs (ADR 0038 amended).
  - ERR_NO_BUFFER_SPACE: Windows ran out of ephemeral ports at times (System log, Tcpip 4231 and 4266); our tests hold under a thousand sockets, so something else takes them. The user widens the port range; `pnpm verify` and the hook now name what holds the ports when it happens.
  - Five findings from the AI tests: edits lost to lenient matching, double titles, text that doesn't fit its layout, the guide's capacity and points, and plurals (ADR 0049, decision 75). Stage AI, for release 0.8.3.
  - Release 0.8.3 carries stage AI. `final-checks.md` now names 0.8.3.
  - Built and tagged v0.8.3 (from 72af5a9) once `pnpm verify --fresh` passed every step at the first run (unit 1019, Rust 188, Playwright 613, real app 12, cmi5 5, Moodle 32 in each version); no port shortage. The installer is 7.7 MB. It opens as quickly as 0.8.2, measured side by side.
  - Eight findings from the AI tests on 0.8.3 (ADR 0050, decision 76): slide titles in step with the title on the slide, approvals counted once, a question without a right answer in parts, one point size per layer, the course title's "&" (typed, not added), an export that matches the slides, placeholders without a frame, and a starter set of illustrations of our own. Stage AJ, for release 0.8.4, stopping after the first six illustrations for the user's look.
  - The first six approved in style, with rules for the set: very simple, no hands, head-and-shoulders people with devices beside them, Gulf office dress among them. The two with hands redrawn and the other ten made; the Arabic alt text in the label review; New project offers to open a project of the same name or a free name. Then release 0.8.4.
  - Release 0.8.4 carries stage AJ. `final-checks.md` now names 0.8.4.
  - Built and tagged v0.8.4 (from 6d40a00) once `pnpm verify --fresh` passed every step (unit 1028, Rust 189, Playwright 613, real app 12, cmi5 5, Moodle 32 in each version). The installer is 7.7 MB. It opens as quickly as 0.8.3, measured side by side.
- **13 Dec 2026:** no people in any illustration, and red only for warnings (user; ADR 0050 and decisions 44 and 76 amended). The three with people redrawn with devices only, the two sparkles removed, other non-warning red moved to the main colours; the spec, the importer, the Arabic labels page and the preview page updated. For the next release.
  - Release 0.8.5 carries it (user, 13 Dec). `final-checks.md` now names 0.8.5.
  - Built and tagged v0.8.5 (from 3251c84) once `pnpm verify --fresh` passed every step (unit 1028, Rust 189, Playwright 613, real app 12, cmi5 5, Moodle 32 in each version). The installer is 7.7 MB. It opens as quickly as 0.8.4, measured side by side.
- **13 Dec 2026 (after 0.8.5):** more Session 3 findings (ADR 0051, decision 77): the app started only by the test harness, AI fix rounds kept on the course's script, unknown names with suggestions, reveal buttons not repeated as points, a different illustration on every slide. Stage AK, for release 0.8.6.
  - Release 0.8.6 carries stage AK. `final-checks.md` now names 0.8.6.
  - Built and tagged v0.8.6 (from 32deeb2) once `pnpm verify --fresh` passed every step (unit 1032, Rust 190, Playwright 613, real app 12, cmi5 5, Moodle 32 in each version). The cmi5 harness's ports moved below Windows' dynamic range on the way. The installer is 7.8 MB. It opens as quickly as 0.8.5, measured side by side.
- **14 Dec 2026:** the v0.8.6 tag's CI passed; CI's Windows job now runs Playwright under the port watcher, which counts sockets by state and by the port they talk to. The tests leave no connections open, only up to about 700 closed ones waiting (TIME_WAIT), about 4% of Windows' dynamic ports.
- **14 Dec 2026 (after 0.8.6):** Session 3 findings (ADR 0052, decision 78): words not spacing in the changed-script warning, ordinary spaces from the script, marks snapped to pauses (FFmpeg build 3 adds silencedetect), version words in audio file names, and cutting recordings on the timeline. Stage AL, for release 0.8.7.
  - Release 0.8.7 carries stage AL. `final-checks.md` now names 0.8.7.
  - Built and tagged v0.8.7 (from 8da2e7b) once `pnpm verify --fresh` passed every step (unit 1048, Rust 193, Playwright 616, real app 12, cmi5 5, Moodle 32 in each version). FFmpeg build 3 adds silencedetect. The installer is 7.8 MB. It opens as quickly as 0.8.6, measured side by side.
- **15 Dec 2026:** S and Ctrl+B split the selected recording on the timeline. More languages proposed (`docs/proposals/more-languages.md`, ADR 0053, Proposed): not built until the user answers.
- **15 Dec 2026 (later):** the user's answers: dialects only for now, built as stage AM before the rest of Session 3, for the next 0.8.x patch. Full new languages stay proposed.
  - Stage AM built and verified (`pnpm verify --fresh`, 18 Dec: unit 1067, Rust 194, Playwright 619, real app 12, cmi5 5, Moodle 32 in each version). Not released yet.
- **18 Dec 2026:** before releasing stage AM, three fixes as stage AN: the timeline takes the keyboard on any click; a course with a dialect checked in 0.8.7 through a harness for kept release builds (`pnpm test:older`); dialect columns in the Translations Excel file. Then release 0.8.8.
  - Release 0.8.8 carries stages AM and AN. `final-checks.md` now names 0.8.8.
  - Built and tagged v0.8.8 (from 5415ecf) once `pnpm verify --fresh` passed every step (unit 1073, Rust 194, Playwright 621, real app 12, cmi5 5, Moodle 32 in each version). The installer is 7.8 MB. It opens as quickly as 0.8.7, measured side by side.
- **18 Dec 2026 (after 0.8.8):** failed tests' details kept for 14 days in `e2e/.output/failures/<day>/`, so a flaky failure can be diagnosed after the next run; no release.
- **22 Dec 2026:** full languages asked (ADR 0053 accepted for them): any language with its own words and recordings, never falling back to another language's; English or Arabic player labels; layout by direction, text sized per language; any number of languages per package; fonts checked for every letter, a font file per language, no new fonts until the user decides. The user's answers: the bar's language button is a menu with three or more languages; adding a language adds a button to the language choice slide, in the author's style, wrapping onto a new row; a one-language package skips the language choice slide and hides the button. Stage AO, for 0.8.9, not released until the user says.
- **23 Dec 2026:** stage AO built as version 0.8.9, not released. ADR 0053 accepted for full languages and rows 7, 9, 10, 18, 24, 25, 27, 31, 38, 41, 42, 45, 59, 64, 65, 69, 72 and 79 amended. `pnpm test:older` now defaults to 0.8.8, but 0.8.8 can't be reached by the harness on this machine (WebView2 159), and `pnpm verify --fresh` needs Docker Desktop, not installed here: both wait for the user.
- **23 Dec 2026 (stage AP):** before releasing 0.8.9, the user asked for videos and captions in every language, the slide list counting every language, Noto fonts for added languages, `pnpm verify` without Docker here (its Docker steps marked skipped) with CI's cmi5 and Moodle jobs on the release commit, 0.8.8's own course code checked from its tag, and the release notes on one-language packages. Then release 0.8.9.
- **23 Dec 2026 (stage AP, fonts):** the dependency table’s fonts row adds 16 Noto families from the official notofonts releases, approved by the user that day (ADR 0054, decision 80). No new package: the WOFF2 conversion is a script of Haoua’s own with Node’s Brotli.
- **23 Dec 2026 (stage AP done):** 0.8.9 released, tagged v0.8.9 at 9a7d847, with stages AO and AP. `pnpm verify --fresh` ran without Docker here; CI ran cmi5 and Moodle on the same commit.
- **23 Dec 2026 (after 0.8.9):** three follow-ups, no release: the Moodle admin login failure's cause found and fixed; each language's name in its own fonts on the choice slide and in the bar, with the letters check counting choice slides again (ADR 0055, decision 81, decision 80 amended); verify, CI and the pre-push hook fail when a test runner finds fewer test files than the repo has.
- **23 Dec 2026 (after 0.8.9, second round):** three more follow-ups, no release: fallback fonts on every slide from the fonts each package carries, which are now only its languages' (ADR 0056, decision 82; in `docs/releases/next.md`); the language choice slide's English and Arabic buttons show their names in an added language and are never missing in it (ADR 0057, decision 83); `vitest run --project scripts` and path filters work from a terminal in `c:\…`.
- **23 Dec 2026 (after 0.8.9, third round):** two more follow-ups, no release: player labels and messages only in the package's label languages, which also bring their course fonts (ADR 0058, decision 84); the language choice slide's title shows a line per language in every language, an added language's asked for once (ADR 0059, decision 85). In `docs/releases/next.md`.
- **24 Dec 2026:** stage AQ added, custom fonts like Storyline; `brotli` approved as a direct dependency of `crates/packager`; any font may be used, with no licence checks or reminders (user). The added language's Choose a font file… button becomes Add a font file… in its font menu.
- **24 Dec 2026 (stage AQ done):** stage AQ pushed. Then, before releasing 0.8.10: a package carries only the faces its text is drawn in, and Publish names fonts that add more than 5 MB, each with its size, without blocking (user; ADR 0060 and decision 86 amended). Then release 0.8.10 with stage AQ and the follow-ups since 0.8.9, after `pnpm verify --fresh` (Docker Desktop is now installed here) and CI's cmi5 and Moodle jobs on the same commit.
  - The language choice slide in six languages (English, Arabic, Urdu, Hindi, French, Chinese), tested in the editor and in the player in three browsers, started in English and Arabic: the title's lines shrink evenly when they can't fit, never below 24 px (user; ADR 0059 and decision 85 amended).
  - Release 0.8.10 carries stage AQ, the follow-ups since 0.8.9 and the six-language title. `final-checks.md` now names 0.8.10, and `pnpm test:older` and `pnpm test:older-code` default to 0.8.9.
- **24 Dec 2026 (0.8.10 released):** tagged v0.8.10 at db56876, with stage AQ, the follow-ups since 0.8.9 and the six-language title. `pnpm verify --fresh` ran without Docker Desktop running; CI ran cmi5 and Moodle on the same commit (run 51555989256). The installer is 11.7 MB. It opens as quickly as 0.8.9, measured side by side.
- **24 Dec 2026 (after 0.8.10):** custom fonts added to `pnpm test:older`, with a client profile and its brand font. 0.8.9 keeps a course's fonts but draws them in Segoe UI, and saves a client profile without its brand font. The 0.8.10 release notes and ADR 0060 are corrected. From now on, release notes state only what's been tested; anything else is marked "not tested" (user). No release.
- **24 Dec 2026 (before 0.8.11):** a profile's lost brand font is named, with Pick it again or Add a font file…; every file Haoua saves besides the course keeps the fields it doesn't know (user; ADR 0061, decision 87, decision 86 amended). The toolbar test's whole-paragraph bold can't happen to an author: no editor change. Then release 0.8.11 with the same steps as 0.8.10.
- **24 Dec 2026 (0.8.11 released):** tagged v0.8.11 at 5e1f925. The full Playwright suite passed in all three browsers. `pnpm verify --fresh` ran without Docker Desktop running; CI ran cmi5 and Moodle on the same commit (run 51634163968). `pnpm test:older` passed against 0.8.10 and 0.8.9, and both drop a field and a file a newer Haoua wrote in a client profile. The installer is 11.8 MB. It opens as quickly as 0.8.10, measured side by side.
- **26 Dec 2026 (before 0.8.12):** one Add language form, with Based on in place of dialects (user; ADR 0062, decision 88, decision 79 amended; the course file is unchanged), and short text everywhere in the editor, with the rest behind an ⓘ (user; ADR 0063, decision 89, `docs/guides/ui-writing.md`). The player's own words are unchanged.
- **26 Dec 2026 (0.8.12 released):** tagged v0.8.12 at 5ac5dd1. The full Playwright suite passed in all three browsers. `pnpm verify --fresh` ran without Docker Desktop running; CI ran cmi5 and Moodle on the same commit (run 51951450563). `pnpm test:older` and `pnpm test:older-code` passed against 0.8.11. The installer is 11.8 MB. It opens as quickly as 0.8.11, measured side by side.
- **26 Dec 2026 (after 0.8.12):** one copy of Haoua per profile folder, so the real-app tests run while the user's Haoua is open (user; ADR 0064, decision 90). `tauri-plugin-single-instance` is gone. No release.
