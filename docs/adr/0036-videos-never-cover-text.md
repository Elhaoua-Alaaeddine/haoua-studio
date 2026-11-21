# 0036. A video never covers text

Date: 2026-11-21
Status: Decided (user, 21 Nov 2026)

## Context

Stage AC let inserted pictures, illustrations and videos take a free picture place in the slide's layout. The repeated dry run (AC12) found what that left: on a slide whose layout has no picture place, such as Title and text, an inserted video landed over the text. Choosing a layout with a picture place then placed it. The user decided on 21 Nov that a video never lands over text.

## Decision

When a video is added to a slide, by Insert › Video… or by dragging a file in:
- **A layout with a free picture place:** the video takes it, as before.
- **A layout with no picture place:** the slide changes to the nearest layout that has one, keeping its text:
  - Title and text, and Title and two columns, become Title, points and an illustration;
  - Section title becomes Picture and text.

  A second text column goes under the first, so no text is left in the picture place. The video takes the picture place, before any picture the slide already has. The change is its own undo step, and the notice bar says "Layout changed to … · Undo".
- **No layout, every picture place taken, or a layer:** the video stays where it was put, at its own size, if it covers no text. Otherwise it moves to a free area: at its own size if one fits, else the widest that does, down to 160 pixels wide. A slide with no free area takes Title, points and an illustration, with the same note.
- **Arabic:** the Arabic placement is checked on its own. Layouts mirror Arabic by themselves. A video placed freely keeps its Arabic place if that covers no Arabic text, else takes the English place mirrored, else a free area of its own.
- If the text no longer fits its narrower box, the overflow warning and its fixes (stage AC) take over.

## Consequences

- An author can't end up with a video over its slide's text by adding it.
- A slide's layout can change without the author asking. The note says so at once, and Undo puts it back. After that the video is where it was put, over the text, as the author chose.
- Moving or resizing a video by hand afterwards is not checked: the author places it where they want.
