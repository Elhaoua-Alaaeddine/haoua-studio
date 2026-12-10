# 0046. Importing the audio we already have

Date: 2026-12-08
Status: Decided (user, 8 Dec 2026)

## Context

Haoua matched recordings to the script by code: the recording list told the studio to name each file after its part, such as `S04_03_en.mp3` (ADR 0020), and ADR 0044 sent that list to the studio right after review. But our audio comes before the course. It is recorded from the reviewed script before Haoua sees it, and how it is split depends on who recorded it.

Our files are named by slide and language, loosely. Spacing, hyphens and capitals vary. The language is a word such as ENG or ARB. A slide can have several files, by speaker or "narrator 1, 2, 3", and a speaker's name can differ between the languages. Not every slide has audio, and the naming isn't always consistent.

## Decision

The user's brief (8 Dec):
- **Importing the audio we have is the main path** (Project › Import audio…). The recording list stays, as an option.
- **A forgiving matcher.** Case, spaces, hyphens and underscores don't matter.
  - **The slide:** "Slide N" or "SlideN", "Intro" or "Intro Slide", "QN" or "Question N". These are matched to the script's own slide numbers ("Slide 4" is the slide whose heading in the script was Slide 4). Arabic الشريحة N and السؤال N count too.
  - **The language:** ENG, EN or English, and ARB, AR or Arabic, also written in Arabic.
  - **The rest is a label:** a speaker, or a part number.
  - **Files named by our own codes** (`S04_03_en`) still go to their parts.
- **A review table before anything is placed:**
  - each file, with its slide, language and order on the slide, all editable;
  - files it couldn't match, for the author to assign;
  - slides with audio in only one language, flagged;
  - files for a scenario video slide, marked "for the scenario video" and not placed.

  Nothing changes until Place, which is one undo step.
- **Several files on one slide** play one after another, in the order shown: files with a number in their name first, by that number, then the others by name. The author can move them on the timeline.
- **Clips aren't tied to the script's parts by name.** A slide's parts heard on the slide are spread across its audio by the length of their text, in each language separately. Points and captions follow them. The author drags the parts' marks to the voice, and can fix the captions in the caption editor, which now works on recordings too.
- **Always editable by hand:**
  - on any recording on the timeline: Replace audio… (or drop a file onto it), Edit captions…, and Remove;
  - moving it, by dragging.

  Replacing keeps the slide's timing where it can: the recording's marks and captions stretch to its new length, and the recordings after it move by the difference. Haoua says what moved.
- **Importing a folder again** offers to replace only the files that changed, known by their size and date. That's how a client's copy is adapted when they ask for different terms.
- **Corrections are remembered** in the project:
  - a file the author moved to another slide, or assigned, by its name without the language;
  - a file whose language was corrected, by its whole name.

  The next import with the same naming gets them right.

## Consequences

- No schema change. A recording gains optional fields: its label, the file it came from (name, size, date), and its own captions once edited. The project remembers corrections in its metadata. Older apps ignore all of these.
- Parts heard on a layer (a reveal) aren't spread across the slide's audio. A layer's recording is still added by its code, or by hand.
- The recording list, and ADR 0044's sending it to the studio right after review, become an option: for a studio that records after Haoua has the script.

## Amended 9 Dec 2026 (user)

Our click-to-reveal slides can have a recording per reveal. In the review table, a file can go to one of its slide's layers instead of the slide itself. It plays on that layer's timeline, after what the layer already has, with the parts of the script heard on that layer spread across it. The choice is remembered like the other corrections, by the file's name without its language. A file named by our code still goes to the layer its first part is heard on.

## Amended 10 Dec 2026 (user, Session 3 findings on 0.8.0)

- **Any file can be removed from the import.** Every row in the review table, including files still to assign, has an ×. A removed file isn't placed, and it is remembered by its whole name, so importing the same folder again doesn't offer it. "Show removed files" lists them, each with Bring back. When the only change is files removed or brought back, the button reads Save.
- **Files for a scenario video aren't shown at all.** This replaces "marked 'for the scenario video' and not placed". A scenario video slide isn't offered in the slide choices either. Both apply unless the slide's "The studio records its voices" is on: then its files are offered like any other's.
- **"Slide Intro" reads as the intro, like "Intro Slide".** The word "slide" on either side of Intro is part of the name, not a label. Names written together, such as "SlideIntro", are split where a capital starts a word. The intro slide is the first slide whose heading or title, in English or Arabic, says Intro or Introduction anywhere: "Slide 1 - Introduction" counts.
- A plain way in, Add audio… on the timeline, is in ADR 0047.
