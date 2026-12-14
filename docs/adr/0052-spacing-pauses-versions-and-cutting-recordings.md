# 0052. Spacing, pauses, versions and cutting recordings

Date: 2026-12-14
Status: Decided (user, 14 Dec 2026: Session 3 findings on 0.8.6, for 0.8.7)

## Context

Session 3 findings on 0.8.6:

1. **A false warning.** "The assistant changed the script" fired on slide 9 when only the spacing differed. The course's Arabic script has narrow no-break spaces (U+202F) between words, and the assistant copied them as ordinary spaces.
2. **No-break spaces stop wrapping.** Scripts written in Word carry no-break spaces (U+202F, U+00A0) between words. On a slide they glue words together, so a line can't wrap where it should, in Arabic and in English.
3. **Marks by text length miss the voice.** Audio imported one file per slide has its script parts spread by text length. The marks land near, not on, the pauses where each part starts.
4. **Versions in file names.** A folder with "Slide 5 - ARB.wav" and "Slide 5 - ARB - v2.wav" played both, one after the other: "v2" was read as a part number.
5. **One recording per slide.** A reveal layer can't have its own narration when the slide's narration is one file.

## Decision

### Words, not spacing

- **The changed-script warning** compares the outline's "script" and "slideTitle" with the course's by their words. Any run of spaces counts as one ordinary space; invisible marks (zero-width and direction marks) count as nothing; line breaks still count.
- **A slide sent back as exported** is compared the same way, so an outline whose only change is its spacing changes nothing.

### Ordinary spaces from the script

- **On import**, a no-break space (U+00A0) or narrow no-break space (U+202F) between two words becomes an ordinary space. The import's summary says how many were changed.
- **Courses already imported** keep theirs until the author imports the script again or uses the clean-up.
- **The clean-up:**
  - a notice at the top of the Script tab says how many there are;
  - its button changes them all, in the script and in the course's text, as one undo step;
  - the check before publishing warns about them, its Fix going to the Script tab.
- **No-break spaces elsewhere** stay: at the start or end of a text, or next to another space.

### Pauses

- **Haoua finds the pauses** in a recording with FFmpeg's silencedetect filter. Our FFmpeg build 3 adds it; nothing else changes in the build.
  - A pause is at least 0.3 s quieter than -35 dB.
  - Pauses are found once per recording, when it is converted, and kept with it.
  - Recordings imported before 0.8.7 have theirs found when first needed.
- **Snapping marks.** After a slide's parts are spread across its recordings by text length, each part's start, in each language, moves to the middle of the nearest pause:
  - only a pause within 1.5 s;
  - each pause used once;
  - marks stay in order.
  A mark with no pause close stays where the length put it. The marks stay draggable.
- **The import report** says how many marks were snapped and how many weren't.

### Versions in file names

- **Version words.** "v2", "v 3", "version 2", "final", "new" and "updated" (and نهائي, جديد, محدث) in a file's name are its version. They are not a part number or a label.
- **Two files, one version kept.** When two files are for the same slide and language, and their names differ only by version, the highest is kept: final, then new or updated, then the highest number, then no version. A tie goes to the file changed last. The others are marked removed:
  - they show under "Show removed files", with Bring back;
  - their note says "Older version, replaced by Slide 5 - ARB - v2.wav";
  - a file brought back is remembered and not removed again.
- **A recording already placed** from an older version is replaced by the newer file, keeping its timing, as a changed file is.

### Cutting a recording

- **On the timeline,** a recording's right-click menu offers:
  - **Split at playhead.** It cuts where the playhead is, snapping to the nearest pause within 0.5 s.
  - **Split at pauses…** It offers cut points at the pauses nearest each script part's start, or at every pause of 0.6 s or more when the recording has one part. The author ticks which cut points to use first.
- **Each part is a clip of its own:**
  - it can be dragged along the timeline to add space;
  - **Move to layer…** puts it on one of the slide's layers (a reveal), at its start, with its script parts, marks and captions.
- **Join with next** puts back together a part and the part after it in the same recording on the same layer.
- **Each action is one undo step.**
- **The original file never changes.** A part is the same file played from a point (`fromMs` on the clip, in course.json too), so cutting needs no re-recording and no conversion.
- **Each language's recording is cut on its own.**
- **Replace audio… on a part** replaces the whole recording:
  - each cut moves to the same place in the new file, scaled by its new length, then to the nearest pause within 1.5 s;
  - cuts that found no pause are listed by part as needing a check;
  - the parts after a part that changed length move by that difference, as a replaced recording's do.

## Consequences

- **The player** plays a clip from its `fromMs`, and stops it at its end. A course without parts plays as before.
- **The editor's timeline** plays a part from its own point too, and the caption editor shows a part's own stretch of the recording.
- **The outline, export and translation table** don't change.
- **FFmpeg build 3** (`ffmpeg-9.0.2-haoua3`) is built by the FFmpeg workflow and pinned by checksum. The installer's notices and the source next to it follow the pin.
- **Tests** use synthetic recordings with known pauses, in Rust with the real FFmpeg build and in Playwright with the in-memory platform.
