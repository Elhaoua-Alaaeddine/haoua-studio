# Local Moodle test harness

Our LMS is a customised, self-hosted Moodle 4.5 LTS, moving to Moodle 5.3 LTS (decision 36). Until we can reach it or its 5.3 test site, a local Moodle of each version stands in for the manual LMS runs. It plays the sample package as learners would, then reads back what Moodle recorded.

It doesn't have our customisations, so "Package passes our LMS" stays unticked until the real LMS is tested.

## What it does

`pnpm test:moodle` does the following for Moodle 4.5, then 5.3, one at a time to save memory:
1. Builds the current package (`pnpm package:sample`).
2. Starts Moodle with the official [moodlehq/moodle-docker](https://github.com/moodlehq/moodle-docker) setup, and installs it the first time.
3. Sets it up with `scripts/moodle/php/setup.php`:
   - the Arabic language pack;
   - a course;
   - learners: `en1`–`en5` and `relno`, `relnew` in English, and `ar1` with Arabic as profile language;
   - two SCORM activities made from the current package, both with "Display course structure in player: Hidden", "Show navigation: No" and the current window:
     - one with "Force new attempt: No";
     - one with "When previous attempt completed, passed or failed".

   The activities are made again on every run, so each run starts with no attempts. That is how the current package is uploaded.
4. Runs `e2e/moodle/checkpoint.spec.ts` in Chromium. It covers checkpoint scenarios 1 to 7 (`scorm-checkpoint.md`) and relaunch after a pass in both modes. It logs in as each learner, presses Enter, plays the course in Moodle's player and leaves with "Exit activity".
5. Reads each result back from Moodle's own tables (`scripts/moodle/php/report.php`): every SCORM element exactly as stored, the activity completion and the gradebook grade.
6. Stops that Moodle.

Screenshots for review go to `out/moodle/<version>/`:
- `interactions-report.png`: the Interactions report, every column on.
- `learner-interactions-ar.png`: one learner's interactions page.
- `attempt-details-ar.png`: that attempt's stored elements, including the Arabic description.
- Arabic result, Arabic-profile launch and the two relaunches.

It isn't in CI or the pre-push hook: it needs Docker and takes a few minutes per version. The release checklist runs it (`release.md`).

## Running it

You need Docker Desktop, running, and Git.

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

## What it found (19–20 Oct 2026)

- **SCORM 2004 interactions don't appear in Moodle's Interactions report**, in either version. The report reads only SCORM 1.2 element names (`cmi.interactions_N.id`, `.student_response`). Moodle stores our 2004 data correctly (`cmi.interactions.0.id = Q01`, `learner_response = Q01_C`, `result = correct`, the `{lang=ar}` description). It shows on each attempt's details page, and the Arabic is readable there. A SCORM 1.2 package (stage H) would fill the report's response and result columns; SCORM 1.2 has no description field, so the question text can't appear there either way.
- **Moodle doesn't pass the learner's profile language** (`cmi.learner_preference.language` is empty on a first launch), so an Arabic-profile learner starts in the course's default language.
- **Relaunch after a pass with "Force new attempt: No" downgrades completed to incomplete.** Moodle reopens the same attempt, and the player starts afresh and reports "incomplete". Moodle keeps the activity complete and the grade at 100, but the SCORM status is wrong. To be fixed in stage H; the test is marked as an expected failure until then.
