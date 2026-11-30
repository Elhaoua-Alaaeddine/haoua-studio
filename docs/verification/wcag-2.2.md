# WCAG 2.2 AA review

Stage X, 10 Nov 2026 (ADR 0029); updated 12 Nov, when the two open findings were fixed, and 14 Nov for video (stage Y, ADR 0030). This covers the **player**, which learners use, in English and Arabic. The editor's main screens get the same automatic checks, and its own notes are at the end.

## How it was checked

- **Automatically, on every push.** axe-core 4.14 (a test-only dependency) checks the WCAG 2.0, 2.1 and 2.2 A and AA rules it can test.
  - **Player** (`e2e/player/axe.spec.ts`), in Chromium, Firefox and WebKit:
    - every slide of the sample in both languages;
    - the menu and a reveal layer;
    - the feedback after a wrong answer and a failed result, in Arabic;
    - a scrolling panel.
  - **Editor** (`e2e/editor/axe.spec.ts`):
    - the main screen with each side tab, an object's properties, the Question and Result tabs, and the Help menu;
    - the dialogs: Course settings with each tab, Publish, Translations, Variables, Keyboard shortcuts and Preview;
    - the home screen, New project and Client profiles.
- **Behaviour tests.** These cover keyboard order, visible focus, reduced motion, focus on slide change and on layers (`e2e/player/focus.spec.ts`), the slide announcement, pausing (`e2e/player/pause.spec.ts`) and zoom (`e2e/player/zoom.spec.ts`, and `e2e/moodle/zoom.spec.ts` inside Moodle's frame).
- **By reading the code and trying it,** for the criteria below that no tool can judge.
- **Still to do by people** (Before team rollout): screen-reader passes with NVDA (Chrome and Edge) and VoiceOver (Safari), in both languages.

axe-core found nothing in the player. In the editor it found label-in-name, nested-interactive, target-size and aria-hidden-focus problems; all are fixed (see ADR 0029).

## Results, player

**Pass** means it meets the criterion as built. **Author** means Haoua gives authors the means and a check, but the course's content decides. Nothing is open: the two findings of 10 Nov are fixed (see the end).

| Criterion | Result | How |
| --- | --- | --- |
| 1.1.1 Non-text content | Author | Alt text per language and a Decorative switch on every picture, icon and illustration; the pre-publish check warns when both languages lack alt text |
| 1.2.1 Audio only | Author | Narration comes with captions from the script (stage N), and the slide's text is on screen |
| 1.2.2 Captions | Author | A video takes captions per language from a WebVTT or SubRip file, shown in the caption strip with CC. The check before publishing warns about a video with sound, or a voiceover, that has no captions in a language |
| 1.2.3 and 1.2.5 Audio description | Author | Haoua has no separate description track. A video that shows something its sound doesn't say needs it said in the narration or on the slide; the alt text names the video |
| 1.3.1 Info and relationships | Pass | Lists and paragraphs are real lists and paragraphs. Choices are a radio or checkbox group named by the question. Layers that need an answer are dialogs. The bar is a named navigation landmark |
| 1.3.2 Meaningful sequence | Pass | Reading and Tab order follow the slide's tab order (Properties › Tab order), then the bar |
| 1.3.3 Sensory characteristics | Author | Nothing in the player depends on shape or position alone |
| 1.3.4 Orientation | Pass | The stage fits either orientation |
| 1.3.5 Identify input purpose | Not applicable | Courses don't ask for personal data |
| 1.4.1 Use of colour | Pass | Right and wrong answers show a tick or cross and say so in words. Visited buttons show a tick and say "Visited". Links are underlined, not marked by colour |
| 1.4.2 Audio control | Pass | Music has a mute button, and music and voiceovers share a volume slider |
| 1.4.3 Contrast (minimum) | Author | Checked three ways: axe on the sample; the pre-publish check on every text box against its fill or what it sits on; and, from stage X, a warning in Properties while editing. Text over a picture can't be measured, and stays the author's call. The player's accent colour is checked against white |
| 1.4.4 Resize text | Pass | Zooming the browser in makes the slide larger than its window, with scrolling: at 200% it is twice the size on screen, text and all, in a window and in Moodle's frame (tested in both). The bar and captions grow too. Two limits are in "Zoom, in detail" below |
| 1.4.5 Images of text | Author | Text is real text; authors are told to avoid pictures of text |
| 1.4.10 Reflow | Pass with the 2D-layout exception | A slide is a fixed two-dimensional layout, which the criterion exempts. The bar wraps at 320 px without scrolling sideways |
| 1.4.11 Non-text contrast | Pass | The focus ring is 3 px in the accent colour, which the pre-publish check holds to 4.5:1 against white. Radio and checkbox controls are the browser's own |
| 1.4.12 Text spacing | Author | Slides are a fixed layout: text given extra spacing by a learner's style sheet can outgrow its box. Authors leave room in text boxes |
| 1.4.13 Content on hover or focus | Pass | No custom tooltips; only the browser's own titles |
| 2.1.1 Keyboard | Pass | Every control, including click-to-reveal objects that aren't buttons, works with Enter and Space; the seekbar and volume with arrow keys |
| 2.1.2 No keyboard trap | Pass | A feedback layer keeps Tab inside it until its button closes it, as a dialog should; the menu closes with Escape |
| 2.1.4 Character key shortcuts | Pass | Space is the only one. It pauses and plays only while focus is on no control, so it never takes the key from a button, choice, field, slider or scrolling panel |
| 2.2.1 Timing adjustable | Pass | The bar's play/pause button, and Space, hold the slide's timeline for as long as the learner wants, so a slide that moves on by itself waits. A timed quiz (Phase 5) offers ten times its limit 20 seconds before the end, in a dialog answered with one key or click; an author may turn that off only with a reason, which the course's accessibility statement gives (the essential exception; ADR 0041, 0042) |
| 2.2.2 Pause, stop, hide | Pass | The same pause stops looping icon and illustration motion, animations mid-flight, emphasis (stage AA, at most 3 plays of 5 s), voiceovers and music. Reduced motion still stops motion altogether |
| 2.3.1 Three flashes | Pass | No effect flashes. An emphasis's colour pulse (stage AA) lasts at least half a second, so it never pulses more than twice a second |
| 2.4.1 Bypass blocks | Pass | The slide comes first in the Tab order and the bar is a landmark |
| 2.4.2 Page titled | Pass | The page is titled by the course, in the learner's language (from stage X) |
| 2.4.3 Focus order | Pass | From stage X, focus moves to the new slide when the control that had it is gone, and back to the opener when a layer closes |
| 2.4.4 Link purpose (in context) | Author | Buttons are named by their text or alt text. Links in slide text (Phase 5) are named by their words, which the author writes, and say "(opens in a new window)" in the learner's language |
| 2.4.5 Multiple ways | Not applicable | A course is a process, which the criterion exempts; the menu is there when the course shows it |
| 2.4.6 Headings and labels | Pass | The bar's controls and the menu are labelled in the learner's language |
| 2.4.7 Focus visible | Pass | A 3 px ring on every control, tested |
| 2.4.11 Focus not obscured (minimum) | Pass | The bar and the caption strip sit beside the slide, never over it. The menu is a modal dialog |
| 2.5.1 Pointer gestures | Pass | Single clicks and taps only |
| 2.5.2 Pointer cancellation | Pass | Actions happen on click, so the pointer can slide off to cancel. The pressed look on pointer-down is only a look |
| 2.5.3 Label in name | Pass | axe checks it; the bar's buttons are named by the words they show. The CC button is named "CC, Captions" (it was "Captions" until 14 Nov, which the check caught once a test course had captions) |
| 2.5.4 Motion actuation | Not applicable | Nothing reacts to shaking or tilting |
| 2.5.7 Dragging movements | Pass | The seekbar and volume can be clicked and moved by keys. Learners never drag anything |
| 2.5.8 Target size (minimum) | Pass for the bar; Author for the slide | axe checks the bar. Objects on the slide are scaled with the stage, so a small hotspot in a small window can fall under 24 px |
| 3.1.1 Language of page | Pass | `<html lang dir>` follows the learner's language |
| 3.1.2 Language of parts | Pass | The language switch is marked in the other language |
| 3.2.1 On focus, 3.2.2 On input | Pass | Choosing an answer never submits it; Submit does |
| 3.2.3 Consistent navigation, 3.2.4 Consistent identification | Pass | One bar, the same on every slide; a slide can hide a button but never move it |
| 3.2.6 Consistent help | Not applicable | Courses offer no help mechanism |
| 3.3.1 Error identification, 3.3.3 Error suggestion | Author | Feedback layers say what was wrong, in the author's words |
| 3.3.2 Labels or instructions | Author | Questions name their choice groups; the instructions are the author's |
| 3.3.4 Error prevention | Author | Answers can be changed until Submit, which waits for an answer. Try again is the course's setting |
| 3.3.7 Redundant entry, 3.3.8 Accessible authentication | Not applicable | The LMS handles sign-in |
| 4.1.2 Name, role, value | Pass | axe checks it. The bar, menu, choices, layers, seekbar, volume and toggles have names, roles and states in the learner's language |
| 4.1.3 Status messages | Pass | The slide's number and title are announced on each change (from stage X). The Start overlay is a status message |

## The two findings of 10 Nov, fixed on 12 Nov

The user chose option A for both.

1. **No way to pause** (2.2.1, 2.2.2). The bar now has a play/pause button, first in its media controls, named "Pause" or "Play" in the learner's language.
   - **What it pauses:** the slide's and its layers' timelines (so nothing appears, no trigger fires and the slide doesn't move on), voiceovers with the caption being read left up, the music, and animations and looping motion where they are.
   - **Play** carries on exactly where everything was.
   - **While paused,** the learner can still click, answer, open layers and move the seekbar. A layer opened while paused waits at its start. A new slide plays.
   - **Space** does the same, but only when focus is on no control.
2. **Zoom didn't enlarge the slide** (1.4.4). At the zoom the course opened at, the slide fits its window as before. Zoomed in, it keeps its scale, so it is larger than the window by the zoom, and scrolls, by mouse, touch and keyboard, in both languages.

### Zoom, in detail

- **How zoom is told from a smaller window.** Zoom changes the browser's pixel ratio. A smaller window doesn't, and neither changes the slide's size on screen.
- **Another screen, or a frame of fixed size.** There the pixel ratio changes while the width in CSS pixels stays, and nothing is added. A fixed-size frame is magnified by the browser itself.
- **Limit 1: a course opened while already zoomed** fits its window at that zoom, because a page can't read the zoom it was opened at. Zooming in further enlarges it from there.
- **Limit 2: Safari** doesn't change the pixel ratio when it zooms, so desktop Safari still fits the slide to the window. Pinch zoom on iPad and iPhone magnifies the slide as it does any page. Checking this on a real Apple device is in Before team rollout.

## The editor

The editor isn't required to meet WCAG, but authors with disabilities should be able to use it. On top of the axe checks above:

- **Dragging has keyboard alternatives.**
  - Objects move with the arrow keys and have X, Y, width and height fields.
  - Slides reorder with Alt+↑/↓, and the timeline's bars and handles move with the arrow keys.
- **Every command is in a menu or a button with a name.** Keyboard shortcuts are listed under Help › Keyboard shortcuts.
- **Menus are no longer modal.** A modal menu hid the rest of the window from screen readers while leaving it focusable.
