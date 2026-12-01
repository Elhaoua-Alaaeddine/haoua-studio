# Local Moodle test harness

Our LMS is a customised, self-hosted Moodle 4.5 LTS, moving to Moodle 5.3 LTS (decision 36). Until we can reach it or its 5.3 test site, a local Moodle of each version stands in for the manual LMS runs. It plays the sample package as learners would, then reads back what Moodle recorded.

It doesn't have our customisations, so "Package passes our LMS" stays unticked until the real LMS is tested.

## What it does

`pnpm test:moodle` does the following for Moodle 4.5, then 5.3, one at a time to save memory:
1. Builds the current package both ways (decision 37): `pnpm package:sample` (SCORM 2004) and `pnpm package:sample12` (SCORM 1.2). It also builds two variants of the sample in both standards: expired on 1 January 2020 (`out/expired-2004.zip` and `out/expired-12.zip`, ADR 0025), and a quiz build with "Three warning signs" graded and a multiple response question after the multiple choice one (`out/quiz-2004.zip` and `out/quiz-12.zip`, ADR 0026). An LRS build sends detailed tracking to the SQL LRS next to Moodle (`out/lrs-2004.zip` and `out/lrs-12.zip`, stage 4E). Phase 5's builds (`scripts/phase5-builds.mjs`): a phase5 build with one question of each new kind (drag and drop, matching by drop-downs, sequence, text entry, numeric) and a draw of one question from a bank of two, the result slide allowing two attempts and ten minutes (`out/phase5-2004.zip`, `out/phase5-12.zip`), and a limits build, the sample with two attempts and a ten-minute limit (`out/limits-2004.zip`, `out/limits-12.zip`).
2. Starts Moodle with the official [moodlehq/moodle-docker](https://github.com/moodlehq/moodle-docker) setup, and installs it the first time.
3. Sets it up with `scripts/moodle/php/setup.php`:
   - the Arabic language pack;
   - a course;
   - learners: `en1`–`en5`, `relno`, `relnew`, `en12`, `ar12`, `rel12` and `story` in English, `ar1` with Arabic as profile language, `exprog`, `exppass` and `expnew` for the expired course, `quiz04` and `quiz12` for the quiz build, `cmi5en` and `cmi5ar` (Arabic profile) for cmi5, `lrs04` and `sara.ali@client.example` (a username that is an email address) for the LRS build, and `p5x04`, `p5x12`, `lim04` and `lim12` for Phase 5's builds;
   - SCORM activities, all with "Display course structure in player: Hidden", "Show navigation: No" and the current window:
     - the 2004 package with "Force new attempt: No";
     - the 2004 package with "When previous attempt completed, passed or failed";
     - the 1.2 package with "Force new attempt: No";
     - a Storyline export, only if one is at `private/storyline-comparison.zip` (see below);
     - each expired build, with records already in place for `exprog` (part-way through) and `exppass` (passed with 100); `expnew` has none;
     - each quiz build;
     - the sample as cmi5, with ADL's cmi5 Launch Link plugin, configured to ADL's cmi5 player and the SQL LRS, which start next to Moodle (stage 4D, `docs/verification/cmi5.md`).

   The activities are made again on every run, so each run starts with no attempts. That is how the current package is uploaded.
4. Runs `e2e/moodle/` in Chromium:
   - `checkpoint.spec.ts`: checkpoint scenarios 1 to 7 (`scorm-checkpoint.md`) and relaunch after a pass in both modes, with the 2004 package;
   - `scorm12.spec.ts`: English, Arabic with Try again, and relaunch after a pass followed by a worse retake, with the 1.2 package;
   - `expiry.spec.ts`: the three learners open each expired build; their records stay as they were apart from Moodle's own launch time, and Moodle shows no message;
   - `quiz.spec.ts`: the quiz build played through in each standard; Moodle stores the multiple response answer as `Q03_A[,]Q03_B[,]Q03_D` (2004) and `a,b,d` (1.2), and the graded slide's as `Q02_1` and `a`, with the same right patterns;
   - `cmi5.spec.ts`: the cmi5 build through the plugin and ADL's player: a learner passes and the LRS has initialized, answered, completed, passed and terminated, and the plugin shows the AU satisfied with a grade of 100; in Arabic, the answer is reported with the language "ar". Every statement's actor is only the Moodle username on the site's address, with no name or email, though the learner has an email in Moodle and the plugin's "Identify by email" is on;
   - `lrs.spec.ts`: the LRS build in each standard. The LRS gets the statements and copies of the result under exactly the username Moodle gives as the learner ID, `sara.ali@client.example` included, with no name or email. Moodle records the pass as usual;
   - `video.spec.ts`: the video build (the generated clip on slide 2, captioned in both languages, moving on when it finishes) in each standard: it plays inside Moodle's frame, its captions show in English and in Arabic, the course moves on by itself, and passes and reports as usual;
   - `phase5.spec.ts`: the phase5 build played through in each standard, every new kind answered from the keyboard where it can. SCORM 2004 stores drag and drop and matching as `Q04_A[.]Q04_2[,]…`, the sequence as `Q06_A[,]Q06_B[,]…`, the typed answer as `{lang=en}Phishing` against `{case_matters=false}{lang=en}phishing`, and the number as `24` against `24[:]24`; SCORM 1.2 stores single characters (`a.2,b.2,c.1,d.2`, `a,b,c,d`), the typed words and the number, and the Interactions report shows them in its columns. In SCORM 2004, exactly one of the bank's two questions is reported, by its own ID. The limits build failed twice in each standard leaves "You have no attempts left." and Moodle's status failed; the time left shows in the bar;
   - `zoom.spec.ts`: the browser zoomed to 200% while the course plays in Moodle's frame; the slide is twice the size on screen and scrolls, and fits again at 100% (as the admin, last, so no learner's records change).

   Each test logs in as each learner, presses Enter, plays the course in Moodle's player and leaves with "Exit activity".
5. Reads each result back from Moodle's own tables (`scripts/moodle/php/report.php`): every SCORM element exactly as stored, the activity completion and the gradebook grade.
6. Stops that Moodle.

Screenshots for review go to `out/moodle/<version>/`:
- `scorm2004-interactions-report.png` and `scorm12-interactions-report.png`: the Interactions report, every column on.
- `scorm2004-learner-interactions-ar.png` and `scorm12-learner-interactions.png`: one learner's interactions page.
- `scorm2004-attempt-details-ar.png` and `scorm12-attempt-details.png`: that attempt's stored elements. The 2004 one includes the Arabic description; SCORM 1.2 has no description field.
- Arabic result, Arabic-profile launch and the two relaunches.

It isn't in CI or the pre-push hook: it needs Docker and takes a few minutes per version. The release checklist runs it (`release.md`).

## Running it

You need Docker Desktop, running, and Git. If Docker Desktop isn't running, the script says so and stops; when a Docker step fails, it prints what Docker said.

| Command | What it does |
| --- | --- |
| `pnpm test:moodle` | Both versions, one after the other. `pnpm test:moodle 4.5` or `5.3` for one |
| `pnpm moodle up 4.5` | Start Moodle 4.5 and set it up, then leave it running at http://localhost:8045/ (5.3: port 8053). Log in as `admin` / `test`, or a learner with `Learner-1!` |
| `pnpm moodle report 4.5` | What Moodle recorded for the main activity, as JSON |
| `pnpm moodle stop 4.5` | Stop it, keeping the site for next time |
| `pnpm moodle down 4.5` | Remove its containers, database and code |
| `pnpm moodle remove` | Remove both versions, the images and `private/moodle` |

The first run of each version takes about 4 minutes:
- it pulls the images;
- it shallow-clones the Moodle branch (`MOODLE_405_STABLE`, `MOODLE_503_STABLE`) into a Docker volume;
- it installs Moodle.

After that, a run takes about 2 minutes per version. The Moodle code lives in a Docker volume rather than a Windows folder: PHP reads a shared Windows folder so slowly that an install took about an hour.

Only `private/moodle/moodle-docker` (moodle-docker's compose files) is on disk in the repo folder, and it is never committed. Our own files are `scripts/moodle/` and `e2e/moodle/`.

## Disk use

| What | Size |
| --- | --- |
| Images: `moodlehq/moodle-php-apache:8.3`, `postgres:17`, `alpine/git` | about 2.4 GB, shared by both versions |
| Moodle 4.5 code volume (`haoua-moodle-405_code`) | about 400 MB |
| Moodle 5.3 code volume (`haoua-moodle-503_code`) | about 590 MB |
| Each version's database and container | about 100 to 200 MB |

That is about 3.5 GB with both versions set up. `pnpm moodle remove` gives it all back. Docker's own build cache isn't touched.

## Removing it

```
pnpm moodle remove
```

It takes down both versions, with their code and database volumes, deletes the three images and deletes `private/moodle`. Other Docker projects on the machine are not touched: everything here is named `haoua-moodle-405` or `haoua-moodle-503`. If another project uses `postgres:17` or `alpine/git`, Docker keeps that image and says so.

## Comparing a Storyline export

To see how today's Storyline courses look in the same reports, put a SCORM 2004 export at `private/storyline-comparison.zip`. `private/` is gitignored: never commit the export, its screenshots or anything else made from it.

1. `pnpm moodle up 5.3` (or `4.5`). Setup adds a "Storyline comparison" activity from the export.
2. Log in as `story` / `Learner-1!` and take the course once, answering a question or two.
3. Log in as `admin` / `test` and open the activity's Reports: the Interactions report, then the learner's attempt (its interactions page and its tracks page).
4. Save the screenshots under `private/`, not `out/`.
5. `pnpm moodle stop 5.3`.

It is a manual run: a Storyline course can't be played by a generic script.

## What it found (19–20 Oct 2026)

- **SCORM 2004 interactions don't appear in Moodle's Interactions report**, in either version. The report reads only SCORM 1.2 element names (`cmi.interactions_N.id`, `.student_response`). Moodle stores our 2004 data correctly (`cmi.interactions.0.id = Q01`, `learner_response = Q01_C`, `result = correct`, the `{lang=ar}` description). It shows on each attempt's details page, and the Arabic is readable there.
- **SCORM 1.2 fills the report** (stage H, 20 Oct): response `c`, right answer `c`, result `correct` (and `b`, `wrong` for the failed try). The answers are letters by authored position. SCORM 1.2 has no description field, so the question text can't appear either way; the admins choose the standard at Publish (decision 37).
- **Moodle doesn't pass the learner's profile language** (`cmi.learner_preference.language` is empty on a first launch). Since stage H the player takes the language of the top-most page it can read, which is Moodle's and follows the profile, so an Arabic-profile learner starts in Arabic (ADR 0006).
- **Relaunch after a pass with "Force new attempt: No"** reopened the same attempt, and the player reported "incomplete" over "completed". Since stage H the player never lowers what the LMS holds (ADR 0006):
  - **SCORM 1.2:** fixed. Moodle hands the relaunch its stored data, so the pass stays, and a worse retake keeps the score at 100.
  - **SCORM 2004:** after a normal exit, Moodle follows the standard (RTE 4.2.8) and hands the relaunch a blank data model, so the course couldn't see the pass and wrote "incomplete" again. Fixed by always exiting with "suspend", even after a pass (decision 30, changed 20 Oct): Moodle then hands the attempt back and the pass stays. Moodle opens a passed attempt in its "Review mode", and the course offers to continue where the learner left off (`relaunch-no-new-attempt.png`). Passes on 4.5 and 5.3.
