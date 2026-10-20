# SCORM checkpoint (end of stage D)

A manual check of the first package in SCORM Cloud and in our LMS, before the editor exists. The course is the synthetic "Phishing basics (sample)" from `samples/sample-course.md`, built from code.

## The package

- File: `out/phishing-basics-sample-scorm2004.zip` (SCORM 2004 4th edition, Passed/Failed, pass mark 80%).
- Rebuild it any time with `pnpm package:sample`.
- Automated tests already play this exact package in a test LMS (scorm-again) in Chromium, Firefox and WebKit. This checklist covers what only a real LMS can show: its import, its player frame and its reports.

## Our LMS: local Moodle for now

Our LMS is a customised Moodle 4.5 LTS, moving to 5.3 LTS (decision 36), and it can't be reached for testing yet. Until it can, `pnpm test:moodle` replaces the manual LMS runs below. It runs scenarios 1 to 7 and relaunch after a pass in local copies of Moodle 4.5 and 5.3, reads the results back from Moodle, and saves the report screenshots (`moodle.md`).

"Package passes our LMS" stays unticked: it needs our real LMS or its 5.3 test site, because our customisations aren't in the local copies. SCORM Cloud is still run by hand.

## Run in SCORM Cloud, then in our LMS

Upload the zip as a new course, then launch it once for each scenario. Note anything that looks wrong, with a screenshot.

| # | Scenario | What to look for |
| --- | --- | --- |
| 1 | Launch, choose English, go to the question, pick "Report the email…", Submit, Continue | "Well done, you passed." Then the LMS shows completed, passed, score 100 |
| 2 | Launch, choose العربية, answer correctly | Everything right to left: text, bar (Next on the left), menu opening from the right. Score shows "درجتك: 100%" |
| 3 | Launch, choose English, answer wrongly, then Try again | "You need 80% to pass", then back on the question. Report shows failed until a later pass |
| 4 | Launch, choose العربية, go to slide 3, open the sender tip, close the course. Launch again | Asked in Arabic whether to continue. Continue: same slide, tip still open. Start over: first slide |
| 5 | Switch language with the bar button on any slide | Same slide in the other language; an answered question stays answered |
| 6 | Learner report or interaction report for scenarios 1 and 2 | Question `Q01`, response `Q01_C`, result correct, and the question text readable: English for 1, Arabic for 2 (not `???` or broken letters) |
| 7 | If the LMS lets you set a learner's language to Arabic | The course starts in Arabic |

## Re-test after the fixes (16 Oct)

The first run in SCORM Cloud passed scenarios 1 to 6, with two bugs in the question's feedback. Rebuild with `pnpm package:sample`, upload the new zip as a new version, and run scenarios 1 to 3 again. Also look for:

| What changed | Look for |
| --- | --- |
| Feedback layers stack above the slide | After Submit, the feedback panel, its text and Continue sit fully on top of the choices, in both languages |
| Feedback keeps the learner inside | While it is open, the choices and the bar can't be clicked, and the bar looks dimmed. Tab stays on Continue |
| Neutral selection | A picked choice is blue, not green |
| Answer marks | After Submit, your answer shows ✓ with a green border, or ✗ with a red one. A wrong answer doesn't reveal the right one |
| No-break spaces | "24 hours" and "24 ساعة" never split across two lines |
| Exit policy (ADR 0006) | After a pass, a relaunch keeps completed/passed. After a fail, a relaunch offers to continue, at the result slide |

Scenario 5 changed slightly: the language switch waits while a feedback layer is open, so switch before Submit or after Continue.

## Results

| Where | When | Result |
| --- | --- | --- |
| SCORM Cloud, first package | 16 Oct 2026 | Scenarios 1 to 6 passed, apart from two quiz feedback bugs: the layer under the choices, and a green selection |
| SCORM Cloud, rebuilt package | 20 Oct 2026 | **Passed.** Scenarios 1 to 3 in both languages: the feedback layer on top, the choices locked during feedback, a neutral selection then ✓/✗, and the language switch working during feedback. Scenarios 4 to 6 had passed on 16 Oct. Scenario 7 can't be tested in SCORM Cloud. "Package passes SCORM Cloud in en and ar" is ticked |
| Local Moodle 4.5 and 5.3 (`pnpm test:moodle`) | 20 Oct 2026 | Scenarios 1 to 7 pass. One bug found (relaunch after a pass lowers completed to incomplete), fixed in stage H; see `moodle.md` |
| Our LMS | not yet | Needs the real LMS or its 5.3 test site |

## What to send back

- The LMS name and version (Phase 0 item).
- For each scenario: OK, or what happened, with screenshots of anything odd.
- Screenshots of the interaction report from scenario 6, in both SCORM Cloud and our LMS.
- How the LMS shows Arabic interactions from today's Storyline export, if you checked that (Phase 0 item), so we can compare.

## Known limits at this point

- SCORM 2004 only; SCORM 1.2 comes in stage H.
- The ADL schema files (`.xsd`) are not in the package. If SCORM Cloud or our LMS complains about them, that tells us we need them.
- No editor yet: the course comes from code (`packages/schema/src/sample.ts`).
