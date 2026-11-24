# 0039. cmi5 and xAPI (Phase 4)

Date: 2026-11-23
Status: Decided (user, 23 Nov 2026, with the answers to `docs/proposals/phase-4.md`)

## Context

Every course publishes SCORM today. A course needs cmi5 now, and the tracking it allows: quiz answers, scenario choices, slides seen, video progress and time per slide, in both languages. The learners are our clients' employees, so what is reported must be a deliberate choice that can be stated plainly. Our Moodle (4.5, moving to 5.3) needs a plugin, a cmi5 player and an LRS to play cmi5. Many older LMSs play only SCORM.

## Decision

**Opt-in, our Moodle first.**
- Publish keeps SCORM 1.2 and 2004 unchanged; cmi5 is a third choice under Advanced, and SCORM 2004 stays the default (decision 65 supersedes decision 37).
- A client profile's LMS standard can be cmi5, which sets the default for that client's new courses.
- No plain xAPI (`tincan.xml`) packages for now.
- Testing:
  - our Moodle 4.5 and 5.3 with ADL's cmi5 Launch Link plugin;
  - ADL's CATAPULT for conformance, which covers any client LMS that follows cmi5.

  If the plugin doesn't work on 5.3, the user is told; it isn't patched.

**One tracking layer in the player,** between the slides and the adapters.
- It reports to SCORM exactly as today, call for call (a test compares them).
- It reports to cmi5 as statements and state.
- It can also report to an LRS next to SCORM.
- Courses don't change. `course.json` gains a `tracking` section, written at Publish.

**cmi5 mapping:**
- **Pass mark:** the pass mark is `masteryScore` (80% is 0.8). When the LMS overrides it at launch, the player uses the LMS's value to decide pass or fail.
- **Completion:** `moveOn` is CompletedAndPassed when a result slide reports. Completed and passed or failed are sent when that slide is reached, as SCORM reports them. A course with no reported result has `moveOn` Completed and sends completed when the learner reaches its last slide. SCORM courses without a result stay as they are.
- **Window:** AnyWindow by default, or OwnWindow (a course setting, "Opens in a new window").
- **Resume:** resume data goes in the xAPI State API: the same `H1` data as SCORM, with what has been sent (completed, passed, the best score).
- **Language:** the learner's `languagePreference` (cmi5 learner preferences) is the LMS preference of decision 7.
- **Review and Browse:** no completed, passed or failed. Browse leaves the resume data as it was.
- **Never lowered:** no second completed, no failed after passed, the best score kept. A failed learner can try again.
- **Leaving:** "Exit course" appears in the player's menu only in cmi5 courses, and only when the LMS gives a `returnURL`. It sends what is left and `terminated`, then goes to that address. This is decision 27's one exception.

**Reporting levels:** Standard by default, Detailed per course; a client profile sets the default for its courses.
- **Standard:** what SCORM sends today: sessions, completion, pass or fail, score and quiz answers.
- **Detailed adds:** slides seen with the time spent on each, scenario choices and video progress.
- **Never sent, at either level:**
  - names or email addresses;
  - text the learner types;
  - device or location details beyond what cmi5 itself requires.
- **Languages:** every activity is named in English and Arabic (language maps), and every statement records the learner's language.
- **Shown to the author:** Publish shows the list for the level chosen.
- **Scenario slides:** a slide is marked as a scenario by the scenario template and the script import, and the author can mark or unmark one. A click on one of its buttons that opens a layer is a scenario choice.

**Activity IDs:**
- **The domain:** IDs are on the company's own domain, kept as the company detail `TrackingDomain`. A client profile can carry it, and Publish asks for it when it is missing.
- **The parts:** IDs come from internal IDs, never titles: `https://<domain>/xapi/courses/<course ID>`, then `/slides/<slide ID>`, `/questions/<slide ID>` and `/videos/<object ID>`. They don't change when a course is renamed or republished.

**"Also send detailed tracking to an LRS",** off by default, for SCORM packages too.
- **Where it's set:** the client profile holds the LRS address, the LMS's address and a write-only key, one key per profile so a leaked key affects only that client. The course turns it on. A course without a profile can have its own under Advanced.
- **Identity:** the learner is the LMS's learner ID, as an account on the LMS's address. No name is sent.
- **When the LRS can't be reached:** the course carries on, and SCORM tracking is never affected.
- **Unsent statements:**
  - kept in the browser per learner and course, at most 500 and none older than 30 days;
  - deleted once sent;
  - skipped quietly where the browser doesn't allow storage.
- **A relay** that keeps the key out of packages waits until Haoua is sold.

**Reliability:**
- The launch token stays in memory only. A reload asks the learner, in both languages, to open the course again from the LMS.
- Statements are queued, batched and retried with growing waits, each with its own ID.
- Completed, passed and failed are sent at once.
- On close, what's left and `terminated` go out with `fetch` `keepalive`.

**Testing:** a local Docker harness, test-only and never shipped, with images pinned by digest:
- the SQL LRS (Apache-2.0);
- ADL's CATAPULT Content Test Suite and cmi5 player (Apache-2.0), with MySQL 8 (GPL-2.0, a test container only);
- Moodle 4.5 and 5.3 with ADL's cmi5 Launch Link plugin.

All of it is in `pnpm verify`, and in CI on version tags.

As built (stage 4D, `docs/verification/cmi5.md`):
- **CATAPULT's build:** v1.0.8 is built with our own short Dockerfiles on base images pinned by digest. Every npm install is `npm ci` from a lockfile: ADL's for the suite's client, and our own, committed in `scripts/cmi5/catapult`, for the player and the suite's service (ADL's player lockfile is behind its `package.json`, and ADL deletes the service's). The lockfiles were made once in the same images (24 Nov, the user's follow-up), so the test images are fully reproducible.
- **One address:** a proxy of ours (`scripts/cmi5/proxy.mjs`, Node's built-ins only, running in that same node image) puts the player and the suite on one address, `cmi5.localhost`, as ADL's setup does behind a web server.
- **The Moodle plugin:** it worked unchanged on 4.5 and 5.3. Our setup clears its per-request settings cache after saving the token, and sets its "custom account homepage" to the site's address.
- **What the suite found:** two real problems in our adapter, both fixed with unit tests:
  - an older resume document could overwrite a newer one, so a returning learner sent a second completed;
  - the session's token could be used after terminated.

Follow-ups after Phase 4 (user, 24 Nov 2026):
- **A held fail on close:** a learner who fails and then closes the window or tab, without passing or Exit course, still sends the fail before terminated. The player tells the adapter on pagehide that the page is going away. Nothing is waited for then: the resume document, the fail and terminated start at once in keepalive requests, the fail in the same request as terminated and before it. Before, the adapter judged this from the page being hidden. A page that went away while still visible (a closed tab in some browsers, or a link followed in the LMS around the course) waited, and the page was gone before anything was sent. Statements sent earlier go in small batches with keepalive too, so one on its way when the page closes still arrives. Exit course still waits for everything on its way before terminated.
- **Copies of the result in the LRS:** the LRS option also sends completion, pass or fail and score, so a client's LRS holds everything in one place. They are what the LMS was told, at the moment it was told: completed, then passed or failed with the score, about the course activity, named in both languages. Each carries the context category `https://<TrackingDomain>/xapi/categories/lms-copy`, "Copy of the LMS record" in both languages: the LMS stays the record. A cmi5 course with no result sends a copy of completed at its last slide. The copies go through the same separate path as the rest, so a failing LRS still can't affect SCORM (a test compares SCORM's calls with a broken LRS and without one). Visits (cmi5's initialized and terminated) aren't copied, and Publish's list for the LRS now says exactly what it sends.
- **Learner identity, exactly:** Haoua never adds a name or an email address; the identity is the LMS's.
  - In cmi5 the course uses the LMS's actor as given, as the spec requires. ADL's Moodle plugin (commit 9c7d90da) builds it from the Moodle username, as an account on its "custom account homepage". It adds no name, and no email even with "Identify by email" on: that setting only changes how the plugin looks up progress in the LRS.
  - Moodle's SCORM player gives the username as the learner ID (`cmi.core.student_id`, `cmi.learner_id`; the same in 4.5 and 5.3). It also gives the learner's name, which Haoua never sends on.
  - Usernames are often email addresses. The LRS option passes on only the account, even if an LMS's actor carries more.
  - The Moodle harness checks both on 4.5 and 5.3, one learner's username being an email address.
  - Publish, the user guide and the Moodle team guide say this in so many words.
- **Pseudonyms for the LRS, per client profile:** "Send pseudonyms instead of learner IDs", off by default.
  - The LRS gets HMAC-SHA-256 of the learner ID with a secret the profile keeps, as 32 hex characters. The secret is made once at random when the option is first turned on, and kept when it is turned off.
  - The same learner gets the same pseudonym for that client, so their records stay together, and the LRS can't tell who it is.
  - Matching back takes the profile: its "Find pseudonyms" works out the pseudonyms for a list of learner IDs, on the author's computer.
  - The secret goes in every package published with pseudonyms on, as the write-only key does. Someone with a package and an employee's learner ID could work out their pseudonym, so the records are still personal data.
  - Records sent earlier keep the learner ID. The HMAC is plain TypeScript in the player, because `crypto.subtle` exists only on https pages.
  - cmi5's own statements still use the LMS's actor: the pseudonym is for the client's LRS only.

## Consequences

- Authors for SCORM LMSs see no change, and SCORM's calls are proved unchanged.
- Our Moodle needs a plugin, a player and an LRS before it can play cmi5 (`docs/guides/moodle-cmi5.md`).
- A write-only key in a package can add made-up statements for that client's LRS, but can't read any.
- Detailed tracking is personal data about client employees: Standard by default, with its list shown at Publish.
- Slides gain a scenario mark (schema version 17), and courses gain a `tracking` section at Publish.
