# Decisions

Haoua Studio design decisions, as of 14 Oct 2026.

This file is the source of truth for design decisions. **Decided** rows are final. **Proposed** rows are the working default: build to them unless told otherwise. Record any new decision as a short ADR in `docs/adr/` (context, decision, consequences) and add a one-line row here.

| # | Decision | Choice | Why | Status |
| --- | --- | --- | --- | --- |
| 1 | Target LMS and export standard | SCORM 2004 4th edition with Passed/Failed reporting first; SCORM 1.2 second | All 5 current courses publish this way. The LMS name is still needed for testing | Decided |
| 2 | Team operating systems | Windows 10/11 only | One webview (WebView2) to support. Exported courses are still tested in Safari and on phones, since learners use them | Decided |
| 3 | UI framework for the editor | React + TypeScript | Mature TipTap and y-prosemirror bindings; largest ecosystem for canvas editors | Proposed |
| 4 | Basic quiz in Phase 1 | Multiple choice, true/false and a result slide in Phase 1 | The first milestone requires a quiz | Proposed |
| 5 | Arabic slide layout | Shared layout with optional per-language geometry overrides, plus a one-click "mirror for Arabic" command | Pure auto-mirroring breaks on images, diagrams and different text lengths | Proposed |
| 6 | Project format on disk | A folder holding one `Course.haoua` file (double-click to open), per-device update logs, snapshots and assets. "Export as single file" makes a zipped `.haouapkg` for email and backup | Folders sync safely through OneDrive; a single file has two writers. Windows won't open a folder in an app on double-click, so the `.haoua` file is the entry point | Proposed |
| 7 | Starting language and switching | Start in the LMS learner-preference language if set, else the course default; switch any time, progress kept, choice saved for resume | Matches how bilingual learners actually use courses | Proposed |
| 8 | Scoring across languages | One score and one completion per learner, whatever language they used | One package, one LMS record | Proposed |
| 9 | Default numerals | Western digits for both languages; Arabic-Indic as a per-course option | Western digits are the common default in UAE material | Proposed |
| 10 | Fonts | Tajawal for Arabic; Raleway and Montserrat for Latin | All OFL and already the most used fonts in the current courses. Fonts ship inside every exported package | Decided |
| 11 | Player sizing | Fixed 1280x720 stage scaled to fit, no responsive reflow | Matches all 5 current courses. Responsive layouts multiply design work for every slide in two languages | Proposed |
| 12 | Editor UI language | English only for now, with all strings externalized so Arabic can be added later | Keeps Phase 1 small without blocking an Arabic editor | Proposed |
| 13 | Update-log compaction | Each device compacts only its own logs; snapshots named by content hash; ADR before Phase 1 ends | Prevents two devices overwriting each other in a synced folder | Proposed |
| 14 | Licensing | Deferred; private repo; player kept as a separate package | Keeps any later license choice cheap | Decided |
| 15 | Product name and project file name | Haoua Studio (short name Haoua). Projects open from a `.haoua` file inside the project folder; single-file exports are `.haouapkg`; Windows app ID `com.elhaoua.studio` | Needed for app ID, installer and file associations | Decided |
| 16 | Replace JavaScript with built-ins | Background music track with a mute toggle in the player, and a course expiry date setting. No general JavaScript action until Phase 4 | Those are the only two things the 23 JavaScript triggers in the current courses do | Proposed |
| 17 | Phase changes from the course inventory | Basic layers in Phase 1; animations, motion paths, scrolling panels, transitions and quiz review in Phase 2 | Used in all 5 current courses, often hundreds of times each | Proposed |
| 18 | Arabic player labels | Ship Arabic and English player labels built in, editable per course | All 5 current courses show English labels to Arabic learners | Proposed |
| 19 | Usability as the top priority | Usability rules in the kickoff prompt, a usability test with 2 to 3 teammates at the end of every phase, and a timed rebuild of one real course against Storyline at the first milestone | The team switching from Storyline is the measure of success | Proposed |
| 20 | Built for security awareness | Ship a starter course template matching the current course structure, plus slide templates for the most used patterns | Security awareness is all the team builds, and all 5 courses share one structure | Proposed |
| 21 | Editor UI components | shadcn/ui (built on Radix) with Tailwind | Accessible, keyboard-friendly, consistent components out of the box, with right-to-left support | Proposed |
| 22 | Repo layout and package boundaries | pnpm + Cargo monorepo: editor, course-format, schema, player, lms, store, packager. See [ADR 0001](adr/0001-repo-layout.md) | Keeps Yjs out of the player and keeps file IO testable without Tauri | Decided |
| 23 | Editor security | Strict CSP, app commands deny-by-default with explicit grants, every file path resolved inside the project folder, navigation locked to the app. See [ADR 0002](adr/0002-tauri-security.md) | Imported course content must never reach file access | Decided |
| 24 | Course document model | Y.Map by ID plus order arrays repaired on read; per-language rich text, strings, geometry and media variants (`{base, en?, ar?}`, reused by Phase 3 media); Storyline-style default triggers and ASCII reporting IDs. See [ADR 0003](adr/0003-course-document-model.md) | Translator and author can edit the same slide at once; Arabic media never silently falls back unnoticed | Decided |
| 25 | Versioning and course.json | `schemaVersion` (doc, migrated in one transaction that converges across devices) and `formatVersion` (course.json, refused by older players); course.json is plain with arrays in order, `{en, ar}` strings and a TipTap-shaped rich-text AST. See [ADR 0004](adr/0004-versioning-and-course-json.md) | Editor model can change freely while published courses keep playing | Decided |
