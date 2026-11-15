# Phase 3 usability test

Five real tasks for 2 or 3 colleagues who build our security-awareness courses, covering what Phase 3 added:
- accessibility: the checks, focus, pausing, zoom and the contrast warning;
- video with captions;
- converting video and sound as they come in;
- emphasis animations.

Watch without helping, note where they hesitate or go wrong, and time each task. Then fix the top issues before the team switches to Haoua.

## Before you start

- **Haoua Studio** installed on the colleague's own Windows machine, at their usual display scaling.
- **A course** in the colleague's projects folder, made from a script, with a few slides, voiceovers and a client profile applied.
- **Files from our real courses**, kept on the colleague's machine, never in the repo:
  - a video as a MOV (or AVI), about a minute long;
  - its captions as a .vtt file in English and a .srt file in Arabic;
  - a folder of studio recordings for two slides, from two different sessions (WAV or MP3).
- **Don't explain the features first.** Say only: "Think aloud; I can't help, but there are no wrong answers."

## The tasks

Give one card at a time. Stop a task after 15 minutes and note how far it got.

1. **A video learners can follow without sound.** "Add this video to slide 3, with its English and Arabic captions. When it finishes, the course should go to the next slide by itself."
   - Watch:
     - Video… with a MOV, and the progress bar while it converts;
     - Properties › Captions, importing a .vtt and an .srt;
     - "When Welcome finishes" in the trigger builder;
     - Preview in Arabic: CC, pause, the seekbar.
   - Done when: in Preview the video plays with captions in both languages, pauses and resumes, and moves on when it ends.
2. **Recordings that sound the same.** "Import the recordings for slides 4 and 5. They were recorded on different days; they should sound equally loud. Stop the import once, then do it again."
   - Watch:
     - Import recordings…, the progress inside the dialog, and Cancel;
     - the report saying what was placed;
     - Course settings › Music and seekbar: 48 kbit/s and "Even out loudness".
   - Done when: every recording is placed, and in Preview one slide's narration isn't louder than the next.
3. **Draw the eye.** "On slide 2, make the padlock icon pulse two seconds after it appears, and make the 'Report it' button glow in the client's accent colour when the narration says 'report'."
   - Watch:
     - Properties › Emphasis: Pulse, after 2 s;
     - Colour pulse, "When a trigger plays it", a cue point and "Emphasise an object";
     - Preview with Windows' "Show animations" off: only the glow.
   - Done when: both play at their moments in Preview, and with animations off nothing moves but the glow still shows.
4. **A course everyone can use.** "Make sure slide 6's text can be read by everyone, and check the course works with the keyboard only."
   - Watch:
     - the contrast warning in Properties, and fixing a colour;
     - the check before publishing (missing alt text, missing captions);
     - Preview with the keyboard only: Tab, Space to pause, Next, a reveal layer opening and closing;
     - Preview zoomed to 200% (Ctrl and +).
   - Done when: Publish shows no contrast or caption warning, and the colleague finished the course in Preview without the mouse.
5. **A format Haoua can't read.** "Add this other video (an HEVC video from a phone, or an old WMV) to slide 7."
   - Watch: what the colleague does with the message that names the format, and whether they know what to ask the video team for.
   - Done when: the colleague can say why it wasn't added and what to do next.

## Afterwards

Ask each colleague:
- Which task felt slowest, and why?
- Where did you expect something to be that wasn't there?
- Was any message unclear (converting, captions, contrast, the format Haoua can't read)?

Record the times and the top three issues per colleague, then send them to Claude Code to fix before rollout.

| Task | Colleague 1 | Colleague 2 | Colleague 3 |
| --- | --- | --- | --- |
| 1. Video with captions | | | |
| 2. Recordings that sound the same | | | |
| 3. Draw the eye | | | |
| 4. A course everyone can use | | | |
| 5. A format Haoua can't read | | | |
