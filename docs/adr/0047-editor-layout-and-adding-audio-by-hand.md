# 0047. The editor's layout, and adding audio by hand

Date: 2026-12-10
Status: Decided (user, 10 Dec 2026: Session 3 findings on 0.8.0)

## Context

The user's first Session 3 findings on 0.8.0, at 100% and 150% Windows scaling:

- The menus sat at the end of the top bar, where most Windows apps don't put them.
- The insert buttons took a toolbar row of their own, two or three rows deep at 150%.
- The slide list, the right panel and the timeline had fixed sizes.
- Tabs were squeezed: the right panel showed "Scrip", and the slide list's "Question banks" wrapped onto two lines.
- An Arabic title showed its full stop on the wrong side.
- Import audio… is the main way in for recordings (ADR 0046), but there was no plain way to put one file on a timeline without its matching and checks.

## Decision

- **The top bar.** It starts with the menus and the dialogs that work like menus: Project, Course settings, Translations, Variables, Help and Keyboard shortcuts. Their words always show; they have no icons. Undo and Redo come next, then the course's name and its save status. Preview, Publish, the EN | ع switch and Compare stay at the end. The Project and Help menus open from their start.
- **One Insert button.** Everything that can be added is in its menu, each item with an icon and its name, in three groups:
  - text box, picture, video, icon, illustration;
  - rectangle, ellipse, button, hotspot, scrolling panel, table;
  - the client's logo and ours.

  Beside it, one click away, are Format painter, Animation painter and Mirror for Arabic as icon buttons with tooltips. The selected picture's tools follow in the same row. The row is always one line: when it doesn't fit, it scrolls sideways. A menu was chosen over a panel of icons because it is keyboard-operable as it stands and needs no new component. The insert buttons had no keyboard shortcuts, so none are lost.
- **Resizable panels.**
  - **Which edges:** the slide list's end edge, the right panel's start edge and the top edge of the timeline and layers.
  - **Using them:** drag an edge, or Tab to it and use the arrow keys (16 px a press, 64 with Shift, Home and End). Double-click or Enter puts the panel back to its first size.
  - **Remembered:** sizes are kept on the computer, not in the project, since the same course is edited on screens of every size.
  - **Limits:** each panel has its own minimum and maximum, and a share of the window it can't exceed (the slide list 30% of the width, the right panel 45%, the bottom panel 55% of the height), so the stage is never squeezed away. The slide list's thumbnails grow and shrink with it.
- **Tabs keep their words.** A tab is as wide as its words and never narrower. A panel can't be narrower than its tabs, whether dragged or not. A quiz slide's fifth tab widens the right panel by itself. The same applies to the tabs in dialogs.
- **Arabic fields are right to left.**
  - **Fields:** a field in a language takes that language's direction, whatever it starts with. An Arabic sentence starting with a Latin word or a number used to be laid out left to right, with its full stop on the wrong side. Fields of no set language, such as names and Find, still take their first letter's direction.
  - **Slide list:** titles show in their language's direction too.
- **Add audio…** on the timeline, and sound files dropped from Explorer onto the timeline, are the plain way in:
  - **No checks:** nothing is matched or checked.
  - **Where it goes:** each file is converted as recordings are, then goes on the slide or layer being edited, in the language shown, at the playhead. Several files go one after another.
  - **Undo and captions:** adding is one undo step. The recording has no captions until the author writes them with Edit captions….
  - **On a recording:** a sound file dropped onto a recording still replaces it (ADR 0046).
- **Narrow timelines.** When the timeline is narrow, as at 150% beside a quiz slide's five tabs, its title shortens to "Timeline". Cue point and Add audio… then show as icons with their tooltips.

## Consequences

- No schema change, and nothing new in published courses.
- Tests that clicked an insert button now use the Insert menu, through one helper.
- The user guide describes the new top bar, the Insert menu and the panel edges.
