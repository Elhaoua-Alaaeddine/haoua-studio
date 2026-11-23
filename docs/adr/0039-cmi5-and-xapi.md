# 0039. cmi5 and xAPI (Phase 4)

Date: 2026-11-23
Status: Proposed (waiting for the user's answers to `docs/proposals/phase-4.md`)

## Context

Every course publishes SCORM today (decisions 1 and 37). A course needs cmi5 now, and the tracking it allows: quiz answers, scenario choices, slides seen, video progress and time per slide, in both languages. The learners are our clients' employees, so what is reported must be a deliberate choice that can be stated plainly. Moodle needs a plugin, a cmi5 player and an LRS to play cmi5, and many older LMSs play only SCORM.

## Decision (proposed)

**Opt-in.**
- Publish keeps SCORM 1.2 and 2004 unchanged; cmi5 is a third choice under Advanced, and SCORM 2004 stays the default.
- A client profile's LMS standard can be cmi5, which sets the default for that client's new courses.
- Plain xAPI (`tincan.xml`) packages are not added unless the first LMS needs them.

**One tracking layer in the player,** between the slides and the adapters. It reports to SCORM exactly as today, to cmi5 as statements and state, and optionally to an LRS next to SCORM. Courses don't change. `course.json` gains a reporting level and, for cmi5, the window setting.

**cmi5 mapping:**
- the pass mark is `masteryScore`;
- `moveOn` is CompletedAndPassed, sent when the reported result slide is reached;
- AnyWindow or OwnWindow;
- resume data goes in the State API;
- the learner's `languagePreference` starts the course in that language (decision 7);
- Review and Browse send no results;
- what the LMS holds is never lowered: no second completed, no failed after passed, the best score kept.

**Two reporting levels per course,** Standard by default.
- Standard sends what SCORM sends today.
- Detailed adds slides seen with time, scenario choices and video progress.
- Activities are named in English and Arabic, and the learner's language is in every statement.
- Publish shows the list of what each level sends about a learner.

**"Also send detailed tracking to an LRS",** off by default, for SCORM packages too.
- The address and a write-only key come from the client profile.
- The learner is identified by the LMS's learner ID, with no name.
- An unreachable LRS never affects the course or SCORM.

**Reliability:**
- The launch token stays in memory only.
- Statements are queued, batched and retried, each with its own ID.
- On close, the rest and `terminated` are sent with `fetch` `keepalive`.
- Results are sent at once.

**Testing:** a local Docker harness, test-only and each tool approved first:
- the SQL LRS (Apache-2.0);
- ADL's CATAPULT Content Test Suite and cmi5 player (Apache-2.0), with MySQL 8 (GPL-2.0, a test container only);
- Moodle 4.5 and 5.3 with ADL's cmi5 Launch Link plugin.

All in `pnpm verify`, and in CI on version tags.

## Consequences

- Authors for SCORM LMSs see no change, and SCORM output is proved unchanged call by call.
- Decision 37 gains a choice (needs the user's approval). Decision 27 changes only if the user wants an Exit item for cmi5's return address.
- Our Moodle needs a plugin, a player and an LRS before it can play cmi5 (`docs/guides/moodle-cmi5.md`). A client's LMS with built-in cmi5 needs nothing.
- A write-only key in a package can be used to add made-up statements, but not to read any. A relay we host would avoid that, at the cost of running a service that handles learner data.
- Detailed tracking is personal data about client employees: the reporting level is per course, Standard by default, and its list is shown at Publish.
