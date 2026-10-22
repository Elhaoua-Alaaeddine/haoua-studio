# Milestone 1 sign-off

The first milestone is Phase 0 and Phase 1: a synthetic bilingual course authored in Haoua Studio, published as SCORM, and verified in both languages. On 22 Oct the user decided to sign it off on SCORM Cloud and local Moodle 4.5 and 5.3, because our real LMS can't be reached yet. The checks that need our LMS, colleagues or a second machine are in the checklist's "Before team rollout" section.

## What has been verified, and where

| Check | Where | Result |
| --- | --- | --- |
| The sample package plays, scores and reports in both languages: pass, fail and Try again, resume, the language switch, interactions | SCORM Cloud, by the user, 16 and 20 Oct | Passed (`scorm-checkpoint.md`) |
| Checkpoint scenarios 1 to 7, relaunch after a pass in both "Force new attempt" modes, SCORM 2004 and SCORM 1.2 | Local Moodle 4.5 and 5.3 (`pnpm test:moodle`), 20 to 22 Oct | Passed, 13 of 13 on each version (`moodle.md`) |
| The player and the test LMS in three browser engines, both languages, including RTL screenshots | Playwright: Chromium, Firefox, WebKit (`pnpm e2e`, in CI on every push) | Passing |
| The course fonts load from the package and Arabic letters join | Chromium, Firefox, WebKit, Chrome and Edge (`e2e/player/fonts.spec.ts`); WebView2 in the real app (`pnpm test:app`) | Passing. Safari on an iPhone or Mac is still to check by hand (below) |
| The editor: authoring, both languages, quiz, preview, translation table, templates, publishing | Playwright against the editor (`e2e/editor`), and the real app (`pnpm test:app`) | Passing |
| The preview can't reach the editor's commands | The real app (`pnpm test:app`) | Passing |
| The editor opens in under 3 s | The release build (`node scripts/measure-startup.mjs`) | See the stage I summary for the times |

## What you do before signing off

1. **The Excel round trip** (`translation-table.md`): export, edit in Excel, import. This also decides ADR 0013.
2. **Optional, Safari:** open the sample package's `index.html` from a SCORM Cloud launch on an iPhone or a Mac. Check that the Arabic text is joined, right to left, in Tajawal. Without it, the font checklist item stays open; the milestone doesn't depend on it.
3. **Sign off:** say so, and the checklist's "First milestone signed off" is ticked with the date.

## Audit of the ticked items (22 Oct)

The `.haouapkg` export had been ticked in stage E with no control in the editor. Before the sign-off, every ticked Phase 0 and Phase 1 item was checked: it must be reachable in the editor's UI, or be internal on purpose (a test, a rule, a file format, something that runs by itself).

How:
- every editor feature was traced to its control;
- every app command and every platform method was checked for a caller in the UI;
- every course-model method was checked for a use outside tests.

Found:
- **The single-file export** (decision 6) had no control. Fixed: Project › Export as single file… (22 Oct).
- Nothing else is missing. Text formatting, direction at all three levels, the Arabic layout of an object, alt text, decorative, tab order, every Course settings field (stage, languages, numerals, fonts, pass mark, menu, progress, restricted navigation, resume prompt, player labels, logo), variables with start values, every trigger event and action, quiz options including shuffle, the preview's LMS log and SCORM 1.2 at Publish: each has its control.
- **Internal on purpose:**
  - The day-one fields for timeline start and end and the empty animations list are data-model fields. Their editor comes with the timeline and animation engine in Phase 1.5, stage L.
  - Compaction runs by itself when a project with many updates opens. Crash recovery replays the update logs when a project opens. The device ID is made once.
  - The Phase 0 and 1a items, the schema, migration, convergence, golden-file and harness items are rules, formats and tests.

## Not part of this sign-off

These are in "Before team rollout":
- our real LMS, with an admin's interaction report;
- the usability test with 2 or 3 colleagues (`phase-1-usability.md`);
- the two-machine OneDrive test (`two-machines.md`);
- the timed benchmark against Storyline (the user, 22 Oct: it only means something once Phase 1.5 brings the timeline, animations and voiceovers).
