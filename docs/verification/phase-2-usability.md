# Phase 2 usability test

Five real tasks for 2 or 3 colleagues who build our security-awareness courses, covering what Phase 2 added: states and the course background, motion, scrolling panels, conditions, music and the seekbar, quizzes, navigation and copy and paste between projects. Watch without helping, note where they hesitate or go wrong, and time each task. Then fix the top issues before the team switches to Haoua.

## Before you start

- **Haoua Studio** installed on the colleague's own Windows machine, at their usual display scaling.
- **Two projects** in the colleague's projects folder:
  - "Source": a course with a click-to-reveal slide whose layer has a recording, and a picture;
  - "Target": a course made from a script, with a client profile applied.
- **A real policy text** of a page or more, in English and Arabic, for task 1.
- **An MP3** to use as background music.
- **Don't explain the features first.** Say only: "Think aloud; I can't help, but there are no wrong answers."

## The tasks

Give one card at a time. Stop a task after 15 minutes and note how far it got.

1. **A policy learners must read.** "Add a slide with this policy. Learners must scroll to the end and tick 'I have read the policy' before they can go on."
   - Watch:
     - New slide › Scrolling policy;
     - pasting the text in both languages;
     - the confirm button and Next waiting;
     - Preview in Arabic, where the scroll bar is on the left.
   - Done when: in Preview, Next and the button work only after the end of the policy, in both languages.
2. **A quiz with review.** "Add three questions: one multiple choice, one where learners tick every right answer, and one slide where learners tick the checkboxes for confidential documents. Then add a result slide that lets learners review their answers."
   - Watch:
     - Multiple response question and its "Right answer" checkboxes;
     - Grade this slide as a question, with conditions on the checkboxes' Selected state;
     - Result slide and Review quiz;
     - Preview with a wrong answer.
   - Done when: in Preview, a wrong answer fails, Review quiz shows each answer marked with the missed right ones, and the LMS log shows the three answers.
3. **The client's look on every slide.** "Put the client's logo in the top corner of every slide except the title slide, and make the reveal buttons on slide 3 show a tick once opened. Next should wait until all of them are opened."
   - Watch:
     - the Course background item, its logo slot, and Hide background on the title slide;
     - the buttons' visited tick;
     - Click to reveal, Next after every point, or a condition on Next.
   - Done when: every slide but the title shows the logo, ticks appear in Preview, and Next waits for all the points.
4. **Movement and sound.** "Make the padlock icon on slide 2 slide in along a curve when its narration says 'lock', fade slide 4 in, add the music quietly under the narration, and stop learners skipping through slides they haven't watched."
   - Watch:
     - motion paths (arc, handles) started at a cue point;
     - the fade transition;
     - Course settings › Music and seekbar, with ducking;
     - the seekbar staying read-only until a slide has played;
     - Preview in Arabic, where the path mirrors.
   - Done when: the icon moves at the cue in both languages, the music dips under the narration, and the seekbar can't skip ahead on a new slide.
5. **Reuse another course.** "Take the click-to-reveal slide from Source and add it to Target after slide 2. Keep the language-choice slide out of Target's menu, and hide Previous on its first slide."
   - Watch:
     - copying in Source, closing it, and pasting in Target;
     - the paste report;
     - the picture and recording arriving;
     - Navigation in the slide's Properties.
   - Done when: the slide plays in Target with its picture, recording and reveal working, the menu has no language slide, and the first slide has no Previous.

## Afterwards

Ask each colleague:
- Which task felt slowest, and why?
- Where did you expect something to be that wasn't there?
- Would you rather build the next course in Haoua or in Storyline?

Record the times and the top three issues per colleague, then send them to Claude Code to fix before rollout.

| Task | Colleague 1 | Colleague 2 | Colleague 3 |
| --- | --- | --- | --- |
| 1. Policy panel | | | |
| 2. Quiz with review | | | |
| 3. Client's look | | | |
| 4. Movement and sound | | | |
| 5. Reuse another course | | | |
