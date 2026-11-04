# 0025. Background music, volume, the seekbar and the expiry date

Date: 2026-11-04
Status: Decided (4 Nov 2026, with two changes: played slides kept on resume, and the expiry tested in Moodle)

## Context

Our Storyline courses have:
- background music with a mute toggle, built in JavaScript;
- an expiry date, also JavaScript, which used to close the course silently;
- Storyline's seekbar and volume control.

Decision 27 kept a media slot in the player bar for these.

The user's brief for stage U (4 Nov) asks for:
- **Music:** one language-neutral track per course. It loops across slides without restarting, and starts with the first click or the Start overlay.
- **Mute:** a button in the media slot. The choice holds for the course and comes back on resume.
- **Ducking:** "lower the music while narration plays", on by default.
- **Volume and seekbar:** in the media slot, mirrored in Arabic.
  - The seekbar moves through the slide's timeline, audio included.
  - A course setting chooses between a free seekbar and "read-only until the slide has played once", for compliance training.
- **Expiry date:**
  - It is a course setting that a client profile can also set, since it usually follows the contract.
  - After it, the course shows "This course is no longer available. Contact your administrator." in both languages.
  - It never closes silently, and never changes what the LMS holds.
  - It is checked against the learner's device clock, as Storyline did, and the help text says so.
- **AI authoring:** music, the seekbar and expiry in the outline format and the guide, where relevant.

## Decision

### Music

**Format.** `settings.music = { asset, volume, duck }`:
- one audio asset for both languages;
- its volume, 0 to 1, 0.4 by default;
- `duck`, on by default.

The asset is packed with the course like any other.

**The player.**
- **One track:** a single audio element for the whole visit, created with the player, so moving between slides never restarts it. It loops.
- **When it starts:** with the learner's first click or key press anywhere in the player, or the Start overlay. If the browser allows sound at once, it starts as the course begins.
- **Ducking:** while a voiceover plays, the music drops to 30% of its level, and comes back when no voiceover is playing.
- **Mute:** a button in the media slot ("Mute music", pressed while muted).
  - It shows only when the course has music.
  - The choice is in the player state and the resume data (key `mm`, one character, kept only while muted).

### Volume

- **What it controls:** a slider in the media slot, from 0 to 100%. It sets the volume of both voiceovers and music.
- **How long it lasts:** the rest of the visit. It isn't saved for resume, to keep the resume data small.

### The seekbar

- **What it shows:** a slider in the media slot over the slide's own timeline, updated four times a second.
- **Moving it:** the slide's timeline carries on from that point.
  - Objects that have appeared are shown.
  - Objects still to come are hidden again.
  - Voiceovers play from the matching place.
  - A slide paused by a layer resumes from there.
- **Course setting:** `settings.player.seekbar`.
  - `afterPlayed`: read-only until the slide has played through once, in this visit or an earlier one. This is the default, also for older courses, which had no seekbar.
  - `free`.
- **While read-only:**
  - the slider stays focusable and readable, `aria-readonly="true"`, and faded;
  - moving it puts it back.
- **Played slides are kept on resume** (user, 4 Nov), so compliance learners needn't watch again a slide they already finished.
  - They are in the player state (`played`) and the resume data under key `p`: a bitset over the visited slides, like them, written in hexadecimal. The first visited slide is the lowest bit of the first digit, four slides to a digit, and trailing zeros are left out.
  - Sixty played slides take 15 characters. The key is left out while no slide has played through.
  - A played slide is always visited, so the bitset needs no slide list of its own. A slide deleted since is dropped on resume.
- **Screen readers** hear the time as "0:12 / 0:30", in the course's numerals.

### Mirroring

Both sliders and the bar take the language's direction, so in Arabic they fill from the right. The speaker icon mirrors with the bar.

### The expiry date

**Format.** `settings.expiresOn`, `YYYY-MM-DD`: the last day the course can be taken.
- The course expires once the learner's local date is after it, on their device clock.
- Changing that clock gets round it, as it did in Storyline. The editor's help text says so.

**The player.** An expired course shows the message in both languages, the learner's first, as an alert. Its text is the player label `expired`, which a course can override.
- The player never creates its LMS bridge: no Initialize, no Commit and no Terminate. So nothing the LMS holds can change.
- It never closes the window.
- It never shows the slides.

**Tested in Moodle (user, 4 Nov).** Two ways an expired course could leave the LMS were compared with the Moodle harness on 4.5 and 5.3, in both standards:
- **none:** never contact the LMS;
- **suspend:** Initialize, set exit to suspend, Terminate, nothing else.

Each expired build was opened by three learners, whose records the harness seeded first: one with progress (incomplete, a location and suspend data), one who passed with 100, and one who never started. What Moodle held before and after:

| Learner | none, 2004 | none, 1.2 | suspend, 2004 | suspend, 1.2 |
| --- | --- | --- | --- | --- |
| With progress | launch time only | launch time only | adds `cmi.total_time` P | adds `cmi.core.total_time` 00:00:00.00 |
| Passed | launch time only | launch time only | adds `cmi.total_time` P | adds `cmi.core.total_time` 00:00:00.00 |
| Never started | attempt 1 with the launch time only; completion incomplete, no grade | the same | attempt 1 with `cmi.exit` suspend and `cmi.total_time`; incomplete, no grade | attempt 1 with **lesson_status completed, completion complete and a grade of 0** |

- **Both versions agree**, 4.5 and 5.3, row for row.
- **Moodle writes `x.start.time` itself** on every launch, before the course runs. For a learner who never started, that opens attempt 1, which shows as incomplete with no grade. Neither way can avoid it. No new attempt was made for the others: everyone stayed on attempt 1.
- **No messages or dialogs:** Moodle showed no warning, alert or dialog in either way, before, during or after, on either version.
- **Decision: none.** It touches nothing Moodle doesn't touch itself. The suspend way adds a session time to every record. In SCORM 1.2 it marks a learner who never started as completed with a grade of 0, because Moodle completes a 1.2 attempt that finishes with no lesson status.
- `e2e/moodle/expiry.spec.ts` keeps the check: the harness builds the sample expired in both standards (`out/expired-*.zip`), and the spec checks the three learners' records stay as they were, apart from Moodle's launch time, with no message.

**Client profiles.** A profile can carry `expiresOn`, usually the contract's end. Applying the profile sets the course's date; a profile without one leaves the course's own date.

**The editor.**
- **Course settings, General:** "Last day the course can be taken", with "No expiry" and the help text.
- **The profile editor:** the same field.

### Outline and guide

- **The outline:** the exported outline's `course` shows `music`, `seekbar` and `expiresOn` as read-only information. An outline can't set them.
- **The guide:** it says these settings are the author's, set in Haoua, and not to be written about on screen.

### Schema 12

A marker migration. An older app would publish such a course without its music, seekbar setting or expiry date.

## Consequences

- Music and expiry need no JavaScript, and an expired course is never a blank or closed window.
- Because an expired course never calls Initialize, an LMS other than Moodle may show the attempt as never started or warn that the course didn't communicate. In Moodle nothing changes but its own launch time, and it shows nothing. The real LMS check is in "Before team rollout".
- "Played once" holds across resume, at a cost of one hex digit per four visited slides in the resume data.
- **Left for later:**
  - a play/pause button;
  - remembering the volume across visits;
  - music per section.
