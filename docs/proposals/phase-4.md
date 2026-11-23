# Phase 4 proposal: cmi5 and xAPI

23 Nov 2026. Proposed: ADR 0039, decision 64. Nothing is built until you answer.

## First, which LMS needs it first?

This decides what gets tested first, and which parts come first:

- **Our Moodle** (4.5, moving to 5.3). Moodle doesn't play cmi5 on its own. It needs:
  - a plugin;
  - a cmi5 player service;
  - a learning record store (LRS), where the statements go.

  We can run all three locally and test end to end, as we do with SCORM today. Our Moodle team has to install the same three on the real site (`docs/guides/moodle-cmi5.md`).
- **A client's LMS: which one?** Many corporate LMSs play cmi5 themselves, with their own LRS. We can't run theirs here:
  - we test against ADL's conformance suite and SCORM Cloud;
  - then you or the client tries a real package in their LMS.

  The LMS's name tells me which cmi5 options it honours (for example, whether it opens courses in a new window) and whether it reads xAPI from a plain `tincan.xml` package.

## In short

- **Opt-in only.**
  - Publish keeps SCORM 1.2 and 2004 exactly as they are; cmi5 is one more choice there.
  - A client profile's LMS standard sets the default for that client's courses, so authors for an older LMS see no difference.
- **One tracking layer in the player.** The slides, quizzes and triggers report to it, and it reports to SCORM or cmi5. Courses themselves don't change, and SCORM's output stays exactly the same.
- **Two levels of reporting, chosen per course.**
  - Standard is what SCORM reports today: completion, result, score and quiz answers.
  - Detailed adds slides seen with time per slide, scenario choices and video progress.
  - Each activity is named in English and Arabic, and the learner's language is recorded.
  - Publish shows a plain list of what each level sends about a learner.
- **"Also send detailed tracking to an LRS"**, off by default.
  - It works with SCORM packages too: an older LMS keeps SCORM for completion and score, while the detail goes to an LRS.
  - It is identified by the LMS's learner ID, with a write-only key.
  - If the LRS can't be reached, the course carries on and SCORM is never affected.
- **Reliable.**
  - Statements are queued and retried when the connection drops.
  - What's left is sent when the course closes.
  - The launch token is never stored.
- **Tested locally:**
  - an open-source LRS;
  - ADL's cmi5 test suite (CATAPULT);
  - Moodle 4.5 and 5.3 with the cmi5 plugin and its player.

  All of it in Docker and in `pnpm verify`. Each tool is named below with its licence, for you to approve.
- **About 25 working days** in five stages, plus 2 if plain xAPI packages are added.

## 1. What Publish offers

| Choice | What you get | Change |
| --- | --- | --- |
| SCORM 2004 (default) | As today | None |
| SCORM 1.2 | As today | None |
| **cmi5** (new) | A zip with `cmi5.xml` and the same player and course. One course is one assignable unit (AU). | New choice under Advanced, remembered with the course |
| xAPI, `tincan.xml` | Not proposed now (see below) | — |

- **The client profile's LMS standard** (today SCORM 2004 or 1.2) gains cmi5. A new course from that profile starts with it, and an author can still change it under Advanced. Profiles and courses that say SCORM stay SCORM.
- **Plain xAPI packages (`tincan.xml`): my recommendation is not now.**
  - They have no standard way to hand the course its credentials. Launchers put the LRS key in the launch address, where the learner can read it.
  - There are no agreed completion rules between the course and the LMS.
  - cmi5 was made to fix exactly this, and it uses the same statements.
  - If the first LMS (question 1) only takes `tincan.xml`, it's about 2 more days, since everything else is shared.
- **Publish's check** adds one warning: Detailed reporting is on, with the list of what it sends.

This adds a choice to decision 37, which is **Decided** ("SCORM 2004 by default or 1.2"), so it needs your approval (question 2).

## 2. How course settings map to cmi5

| Course setting | cmi5 | Notes |
| --- | --- | --- |
| Pass mark (quiz settings) | `masteryScore` in `cmi5.xml`, as 0 to 1 (80% is 0.8) | The LMS may override it at launch. The player uses the value in the launch data when there is one. |
| What completes the course | `moveOn` in `cmi5.xml`: **CompletedAndPassed**, SCORM's pair today | Completed, and passed or failed, are sent when the learner reaches the reported result slide: the moment SCORM reports them today. The LMS may override `moveOn`, and the player follows the launch data. |
| Opens in the LMS window or a new one (new setting, cmi5 only) | `launchMethod`: **AnyWindow** (the LMS decides: its own page or a frame) or **OwnWindow** (a new window) | AnyWindow by default. With a `returnURL`, leaving the course goes back to the LMS (question 6). |
| Resume | The xAPI State API, one document per learner and registration | The same resume data as SCORM (`H1` plus compressed JSON), without SCORM 1.2's 4 KB or 2004's 64 KB limit. Saved on each slide change, answer and result, and when the page is hidden, as SCORM is today (decision 30). |
| Never lower what the LMS holds | cmi5's own rules, plus the player's record in the State API | cmi5 counts **completed** and **passed** once per registration, and the LMS keeps the AU satisfied. The player remembers what it has sent: it never sends a second completed, never sends failed after passed, and keeps the best score. As with SCORM, a failed learner can try again in the same registration. |
| Starting language (decision 7) | The learner's `languagePreference` in the cmi5 agent profile | Read at launch: "ar" or "ar-AE" starts in Arabic. Without one, the existing rule applies (the hosting page's language, then the course default). |
| Review and Browse | `launchMode` in the launch data | Review: the course plays and reports nothing about completion or results, as cmi5 requires. Browse: the same, and the resume data is left as it was. |
| Expiry date (stage U) | Unchanged | An expired course shows its message and sends nothing, as with SCORM. |

## 3. What a course reports beyond SCORM

Every statement names its activity in both languages, as an xAPI language map `{"en": "…", "ar": "…"}`. Each one also records the language the learner was using (`context.language`: "en" or "ar"), and that changes when they switch. Activity IDs are web addresses fixed per course and per slide, question or video (question 7). The activity types and verbs are ADL's and the xAPI Video Profile's, so reporting tools recognise them.

| What | When | Statement | Level |
| --- | --- | --- | --- |
| Started, completed, passed or failed, left | As cmi5 defines them | cmi5's `initialized`, `completed`, `passed` or `failed` with the score and duration, and `terminated` | Standard |
| Quiz answers | Each Submit (a retry adds one, as with SCORM) | `answered`. The question and its choices are named in both languages, with the choice IDs given, the right ones, correct or not, and time to answer. | Standard |
| Slides seen and time per slide | When the learner leaves a slide | `experienced` the slide, with the time spent there | Detailed |
| Scenario choices | Each choice on a scenario slide | `answered`, with the choice in both languages and no right or wrong | Detailed |
| Video progress | Play, pause, seek and finish | The Video Profile's `played`, `paused`, `seeked` and `completed`, with the position and the parts watched | Detailed |

SCORM keeps reporting exactly what it does today. Moodle's SCORM reports have nowhere to put the detailed items.

## 4. How much it reports: Standard or Detailed

A course setting, **Standard** by default. Publish shows this list for the level chosen, in plain words, and the user guide repeats it. The learners are our clients' employees, so the list can go to a client as it stands.

**Standard sends, for each learner:**
- the learner's identity as the LMS gives it (cmi5: the LMS's own account ID for the learner; the course adds nothing to it);
- when they started and left each session, and how long it lasted;
- whether they completed the course, passed or failed, and their score;
- each quiz answer: which choice, whether it was right, and how long it took;
- the language they were using.

**Detailed also sends:**
- each slide they saw and how long they spent on it;
- each choice they made in a scenario;
- how much of each video they watched, and where they paused or skipped.

**Never sent, at either level:**
- names (unless the LMS puts one in the identity it gives);
- anything typed;
- the device or browser;
- location;
- anything about other learners.

## 5. "Also send detailed tracking to an LRS" (SCORM too)

A separate setting, **off by default**, for a client whose LMS only does SCORM but who wants the detail.

- **What it does:**
  - The package stays SCORM. Completion and score go to the LMS as today.
  - The Detailed statements (section 3) also go to an LRS.
  - With a cmi5 package it isn't needed: cmi5 already sends to the LMS's LRS.
- **Where it is set:**
  - The client profile holds the LRS address and key, because they belong to the client.
  - The course has the on and off switch, and shows which profile's LRS it uses.
  - A course without a profile can have its own address and key, under Advanced.
- **Whose identity:** the LMS's learner ID (`cmi.learner_id` in SCORM 2004, `cmi.core.student_id` in 1.2), sent as an account on the LMS's address from the profile. No name is sent.
- **Protecting the key, when anyone can open the package.** Two options:
  1. **A write-only key** (recommended to start). The LRS gives a key that can only add statements: it can't read anyone's data. A person who opens the package can find it and could add made-up statements, but can't see any.
  2. **A small relay we host.** The course sends to our relay, which holds the real key. It checks each statement's course and shape, limits how much one learner can send, and passes them on. This keeps the key out of the package, but the learner data passes through a server we run, which needs hosting, monitoring and a data-processing agreement with each client.
- **When the LRS can't be reached:**
  - The course carries on, and SCORM tracking is never touched (it is a separate path that can't block it).
  - Statements wait and are retried. Ones still unsent when the course closes are kept in the browser for the next launch.
  - That store holds at most 500 statements, is deleted once they're sent, and nothing in it is older than 30 days.
- **The preview** never sends anything. It can't make requests at all (decision 32).

## 6. Reliability

- **The launch token is never stored.**
  - cmi5 gives the course a one-time fetch address. The course asks it for a token once, and keeps the token in memory only: never in local storage, session storage, the resume data or the logs.
  - Reloading the page loses it, as cmi5 intends. The learner then sees, in both languages, that the course should be opened again from the LMS. The resume data was already saved, so they continue where they were.
- **Queued and retried.**
  - Statements go into a queue and are sent in small batches every few seconds.
  - When a send fails (offline, a timeout, a server error), the queue keeps them and retries, waiting longer each time.
  - Each statement carries its own ID, made by the course, so a retry can never record it twice.
- **Nothing lost when the course closes.**
  - When the page is hidden or closed, the course sends what's left and `terminated` in one request that the browser finishes after the page is gone (`fetch` with `keepalive`).
  - Completed, passed and failed are sent as soon as they happen, not batched.
  - The resume data is saved on every slide change, as with SCORM.
  - If the browser is killed outright, at most the last few seconds of detailed statements are lost. The LMS marks that session "abandoned", which is what cmi5 is for.
- **The LMS misbehaving never stops the learner** (the adapters' existing rule). Problems go to the preview panel and the error log, never to the learner, except the reload message above.

## 7. One tracking layer, shared by SCORM and cmi5

Today the player talks to SCORM through `LmsBridge` and one adapter interface (`packages/lms`). Phase 4 puts a tracking layer in front of it:

- **The player reports what happened:** a slide was entered or left, an answer was submitted, a scenario choice was made, a video played or paused, a result was reached, the session started or ended.
- **The tracking layer turns those into each standard's form:**
  - for SCORM, exactly the calls it makes today;
  - for cmi5, statements and state;
  - for the LRS option, statements next to the SCORM calls.
- **The level decides** which reports go out (Standard or Detailed).
- **cmi5 talks to its LRS asynchronously.** The layer starts it during launch, which is already asynchronous: the course isn't shown until the launch data, language preference and resume data have arrived, behind the existing loading screen. After that, nothing in the player waits on the network.

**Courses don't change:** `course.json` gains only the two settings (level and window), and existing courses read as Standard, AnyWindow. A test checks that the SCORM calls for the sample course and the quiz, scenario and video courses are the same before and after, call by call.

## 8. Testing

**Automated, in `pnpm verify` and on version tags in CI (Linux):**
1. **Unit tests:**
   - statements for each event, in both languages;
   - `cmi5.xml` from the packager;
   - the mapping in section 2;
   - the queue with a fake LRS that drops connections, times out and answers with errors;
   - the token never reaching storage;
   - SCORM's calls unchanged.
2. **Playwright with a fake cmi5 LMS** (like the test LMS for SCORM): launch, language preference, resume, moveOn and mastery, Review and Browse, a dropped connection mid-course, closing the page, a reload.
3. **ADL's Content Test Suite (CATAPULT),** in Docker: our cmi5 package goes through ADL's conformance tests for content.
4. **Moodle 4.5 and 5.3 with the cmi5 plugin and the CATAPULT player,** in the existing Moodle harness: a learner takes the course in both languages. The checks are what the LRS recorded, and what Moodle shows as complete and passed.
5. **The LRS option with a SCORM package in Moodle:** SCORM's results as today, and the statements in the LRS; then the LRS stopped mid-course, where SCORM is unaffected and the statements arrive after it comes back.

**The test-only tools.** None ships in a course or the app; each runs in Docker for the tests only. I'll ask before adding each one (question 8):

| Tool | What for | Licence |
| --- | --- | --- |
| **SQL LRS** (Yet Analytics, `yetanalytics/lrsql` image) | The LRS for every test. It has write-only keys (`statements/write`), and xAPI 1.0.3 and 2.0. | Apache-2.0 |
| **CATAPULT** (ADL): the Content Test Suite and the cmi5 player | Conformance tests for our packages; the player Moodle's plugin needs | Apache-2.0 |
| **MySQL 8** (Docker image) | The database CATAPULT's player and test suite use | GPL-2.0 (a server in a test container, never linked or shipped) |
| **cmi5 Launch Link** for Moodle (ADL, `mod_cmi5launch`, Moodle 4.3 or later) | Moodle's side of cmi5 | Apache-2.0 per its LICENSE file; its source files carry Moodle's usual GPL-3.0-or-later notice. It runs inside the test Moodle only. |

Alternatives I'm not proposing:
- ADL's own LRS (Apache-2.0) is heavier to run.
- Learning Locker (GPL-3.0) is less active.

**By hand** ("Before team rollout"):
- the first LMS from question 1, with a real package in both languages;
- SCORM Cloud's cmi5 player.

## 9. The guide for our Moodle team

`docs/guides/moodle-cmi5.md`, one page:
- what to install on our Moodle (the plugin, an LRS, a cmi5 player);
- the choice between running them ourselves or a paid service;
- where learner data would be stored, and what to decide about access and how long it is kept.

It is written to be sent as it is.

## 10. Stages and their size

| Stage | What | Size |
| --- | --- | --- |
| **4A. Tracking layer** | The layer between the player and the adapters; SCORM's calls proved unchanged | about 3 days |
| **4B. cmi5 publish and launch** | Publish choice and profile default; `cmi5.xml`; launch, token, launch data, language preference; resume in the State API; moveOn, mastery, Review and Browse; the window setting and leaving; the queue and closing | about 8 days |
| **4C. Statements and the two levels** | Statement design in both languages (the checklist's existing item); slides seen and time; scenario choices; video; the Standard and Detailed setting, with its list in Publish and the user guide | about 5 days |
| **4D. Test harness** | SQL LRS, CATAPULT and Moodle's cmi5 plugin in Docker; the specs; `pnpm verify` and the CI job for tags | about 5 days |
| **4E. Detailed tracking to an LRS, for SCORM too** | Settings in the client profile and course; the learner ID; the write-only key; the queue kept for the next launch | about 4 days (a relay we host: about 3 more) |
| (4F. Plain xAPI packages) | Only if question 3 says yes | about 2 days |

About 25 days. If a client's LMS comes first (question 1), 4D's Moodle part moves after 4E, and the client's LMS is tried by hand at the end of 4B.

## 11. What this changes in Decided rows

| Row | Change |
| --- | --- |
| 37 (Publish) | cmi5 added as a third choice; SCORM 2004 stays the default |
| 30 (LMS session) | Unchanged for SCORM. cmi5 follows the same rules in its own terms (section 2). |
| 27 (player chrome) | Only if question 6's answer adds an Exit item |

Decision 1 (SCORM 2004 first) and decision 7 (starting language) are unchanged: cmi5's language preference is one more LMS preference, read the same way.

## What I need from you

1. **Which LMS first:** our Moodle, or a client's LMS (which one)?
2. **cmi5 as a third Publish choice,** opt-in, with the client profile's standard as the default. This changes decision 37.
3. **Plain xAPI (`tincan.xml`) packages:** not now (my recommendation), or add them (about 2 days)?
4. **Reporting level:** Standard by default, Detailed per course, with the lists in section 4. Change anything in the lists?
5. **The LRS option for SCORM:**
   - Start with a write-only key (recommended), or a relay we host?
   - Keep unsent statements in the browser for the next launch (at most 500, none older than 30 days), or drop them when the course closes?
6. **Leaving a cmi5 course.** When the LMS gives a return address, cmi5 expects the course to go back to it when the learner leaves. Two options:
   - **A.** "Exit course" in the player's menu, shown only when the LMS gave a return address. Its words are added to the player labels in both languages. This touches decision 27 (D5, a hard stop), so it needs your answer.
   - **B.** No new control: the learner closes the window or uses the LMS's own navigation, and the course sends `terminated` as it closes.
7. **Activity IDs** need a web address the company controls, so reports read well.
   - Recommended: the company's own domain, set once in Company details, for example `https://<domain>/xapi/courses/<course ID>/slides/<slide ID>`. It never has to serve pages.
   - Or IDs that need no domain (`urn:uuid:…`), which work but read worse in reports.
8. **The test tools** in section 8:
   - SQL LRS;
   - CATAPULT;
   - MySQL 8 in a test container;
   - Moodle's cmi5 Launch Link plugin.

   May I add each to the Docker test harness?
