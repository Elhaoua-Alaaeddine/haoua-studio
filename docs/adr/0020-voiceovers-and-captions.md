# 0020. Voiceovers and captions

Date: 2026-10-31
Status: Proposed

## Context

Our Storyline courses use 193 MP3 files across the five inventoried courses. They have 60 caption files, only one of them Arabic. The voice studio records from a script, and Haoua never makes audio.

Stage N (the Phase 1.5 proposal, and the user's brief of 31 Oct) asks for:
- **Naming:** our recording file names, with the studio's naming addable later without code changes.
- **Recording list:** an export for the studio.
- **Folder import:** with the files that didn't match listed.
- **Timing:** bullets entering on their clip's start, and the Arabic re-timing itself to the Arabic audio, all on the stage L timeline.
- **The Start overlay** whenever the browser blocks sound.
- **Captions** from the script text in both languages, with a CC button.
- **Tests** with generated clips only, never speech.

## Decision

**Recording names.**
- **Ours:**
  - one segment: `S04_03_en.mp3`;
  - a range: `S04_02-03_en.mp3`;
  - a whole slide: `S04_en.mp3`.
- **Where the patterns live.** `packages/schema/src/recording-names.json` holds the patterns, the language words and the accepted extensions (MP3, M4A, WAV).
- **Tokens.** Patterns are written with `{slide}`, `{slideNumber}`, `{n}`, `{to}` and `{lang}`.
- **The studio's naming** is added there as another pattern, with no code change.
- **Matching** ignores capitals and the extension, and the first pattern that matches wins.

**The recording list.**
- Project › Export recording list… writes an Excel workbook with the existing `haoua-sheet` writer.
- Each segment is a row: its code, slide, English and Arabic text, and the two file names to use.

**The import.**
- Project › Import recordings… asks for a folder. A new command lists the audio files directly in it.
- **What it shows first:**
  - each file matched to its slide and segments;
  - the files that didn't match, each with its reason: an unknown name, segments the course hasn't got, or a second recording of the same segments.
- **Importing.**
  - Each file is copied into the project's content-addressed assets. The store now accepts MP3, M4A and WAV.
  - The browser's decoder measures each file's length. There is no FFmpeg in Phase 1.5, so files ship as the studio delivered them.
  - Recordings go on their slide's base layer, one after another in script order in each language. A new recording of the same segments replaces the old one.
  - One undo step.
- **The report** lists the segments still without a recording in a language, each with Go to.

**Clips in the course.**
- **Storage.** A clip records its slide, layer, language, asset, file name, start, length, the codes it covers, and where each later segment starts in it. Those starts are estimated from the length of each segment's text until the author moves them.
- **A top-level map.** Clips live in a map of their own, as segments do (ADR 0017), so older courses need no change and two devices can't collide.
- **Undo** follows the map.
- **Deleting** a slide or a layer removes its clips.
- **course.json.** Each layer has `audio`: the language's clips, with their segments' times and their captions.

**Timing to the voiceover.**
- **An object can start with a segment** (`startsWith: {segment, offsetMs}`).
- **A text box's points can each enter when their segment is heard** (`byParagraph.bySegment`). The export matches each paragraph or list item to the slide's segment of the same text, so boxes made with Put on slide match without any bookkeeping.
- **One pure function resolves it per language.** `resolveSlideTiming`, in course-format, works out start times from that language's clips and lengthens the timeline to fit them. The player, the editor's timeline and the stage's playhead all use it, so the Arabic re-times itself to the Arabic audio.
- **Without a recording** in a language, the object keeps its own time.
- **"Time each slide's text to its recordings"** is on by default during import. It ties each text box made from the script to its first segment, and makes its points enter with their segments when it holds more than one.
- **Properties** has "Starts" (a segment and an offset) and "Each point when its segment is heard".

**The timeline.**
- **An audio row** shows the clips of the language being edited, with their lengths.
- **Clips** can be dragged or moved with the arrow keys, and Delete takes one off the slide.
- **Segment marks.** Each later segment has a mark to drag or move with the keys.
- **Objects tied to a segment** show a link and follow their clip. Moving one changes its offset, so the other language follows its own recording.
- **Snapping.** Clip ends and segment starts snap.
- **Play** plays the language's clips along.

**The player.**
- **Playback.** Clips play at their times with HTML audio, so no dependency is needed. A new slide or a hidden layer stops them.
- **The Start overlay** (user, 21 Oct) covers the slide when the browser would block sound.
  - Firefox says so outright (`getAutoplayPolicy`).
  - In Chromium and Safari, it's when the learner hasn't clicked or pressed a key yet (`userActivation`).
  - Where neither says, the first clip the browser refuses brings the overlay.
  - The button is labelled in the learner's language and works with Space and Enter. Starting plays the slide from its beginning with sound.
  - Slides without sound never show it.
- **Captions.**
  - Each segment's text is split into rows of at most 42 characters, two rows to a caption, with a sentence's end closing its caption.
  - Captions share the segment's time by their length. That is an estimate, without speech recognition, and moving a segment's mark moves its captions.
  - They show under the slide's content, in the language heard and its direction.
  - The CC button in the bar (the slot decision 27 kept) shows and hides them. It appears only when the course has captions.
  - Packages also carry each clip's captions as WebVTT at `captions/<clip>_<language>.vtt`.
- **A language switch mid-slide** carries on from the segment being heard, at that segment's start in the new language's recording.
- **New player labels:** "Start" / "ابدأ" and "Captions" / "التسميات التوضيحية". Courses can override them like the others.

**Schema 7.** Clips, `startsWith` and `bySegment` are new: nothing older changes. The version stops older apps from editing a course that has them.

## Consequences

- **The studio's naming** is a data change in `recording-names.json`, once it is known. That is in "Before team rollout".
- **Timing is estimated.** Segment starts within a range clip and caption times are estimated by text length until the author moves the marks. Speech alignment would need speech recognition, which isn't planned.
- **Layers.** Recordings go on the base layer. Objects on a layer can tie only to clips on the same layer, so moving a clip to a layer is still to come.
- **Duplicating a slide** doesn't copy its recordings: the copy's script has new codes.
- **Encoding.** Without FFmpeg, recordings are not re-encoded or normalised. The current courses publish audio at 48 kbps, so the studio should deliver files at the size wanted. FFmpeg is Phase 3.
- **Tests** use generated WAV silence and tones of known lengths, and in the browser tests a page that blocks sound until a click, because Playwright's browsers allow it. A test with real recordings is in "Before team rollout".
