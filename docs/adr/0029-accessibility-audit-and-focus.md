# 0029. Accessibility: automatic checks, focus, names and contrast while editing

Date: 2026-11-10
Status: Decided (user, 12 Nov 2026, with option A for pausing and for zoom)

## Context

Our courses are compliance training, where accessibility is a requirement. The player and editor were built keyboard-first with names in both languages, but nothing checked them against WCAG 2.2 AA end to end. Phase 3 starts with that (stage X), so the checks guard everything built later, video controls first.

The user approved axe-core as a test-only exception under MPL-2.0 (10 Nov). It must never reach the editor's or the player's shipped code.

## Decision

### Automatic checks on every push

- **axe-core 4.14** is a root devDependency, injected into the page by Playwright from `node_modules`. It runs the rules tagged WCAG 2.0, 2.1 and 2.2 A and AA, after animations have finished, so it never measures a dialog halfway through fading in.
- **The player** is checked in all three browsers:
  - every slide of the sample in English and Arabic;
  - the menu and a reveal layer;
  - quiz feedback and a failed result;
  - a scrolling panel.
- **The editor** is checked on its main screens, side tabs and most-used dialogs.
- **Any violation fails the test,** with lines that name the rule, the impact and the element.
- **The licence check** allows axe-core's MPL-2.0 only in the full tree. A second pass over the shipped packages (the editor's and the player's production dependencies) has no test exceptions, so axe-core can't reach shipped code unnoticed.

### What the checks found, and the fixes

The player had nothing to fix. In the editor:

- **Label in name.**
  - The language buttons ("EN", "ع") are named "EN, edit in English".
  - Slide rows are named by what they show. The visible number, title and badges are hidden from screen readers, and a visually hidden "Slide 2: Title, needs Arabic" stands in.
  - Layer rows read "Name, 3 objects", with a space before the count.
  - The translation table's rich cells are named by their text, then what the button does.
- **Nested interactive.** The timeline's start and end handles were buttons inside the bar's button. They are now siblings of the bar, with 24 px targets (target size, 2.5.8).
- **Hidden but focusable.** Radix's modal menus hid the rest of the window with `aria-hidden` while leaving it focusable. Dropdown and context menus are now non-modal. They still close on Escape and on a click outside, and focus still returns to the trigger.

### Focus and announcements in the player

- **Slide announcements.** A polite live region (`role="status"`) says "Slide 3 of 5: Title" in the learner's language whenever the slide changes after the course has started.
- **Slide changes.** Focus stays where it is when it can, so Next pressed from the keyboard stays on Next. When the control that had focus is gone, hidden or disabled (a button on the old slide, or Next on the last slide), focus moves to the new slide itself. The next Tab then reaches the slide's first control, not the top of the page. The slide shows no focus ring; its controls keep theirs.
- **Layers.**
  - Each layer remembers what had focus when it was shown.
  - When the layer closes with focus inside it, focus goes back to that control. If the control is gone, hidden, disabled or inert, focus goes to the slide.
  - Feedback layers keep moving focus inside, as before.
- **Focus outside the course.** When the course's page doesn't have focus (the learner is in the LMS around it), focus is never moved.
- **Page title.** The page is titled by the course, in the learner's language, alongside `<html lang dir>`.
- **Narrow windows.** The bar wraps onto more rows instead of scrolling sideways. At 320 px wide it was 757 px wide. It is unchanged at normal widths, so decision 27's layout holds (reflow, 1.4.10).

### Contrast while editing

The pre-publish check's contrast measure (each text box's least readable colour against its fill, or what it sits on, else the white slide) is now shared as `textContrasts(slide)`. Properties uses the same measure to warn while a text box is selected. The two can't disagree. As before, it is a warning only, colours never change by themselves, and text over a picture isn't measured.

### The manual review

`docs/verification/wcag-2.2.md` goes through every WCAG 2.2 A and AA criterion for the player: pass, author's responsibility or not applicable. It found two failures, no pause (2.2.1, 2.2.2) and zoom not enlarging the slide (1.4.4). The user chose option A for each (12 Nov), and both are built, below.

Screen-reader passes with NVDA and VoiceOver in both languages are in Before team rollout.

### Pausing (added 12 Nov)

- **A play/pause button** is first in the bar's media slot. It is named by what a press does, "Pause" or "Play", from two new player labels that courses can reword like the others (Arabic: إيقاف مؤقت and تشغيل).
- **Pause holds everything that runs by itself:**
  - the slide's timeline and each open layer's, so nothing appears, no cue point or timeline-end trigger fires, and a slide that moves on at its end waits;
  - voiceovers, with the caption being read left up;
  - the music;
  - animations and looping motion, stopped where they are.
- **Play carries on exactly from there:** each timeline from its position, the voiceover from the same moment, animations from the same frame.
- **The learner stays free while paused:** clicking, answering, opening layers and moving the seekbar all work. A layer opened while paused shows what it has at its start and waits. The seekbar moves the held position.
- **A pause is for the slide it was pressed on.** A new slide plays. A language switch stays paused, at the segment being heard.
- **Layers that pause the slide** (stage Q) work with it: when such a layer closes while the learner has paused, the slide waits for Play.
- **Space** pauses and plays only when focus is on no control. On a button, link, field, choice, slider, scrolling panel, dialog or clickable object, Space is theirs.
- **Nothing is saved:** a course resumed later from the LMS plays.
- **Video** (stage Y) will use the same button.

### Zoom (added 12 Nov)

- **At the zoom the course opened at,** the slide fits its window, as before.
- **Zoomed in,** the slide keeps the scale it had when it last fitted. A CSS pixel is then larger by the zoom, so the slide is exactly that much larger on screen. It scrolls inside the player, and the scrolling area takes keyboard focus.
- **Telling zoom from a smaller window:** zoom changes the pixel ratio and, with it, the width in CSS pixels of the window or frame. A ratio change with the same width (another screen, a fixed-size frame) adds nothing.
- **Scrolling in Arabic:** the scrolling area runs left to right in both languages, since the stage is placed from the top left; the stage carries the language's direction itself.
- **In Moodle's frame** (4.5 and 5.3) the slide is twice the size at 200%, checked by `e2e/moodle/zoom.spec.ts`.
- **Two limits:** a course opened while already zoomed fits at that zoom, and desktop Safari doesn't change the pixel ratio when it zooms, so it still fits there.

## Consequences

- New pages and controls are covered as soon as a test opens them: video controls in stage Y get checked when their tests show them.
- Editor tests can no longer find slide and layer rows by their `aria-label` attribute. They use the accessible name instead.
- With non-modal menus, a click on a menu trigger while a menu is still closing (about 0.3 s) is lost. Tests wait for the menu to close first. For people the effect is the same as before, when the modal overlay swallowed that click.
- axe-core covers only part of WCAG. The review and the screen-reader passes cover the rest, and the review must be repeated when the player changes shape (new controls, video).
