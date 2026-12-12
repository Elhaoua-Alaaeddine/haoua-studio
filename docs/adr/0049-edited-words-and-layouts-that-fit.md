# 0049. Edited words, and layouts that fit their text

Date: 2026-12-12
Status: Decided (user, 12 Dec 2026: Session 3 AI tests on 0.8.2)

## Context

The user's Session 3 tests of AI assistants on 0.8.2. Marking a question, and the quiz changes to approve, worked. Four things didn't:

- **An edit the author asked for was lost.** The author asked for "ماهو" to become "ما هو" in an Arabic title.
  - The outline had the new words.
  - Haoua's lenient matching ignores spacing, so it found the script's passage and put the script's words back.
  - Nothing was listed under Changes to approve.
- **Two titles on one slide.** The script import puts a title box on each content slide. An outline's layout added its own on top of it.
- **Text cut off, and boxes over each other.** Layouts sized every point the same:
  - a box of bullets filled the slot whatever its text;
  - rows with icons were at most 96 px high each.

  So a point made of a heading and a paragraph ran out of its box, worst in Arabic, and over the row below. Nothing said so before Build.
- **"Ready to build 1 slides".**

## Decision

### Words the author asked to change

- **"edited": true.** The guide tells assistants to put "edited": true on any text the author asked to change, in any language:
  - a title, a point, a button, a cell, or a question's part.
  - Haoua doesn't look for that text in the script.
  - It lists it under Changes to approve as "Words not from the script", with the script's closest passage beside the new words.
  - Build waits for its tick, as for any change.
- **Any other difference.** Some text matches the script only leniently and differs from its exact words, beyond spaces at the ends: other spacing, punctuation, diacritics, letter forms or quote marks. Such text is listed under "Words that differ from the script".
  - Each one shows the script's words and the outline's, with a choice: **Keep the script's words** (the default) or **Use the outline's**.
  - It doesn't hold up Build.
  - The messages for the assistant list them too, and say to mark intended edits "edited": true.
- **The check without the window** (`--mcp`) reads "edited" the same way.

### Layouts that fit their text

- **No second title.** Applying a layout replaces the text boxes the script import made, and any other text box the outline doesn't mention whose every line is the slide's script or title. Those boxes are removed, never stacked under the layout's own.
  - When the outline leaves "title" out, to keep the slide's title, the import's title box is reused in the layout's title place.
  - Objects the author added by hand stay: pictures, shapes, buttons, and text that isn't from the script.
- **Points sized by their text, in each language.** The editor measures text as the player draws it, which the schema package can't do. After building, it lays out each outline slide's points, the main slide's and its reveal layers':
  - **Rows with icons:** each row is as tall as its text, with a gap between rows, in each language. The Arabic gets its own heights as well as its mirrored places.
  - **A box of bullets:** as tall as its slot.
  - **Titles and subtitles:** in their slots.
  - **Shrinking:** where the text doesn't fit, it shrinks a point at a time, to 16 px for points and 24 px for titles at the smallest.
  - **What still doesn't fit** is reported.
- **Reported before Build.** The review builds the outline on a copy and fits it there, so what still doesn't fit is listed before Build, per slide and language, as a message the assistant can act on: "Slide 7: the points don't fit in Arabic. Use fewer or shorter points, or move details to reveal layers." It sits with the other problems the course would have once built, which can be copied to the assistant. It doesn't block Build.
- **The same fitting** runs when the outline is built, in the same undo step.

### The guide

- **Capacity:** each layout says how much text it holds, in lines and characters at the usual size, counted in the longer language (usually the Arabic).
- **What a point is:** a point should usually be its heading. Its details are heard in the narration or shown on a reveal layer, rather than written out as a paragraph.

### One slide

"Ready to build 1 slide", "Build 1 slide" and "Built 1 slide", in the singular.

## Consequences

- **The verbatim rule (decision 41, amended by decision 74):** it holds by default. An intended edit is now marked, so lenient matching can't undo it, and a near match can't change the script's words unnoticed.
- **Removed boxes:** a slide's own text boxes holding script text are removed when an outline lays the slide out. The undo step brings them back. Boxes the author made from the Script tab with Put on slide hold script text too, and go the same way.
- **The editor side:** the fitting needs the editor (fonts, the player's drawing), so a check without the window can't report text that doesn't fit.
- **Smallest sizes:** 16 and 24 px are the smallest the layouts use. Text the author shrinks by hand can go smaller, as before.
