# 0030. Video with captions

Date: 2026-11-14
Status: Decided (user, 15 Nov 2026: the bar as the video's controls; "when the video finishes" added; looping to the backlog)

## Context

Three of our five courses use video: 26 videos in all (`docs/INVENTORY.md`). Haoua had no video object, so those courses couldn't be rebuilt. The same courses have 60 caption files, 59 English and 1 Arabic, so the editor also has to say when a language's captions are missing.

The user approved stage Y on 10 Nov (`docs/proposals/phase-3.md`) and added on 12 Nov that video uses the bar's play/pause control built in stage X. FFmpeg comes in stage Z; until then Haoua can't convert video.

## Decision

### The video object

- **A new object type, `video`,** on any layer, placed and sized like a picture, with alt text, a tab order and a place on the timeline like every object.
- **MP4 only** (`.mp4`, `.m4v`), H.264 video with AAC sound, which every browser our learners use can play. The editor loads each file in the webview that will play it. A file it can't play (another codec inside an MP4, or not a video) is refused when it is added, in words that say what is needed. Converting other formats waits for FFmpeg (stage Z).
- **A version per language.** One file serves both languages unless a language has its own, as pictures do (ADR 0003).
- **A poster.** When a video is added, the editor keeps a frame from about one second in as a picture in the project, so the slide shows something before the video plays. When the webview won't hand the frame over, the video shows its own first frame.
- **Size and length** come from the file and are kept on its asset record. A timeline shorter than a video added to it is lengthened to hold the video.
- **Fit:** inside its frame (the default), or filling it with the edges trimmed.
- **"Play without sound"** for silent or decorative video.

### Controls: the player's bar

A video has no control strip of its own. The bar under the slide is its controls, which keeps one set of controls on screen, named in the learner's language, mirrored in Arabic, and already checked for accessibility in stage X:

- **Play/pause** (and Space) pauses and plays it with everything else on the slide.
- **The seekbar** moves through it, since it plays on the slide's timeline.
- **Volume** sets its loudness, and **CC** shows its captions.

A control strip on the video itself is an option we left out; see "What we left out".

### When it plays

- **With the slide** (the default): it starts at its place on its layer's timeline and follows the seekbar. Moved to before its start, it waits; past its end, it shows its last frame.
- **When a trigger plays it:** two new trigger actions, "play a video" (from its start) and "stop a video" (back to its start), as Storyline's play and stop media.
- **Pause and Play** (stage X) hold a video and carry on from the same frame. A video asked to play by a trigger while the learner has paused ends the pause.
- **A language switch** carries on at the same moment in the other language's file.
- **Hidden** (its layer closed, or hidden by a trigger), it stops.
- **Sound.** When the browser blocks sound until the learner does something, a slide whose video has sound waits behind the Start overlay, as a slide with a voiceover does (ADR 0020). The music goes down under a video with sound, as under a voiceover (ADR 0025).
- **Nothing about a video is kept for resume.** A resumed slide plays its video from the start of the timeline, as it does everything else.

### Captions

- **Per language, from a file:** WebVTT (`.vtt`) or SubRip (`.srt`), imported in Properties for each language. Styling, positions and speaker names in the file are dropped: captions show in the player's caption strip, as voiceover captions do, switched by the same CC button.
- **Stored in the course,** not as files, so they travel with the project, merge like the rest and undo.
- **Unicode only.** A caption file that isn't UTF-8 or UTF-16 is refused with how to save it as UTF-8. Guessing an old Arabic encoding risks showing wrong letters to learners.
- **Cues that can't be read** (a broken time, an end before its start) are left out, and the editor says how many.
- **In the package** each language's captions are also written as `captions/<video id>_<language>.vtt`, like voiceover captions.
- **No caption track on the video element:** the player times captions from the video's own clock and shows them in its strip, so they look the same in every browser.

### The check before publishing

- **Error:** a video with no file for a language.
- **Warning:** a video with sound and no captions in a language, for each language (WCAG 1.2.2).
- **Warning:** a voiceover with no captions in a language.
- **Warning:** a video without alt text, like any picture.
- **Error:** a play or stop action whose video is gone.

### The outline format and the AI guide

- An exported outline lists the project's videos by file name (`videos`).
- A slide can name one in `video`, in a layout's picture place, where an illustration would go. It plays with the slide, and the slide is made long enough to hold it.
- An assistant can only use a video the project already has. A name it doesn't have is a problem in words, with the names it does have.

### In the app and the package

- **The preview** serves project files in byte ranges, at most 4 MB an answer, so a video can be moved through and a long one is never read into memory whole. The sandbox headers are on those answers too.
- **The package** stores MP4 as it is. Deflating it again takes time and saves nothing.
- **Schema 15.** An older app can't open a course with videos; it says to update.

## What we left out

- **A control strip on the video itself.** The proposal said "its own controls"; the user then said video uses the bar's play/pause. We read that as: the bar is the video's controls. If a course needs controls on the video (two videos on one slide, each worked separately), that is a later addition.
- **Looping.** In the checklist's backlog (user, 15 Nov).

## Added on 15 Nov

- **"When a video finishes"** is a trigger event (the user: "when the video ends, jump to the next slide" is a common pattern in our courses). It runs when the video plays to its end, whether the timeline or a trigger started it; not when it is stopped or paused, and not when the seekbar moves past it.

## Consequences

- The three video courses can be rebuilt once their videos are MP4. Other formats need stage Z.
- **Large videos use memory when publishing.** The packager holds every file in memory while it builds the zip. A course with several hundred megabytes of video will use that much memory to publish. Stage Z, which deals with long media and progress, should make the packager stream large files.
- **Tests.** The end-to-end tests play a generated three-second MP4 (`e2e/test-video.ts`, made by `scripts/make-test-video.mjs`). Playwright's WebKit on Windows can't decode MP4, so playback is tested in Chromium and Firefox; the generated file has no length in its header, so moving through it is tested in Chromium only. Safari, and Firefox with an ordinary MP4, are in Before team rollout.
- The CC button is now named "CC, Captions": it showed "CC" while named only "Captions", which the accessibility check caught once a test course had captions.
