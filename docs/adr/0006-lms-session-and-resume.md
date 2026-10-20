# 0006. LMS session, resume data and exit

Date: 2026-10-16
Status: Decided (17 Oct 2026; exit policy changed 20 Oct 2026 after the local Moodle runs)

## Context

Every current course publishes SCORM 2004 4th edition with Passed/Failed reporting (decision 1). Learners leave and come back, switch language, fail and retry. LMSs differ in what they do on relaunch, depending on `cmi.exit`: some keep the attempt open, some start a new one. Stage D built the SCORM 2004 path for the checkpoint. Stage H adds SCORM 1.2 and the 4096-character budget test, and extends this ADR.

## Decision

**Adapters.** The player talks to an `LmsAdapter` (mock, SCORM 2004; SCORM 1.2 in stage H). One player bundle holds them all, and the package's `index.html` picks one. With no LMS found, the course still plays and says that progress won't be saved.

**Start.** `Initialize`, then read `cmi.entry` and the learner's language preference. A new attempt is marked `incomplete`. A resumed one restores the saved state, asking first if the course has the resume prompt.

**Starting language** (20 Oct 2026, the user's order):
1. A resumed attempt continues in the language the learner last used.
2. Otherwise, the LMS's learner preference (`cmi.learner_preference.language`, or `cmi.student_preference.language` in SCORM 1.2).
3. If that is empty, the `lang` of the top-most page above the course that it may read (same origin). The course's own page never counts, as its `lang` comes from the package template. Reading another origin's page throws; the search stops there, quietly, so LMSs on another origin are unaffected. Moodle needs this: it doesn't pass the profile language, but its own page carries it.
4. Otherwise, the course default.

**Resume data.** `cmi.suspend_data` is `H1` followed by versioned JSON with short keys, compressed with lz-string to URI-safe ASCII. It holds the language, current slide, visited slides, open layers, variables and quiz state. Reading tolerates a republished course: slides, layers and variables that no longer exist are dropped. Unreadable data or an unknown prefix starts fresh.

**Saving.** Resume data is written whenever it changes. The player commits on every slide change, after each answer, after the results, and when the page is hidden. It terminates exactly once, when the page goes away; later calls are ignored.

**Interactions.** One record per submitted answer, always appended at `cmi.interactions._count`, never overwritten: a retry adds a new record, so the LMS keeps the failed try and the later pass. The ID is the question's reporting ID, the learner response is the choice's reporting ID, and the description is the question in the learner's language, prefixed `{lang=ar}` or `{lang=en}` and cut to 250 characters.

**Results.** On the result slide: the score (raw, min 0, max 100, scaled), `completion_status` completed, and `success_status` passed or failed.

**Never lower what the LMS holds** (20 Oct 2026, the user's rule, after the local Moodle harness found the bug):
- At `Initialize` the player reads what the attempt already holds: completion, success and score (`cmi.completion_status`, `cmi.success_status`, `cmi.score.raw`; `cmi.core.lesson_status` and `cmi.core.score.raw` in SCORM 1.2).
- An attempt held as completed is not marked `incomplete` again.
- A passed learner stays passed and completed. If they retake the quiz and do worse, they see this try's result, but the LMS keeps the pass.
- The score reported is the best one: never lower than the score held or one reported earlier in the session.
- A failed attempt can still rise to passed.
- Why: Moodle with "Force new attempt: No" reopens the same attempt after a pass. The player started afresh and reported "incomplete" over Moodle's "completed". SCORM Cloud starts a new attempt instead, which hid it.

**Exit policy** (changed 20 Oct 2026, the user's decision):
- `cmi.exit` (`cmi.core.exit` in SCORM 1.2) is always `suspend`. It is set at `Initialize` and again at `Terminate`.
- That includes after a pass. Until 20 Oct the exit was `normal` once the learner had passed.
- After a fail, the learner comes back to the result slide with Try again, and the LMS keeps the failed status until a later pass.
- After a pass, the LMS hands the same attempt back, with its status, score and resume data. The player keeps the pass (above) and offers to resume where the learner left off.

**Why the change** (local Moodle 4.5 and 5.3, `pnpm test:moodle`, 20 Oct):
- With "Force new attempt: No", Moodle reopens the same attempt after a pass.
- After a `normal` exit, Moodle follows SCORM 2004 (RTE 4.2.8, `get_scorm_default` in `mod/scorm/datamodels/scorm_13lib.php`): the relaunch gets a blank data model. `cmi.completion_status` reads `unknown` and `cmi.success_status` reads `unknown`, so the course can't see the pass it already reported. It marked the attempt `incomplete` again.
- After a `suspend` exit, Moodle hands back the stored data, so the never-lower rule can work.
- SCORM 1.2 was never affected: Moodle hands its data back either way.

## Consequences

- SCORM Cloud (16 Oct): after a pass, a relaunch still shows completed and passed.
- Local Moodle 4.5 and 5.3 (`pnpm test:moodle`) check a relaunch after a pass with "Force new attempt" set to No and to "When previous attempt completed, passed or failed", for both standards.
- Every attempt stays open in the LMS's eyes. The learner gets a new attempt only when the LMS's own settings start one (for example Moodle's "Force new attempt").
- A learner who failed can't start a clean attempt from the course. Only the LMS can offer a new attempt.
- Interaction records grow with each retry. SCORM 2004 requires LMSs to keep at least 250, far more than 15 questions with a few retries.
- Tested in a real browser against scorm-again (`e2e/lms/scorm2004.spec.ts`): pass, fail, retry, resume, start over, the language switch, and no requests outside the LMS.
