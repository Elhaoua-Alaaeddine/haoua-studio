# cmi5 courses on our Moodle: what to install

For our Moodle team. 24 Nov 2026: Phase 4 is approved and being built; the plugin was tested with our courses on Moodle 4.5 and 5.3.

Haoua Studio will be able to publish courses as **cmi5** as well as SCORM. SCORM courses keep working exactly as now, and nothing below is needed for them. cmi5 sends richer tracking (quiz answers, slides seen, video progress), but Moodle can't play it on its own.

## What Moodle needs

| Part | What it does | Notes |
| --- | --- | --- |
| **The cmi5 Launch Link plugin** (`mod_cmi5launch`, from ADL) | Adds a "cmi5" activity: upload a package, assign it, see who completed it | Needs Moodle 4.3 or later. Our tests passed with it on 4.5 and 5.3 (24 Nov 2026), at commit 9c7d90da. |
| **A cmi5 player** | A small web service the plugin uses to launch courses and hand them their one-time credentials | ADL's CATAPULT player (Node.js with a MySQL database), or part of a paid service |
| **A learning record store (LRS)** | Stores what courses report ("xAPI statements"). The plugin reads progress from it. | Must be on HTTPS and accept requests from the address courses are served from (CORS) |

There's also an option that needs **only an LRS**, with no plugin or player: a SCORM course can send its detailed tracking to an LRS while Moodle keeps SCORM for completion and score.

## Running it ourselves, or a paid service

**Ourselves.** We run the LRS and the player next to Moodle, for example in Docker:
- the SQL LRS from Yet Analytics (open source, Apache-2.0) with PostgreSQL;
- ADL's CATAPULT player (Apache-2.0) with MySQL.

What that means for us:
- Learner data stays on our servers.
- We look after updates, backups, HTTPS certificates and monitoring.
- About a day to set up. Then the same upkeep as any small service.

**A paid service.** A provider runs the LRS, and often the cmi5 player too (for example Rustici's SCORM Cloud, or a hosted LRS such as Veracity or Watershed). What that means:
- Less work for us.
- A monthly cost that grows with learners or statements.
- Learner data is held by the provider, in their region, under their terms. We need a data-processing agreement, and clients may need to be told.

## Exactly what identifies a learner

Haoua courses never add a name or an email address. The identity comes from Moodle:
- **cmi5 courses:** the plugin gives each learner's **Moodle username**, as an account on the plugin's "custom account homepage", and the course must use it as given. At commit 9c7d90da it sends no name, and no email address even with "Identify by email" on: that setting only changes how the plugin looks up progress. Our tests check this on 4.5 and 5.3.
- **SCORM courses that also send detailed tracking to an LRS:** Moodle's SCORM player gives the course the **username** as the learner ID (`cmi.core.student_id` in SCORM 1.2, `cmi.learner_id` in 2004), and the course sends that to the LRS. Moodle also gives the learner's name to SCORM courses (`student_name`, `learner_name`); Haoua never sends it on.
- **If our usernames are email addresses** (often the case with Microsoft or Google sign-in), the LRS gets email addresses. A client profile can send a pseudonym instead to the LRS. The pseudonym is made from the username with a secret the profile keeps, and only someone with the profile can match it back to an employee.

## Where learner data would be stored

- **The LRS:**
  - each learner's Moodle username, as above, or a pseudonym made from it;
  - when they started and left;
  - their results and quiz answers. A text entry question's answer is what the learner typed, cut to 250 characters: in cmi5 it goes to the LRS as Moodle's record. Next to a SCORM course, the LRS gets only whether it was right, never the words;
  - with detailed tracking, which slides they saw, their scenario choices, how much of each video they watched, and whether a timed quiz ran out of time;
  - the language they used.

  The full list is in the course's Publish dialog.
- **The player's database:** each launch (who, which course, when) and the one-time credentials.
- **Moodle:** completion and grades, as for SCORM.

## When you install it

- In the plugin's settings, set **custom account homepage** to our Moodle's address. Otherwise learners are recorded as accounts on `https://moodle.com`, the plugin's default.
- Make the player's tenant and token with the plugin's own setup pages, in that order.
- Our tests use ADL's player at release v1.0.8.

## What to decide

1. Ourselves or a paid service (and, if paid, which one and in which region).
2. Who may read the LRS, and with which accounts.
3. How long statements are kept, and how a learner's data is deleted on request.
4. Backups for the LRS and the player's database.
5. The web addresses for the LRS and the player, and their HTTPS certificates.

Questions to the Haoua Studio team.
