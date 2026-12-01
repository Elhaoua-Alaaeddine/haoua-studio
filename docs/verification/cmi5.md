# cmi5 test harness

Stage 4D (ADR 0039). Two automated checks of our cmi5 packages, both in `pnpm verify` and in CI on version tags, weekly and on demand.

## ADL's cmi5 Content Test Suite

`node scripts/cmi5/cmi5.mjs test` starts the harness in Docker, runs `e2e/cmi5/cts.spec.ts` against it, then removes it with its data.

The suite plays the LMS. It launches our packaged sample, and Phase 5's build of it, through ADL's cmi5 player and checks every request and statement the course makes against the cmi5 specification. The spec drives five learners through the suite's API:

| Learner | Checks |
| --- | --- |
| One who passes | initialized, answered, completed, passed and terminated, in that order |
| One who fails, then passes in a new session, in Arabic | the learner's language preference starts the course in Arabic; failed comes in the first session; in the second, passed, and no second completed in the registration |
| Review and Browse launches | no completed, passed or failed |
| The LMS's own masteryScore | pass or fail follows it |
| Phase 5's quizzes (`scripts/phase5-builds.mjs`, as a second course) | every new kind of question and a bank draw answered, then passed: no cmi5 rule broken and no statement refused; completed and passed recorded |

Each run must have no rule broken (the session's `violatedReqIds`) and no statement refused.

`node scripts/cmi5/cmi5.mjs up` leaves the suite running, at http://cmi5.localhost:63390/ (user `haoua`, password `haoua-test-only`).

## Moodle with ADL's cmi5 Launch Link plugin

The Moodle harness (`docs/verification/moodle.md`, `pnpm test:moodle all`) also runs `e2e/moodle/cmi5.spec.ts` on Moodle 4.5 and 5.3:
- **Next to each Moodle:** ADL's cmi5 player and the SQL LRS start on the same Docker network.
- **The plugin:** installed at a fixed commit and configured by `scripts/moodle/php/setup.php`, with a tenant and token in the player as the plugin's own setup pages make them.
- **Learners:** `cmi5en` passes in English; the LRS has the statements, and the plugin's page shows the AU satisfied with a grade of 100. `cmi5ar` answers in Arabic, and the answer is reported with the language "ar".

Both versions passed on 24 Nov 2026. The plugin worked as it is on both, so nothing was reported or patched.

## What runs, and its licences

Test-only, never shipped, approved by the user on 23 Nov 2026. Images are pinned by digest (`scripts/cmi5/compose.cmi5.yml`).

| Tool | Version | Licence |
| --- | --- | --- |
| SQL LRS (Yet Analytics) | v0.9.11 | Apache-2.0 |
| ADL's CATAPULT: cmi5 player and Content Test Suite | v1.0.8 (commit 806c0baa) | Apache-2.0 |
| MySQL | 8.0.31 | GPL-2.0, a server in a test container |
| ADL's cmi5 Launch Link Moodle plugin | commit 9c7d90da (18 Mar 2026) | Apache-2.0 LICENSE file; GPL-3.0-or-later file headers |

Notes:
- **How CATAPULT is built.** Our own short Dockerfiles, with base images pinned by digest, build ADL's files unchanged. Every npm install is `npm ci` from a lockfile, so the test images are fully reproducible:
  - the suite's web client from ADL's own lockfile;
  - the player and the suite's service from lockfiles of ours in `scripts/cmi5/catapult`. ADL's player lockfile is behind its `package.json` (a `tar` update in v1.0.8), and ADL deletes the suite's service lockfile, which doesn't match the code.

  `node scripts/cmi5/cmi5.mjs lock` made them once (24 Nov 2026), with npm in the same node images, starting from ADL's player lockfile so everything it pinned stays as it was. Run it again only to move to another CATAPULT commit.
- **One address for the player and the suite.** ADL's setup puts both behind a web server. Ours is `scripts/cmi5/proxy.mjs`, which uses only Node's built-in modules and runs in the node image CATAPULT is built on. Its name, `cmi5.localhost`, reaches it from the other containers and from Chromium, which sends every `*.localhost` name to this computer.
- **Two quirks of the plugin, worked around in our setup, not in the plugin:**
  - It keeps its settings in a global for the rest of a PHP request, so our one-request setup clears that global after saving the token.
  - It names learners as accounts on `https://moodle.com` unless "custom account homepage" is set, so we set it to the site's address. Our Moodle team should do the same (`docs/guides/moodle-cmi5.md`).

## What it found

The suite found a real bug in its first run: a learner who failed and came back sent a second "completed" in the registration (rule 9.3.0.0-6). Saves to the State API went out without waiting for each other, so an older document could overwrite a newer one. They now go one at a time, and a unit test covers it.

The first run from a fresh clone found a second one: the session's token was used after terminated (rule 8.1.2.0-2). The last save of the resume document could land after terminated, and a chained save could start after the end. Nothing is saved now once the session ends but the closing save. With Exit course, the page waits for it before sending terminated; when the page is going away, the save goes first. A unit test covers it, and the suite passed three runs in a row after the fix.
