# Storyline 360 compared with Haoua

25 Nov 2026. Each row is a Storyline 360 feature from Articulate's own pages, set against Haoua as it stands on `main` today. That is release 0.3.0 plus Phase 4 (cmi5 and the LRS option) and its follow-ups: what 0.4.0 would ship. No 0.4.0 is tagged yet.

## Sources

- [Storyline 360 All Features](https://www.articulate.com/360/storyline/all/) (no date shown, © 2026): 76 entries in 8 groups. Every entry is a row below, in the page's order. A few of the page's headings don't match their descriptions (Text Autofit, Slide Numbers, Software Simulations, Accessible Text Styles, and three repeated timeline headings). Those rows go by the heading, and the repeated headings by their descriptions.
- [Storyline 360 Compare Versions](https://www.articulate.com/360/storyline/compare/): about 260 rows. Rows that add a feature beyond the all-features page are under "More from the compare page". Rows for Flash output, the old Articulate Mobile Player and importing Quizmaker or Engage are left out, since Storyline 360 itself no longer offers them.
- [Storyline 360 version history](https://cdn.articulate.com/assets/kb/sl360/en-Storyline-360-Version-History.html): the "New" features of every 2025 build. The newest build listed is 8 Dec 2025.
- [What's new, April 2026](https://www.articulate.com/360/whats-new/april-2026/).
- Articulate's Q1 and Q2 2026 posts on its community site refused automated reading (403). Two Q2 2026 features are known only from search results that quote those posts. They are marked "(search result)".

## How to read it

**Status:**
- **Has**: Haoua does it.
- **Partly**: Haoua does some of it, or does the same job another way. The note says which.
- **Missing**: not in Haoua.
- **Left out on purpose**: left out by a decision, which is named.

**Ours**: whether our five Storyline courses use it, from `docs/INVENTORY.md` (14 Oct, 187 slides). "5/5 (1,899)" means all five courses, 1,899 uses. "Unused" means the inventory found none. "Not measured" means the inventory didn't count it. "Dry run" means the three courses built in Haoua in stage AB used it (`docs/verification/dry-run.md`).

Sizes for missing features are in [What to build](#what-to-build) at the end.

## Summary

| | Has | Partly | Missing | Left out on purpose | Rows |
| --- | --- | --- | --- | --- | --- |
| All-features page | 23 | 27 | 23 | 3 | 76 |
| New in 2025 and 2026 | 4 | 3 | 12 | 5 | 24 |
| More from the compare page | 29 | 7 | 42 | 2 | 80 |
| **All** | **56** | **37** | **77** | **10** | **180** |

- **Our courses use nothing Haoua lacks.** That covers every feature in the inventory, as far as the courses use it. Some of those rows are Partly only because Storyline offers more than our courses use:
  - 15 entrance effects, where ours use the nine Haoua has;
  - 10 kinds of motion path, where ours use lines and arcs;
  - 17 transitions, where ours use fade;
  - custom states, where ours use only built-in ones.

  The one thing used differently is scenes. Our courses use them only to hold the duplicated Arabic copy, which Haoua's one-course model replaces.
- **The missing features are mostly what other teams would expect:**
  - question banks and the question types our courses don't use;
  - screen recording;
  - everyday editing tools: grouping, aligning, format painter, find and replace, tables, hyperlinks in text;
  - Articulate's cloud services: Review, Reach and the Content Library.

  PowerPoint import is missing too, and not planned (user, 26 Nov: we work from Word scripts).
- **Left out on purpose, each by a decision:** the responsive player (decision 11), an editor interface in other languages (12), JavaScript and the AI animations built on it (16), slide masters (46), plain xAPI packages (64), translation beyond English and Arabic (24), and text-to-speech and AI voices: Haoua never generates audio (66, ADR 0040).
- **Haoua's own strengths have no Storyline row:** one course in two languages, Arabic mirroring, script and outline import, client profiles and the translation table. Storyline still builds every Arabic course as a second copy, with English player labels (`docs/INVENTORY.md`).

## Easy authoring

| Storyline feature | Status | Haoua today | Ours |
| --- | --- | --- | --- |
| Intuitive user interface | Partly | Built to Storyline's habits (timeline, layers, triggers, Form View-like quiz tabs). The usability tests with colleagues for Phases 1 to 4 are still to run | — |
| Content Library integration | Missing | No library service. Icons and illustrations are built in (next rows) | Not measured |
| Content Library media (12 million photos, illustrations, icons, videos) | Partly | Phosphor's icons (outline and fill), and an illustration library whose first 12 drawings wait for a designer. No stock photos or video | Not measured |
| Slide templates | Has | Security-awareness starter course, slide templates (click to reveal, scenario, policy panel), named layouts that mirror for Arabic (decisions 39, 43) | Dry run |
| Characters | Missing | None. Illustrations with moving parts are planned instead (decision 44) | Not measured |
| Review integration (SME feedback in Articulate Review) | Missing | No review service. A published package can be shared as a zip | — |
| Team Slides | Partly | Copy and paste of slides, layers and objects between projects, with their media, triggers and variables (decision 52). Client profiles live in a shared folder (decision 40). No shared slide library | — |
| Modern text rendering | Has | Text is HTML in the browser: Arabic shaping and joining checked in WebView2, Chrome, Edge, Firefox and WebKit | 5/5 (1,101 text boxes) |
| Text styles | Missing | Bold, italic, underline, size, colour, alignment and lists, but no named paragraph or heading styles | Not measured |
| Text autofit | Has | Text that doesn't fit is outlined per language, with Shrink to fit, Move the rest to a reveal and Move the rest to a new slide (stage AC). Panels scroll | Dry run |
| Slide numbers | Partly | The player shows and announces "Slide 3 of 5". No slide number to put in slide text | Not measured |
| Replace fonts | Partly | Course settings set the fonts for each language, and every text follows them. No find and replace for fonts set on single texts | 5/5 (fonts) |
| Object editing (pixel sizing and position, snapping, align buttons) | Partly | Position and size fields, snapping, multi-select, zoom. No align or distribute buttons | — |
| Dockable panels | Missing | Fixed panel layout | — |
| Timeline | Has | A row per object with bars, playhead, cue points, layer timelines (decision 43) | 5/5 (120 timeline-end triggers) |
| Enhanced timeline management (multi-select bars, paste position, align to playhead) | Partly | Bars dragged one at a time, with snapping and Alt. No align to playhead or "shorten timeline" | — |
| Timeline scrubbing | Has | Play and scrub a slide or a layer on the stage (stage L) | — |
| Timeline animation editing (durations on the timeline) | Partly | Durations set in Properties, start times on the timeline | — |
| Paste special (keep source timing, animations, triggers) | Partly | Paste keeps an object's triggers, media and script (decision 52). No choice of what to keep | — |
| Story View | Partly | The slide list, reordered by dragging. No scenes and no map of branches | 5/5 use scenes (only to hold the Arabic copy) |
| Renumber scenes | Missing | No scenes | — |
| Slide view and form view toggle | Has | Question and Result tabs beside the stage, as Storyline's Form View (decision 33) | 4/5 (quizzes) |
| Slide masters | Left out on purpose | A course background behind every slide, with "Hide background" per slide, plus named layouts (decision 46; the user chose it, 3 Nov) | Not measured |
| One-click slide insert | Has | New slide, as a split button for each slide kind | — |
| Picture placeholders any shape, auto-crop, triggers kept | Partly | Layouts have picture places that pictures, illustrations and video fill (decision 61). Places are rectangles | Dry run |
| Default slide size for new projects | Has | Stage size in Course settings (1280 × 720 by default) | 5/5 (1280 × 720) |
| Design themes, per slide | Partly | Client profiles set colours, logos and fonts for the whole course (decision 40). Not per slide | — |
| Color themes | Has | Colour roles (primary, secondary, accent, text accent, body text, background) that a client profile fills (decision 40) | — |
| Enhanced color selector (palettes) | Partly | The picker offers the colour roles and fixed colours. No saved palettes | — |
| Format painter | Missing | — | Not measured |
| Zoom regions (zoom and pan) | Missing | — | Not measured |
| Content importing (Storyline, PowerPoint, Studio) | Partly | Two-column Word scripts, AI-written outlines and other Haoua projects (decisions 41, 42, 52). PowerPoint isn't imported, and isn't planned (user, 26 Nov). The .story importer was dropped by the user, 3 Nov (`docs/PLAN.md`) | — |
| Localized interface (5 languages) | Left out on purpose | English only for now, with every string ready for Arabic (decision 12) | — |
| AutoRecovery | Has | Autosave and recovery from the update log after a crash | — |

## Animations

| Storyline feature | Status | Haoua today | Ours |
| --- | --- | --- | --- |
| Motion paths (10 kinds) | Partly | Lines and arcs, started by the timeline, a cue point or any trigger, mirrored in Arabic (decision 47) | 5/5 (310 paths, all lines and arcs) |
| Fine-tune motion paths (exact start and end, snap to objects) | Partly | End and bend handles on the stage, in pixels. No snapping to objects | 5/5 |
| Orient objects to motion paths | Missing | — | Not measured |
| Entrance and exit animations (15) | Partly | Nine: fade, fly, float, zoom, grow, wipe, split, bounce, swivel, all mirrored in Arabic, all fades under reduced motion. Every effect our courses use is there | 5/5 (1,899) |
| Animation painter | Missing | — | — |
| Transitions (17, slides and layers) | Partly | Fade between slides (decision 47) | 4/5 (44, all fade) |

## Interactions

| Storyline feature | Status | Haoua today | Ours |
| --- | --- | --- | --- |
| Slide layers | Has | Layers with their own timelines, hide other layers, pause the slide (decisions 43, 46) | 5/5 (92 layers, 234 triggers) |
| Dialog layers (modal) | Has | Modal layers, inert behind them for screen readers too (decisions 29, 46) | 5/5 (2 modal) |
| States | Partly | The built-in states (hover, pressed, selected, visited, disabled) with automatic looks (decision 46). No custom states yet | 5/5 (621, all built-in) |
| Insert pictures as states | Missing | No custom states | — |
| Triggers | Has | Events and actions as in Storyline, with an enabled switch | 5/5 (751) |
| Conditional trigger enhancements (a second action when conditions fail) | Partly | Conditions with "all" or "any", on variables and states (decision 49). No "otherwise" action | 5/5 (23 with conditions) |

## Media and simulations

| Storyline feature | Status | Haoua today | Ours |
| --- | --- | --- | --- |
| Screen recording | Missing | — | Not measured |
| Software simulations | Missing | — | Not measured |
| Action fine-tuning for recordings | Missing | — | — |
| Media library (every asset in one place) | Missing | Assets are stored once by content hash and replaced from Properties. No library panel | — |
| Multimedia support (video, audio, images, without conversion) | Has | MP4 video with a version per language, recordings and music converted by our own FFmpeg build, loudness evened out (decisions 55, 56) | 5/5 (202 audio), 3/5 (26 video) |
| SVG support | Has | SVG pictures, plus icons and illustrations stored as cleaned vector data | 3/5 (22) |

## Assessments

| Storyline feature | Status | Haoua today | Ours |
| --- | --- | --- | --- |
| Form-based questions (20 types) | Partly | Multiple choice, true or false, multiple response (decisions 33, 51). The rest are in What to build | 4/5 (42 MC, 2 MR) |
| Freeform questions (drag and drop, pick one, text entry, hotspot) | Partly | Any slide can be graded by conditions on states and variables, which covers pick one and pick many (decision 51). No drag and drop, text entry or hotspot questions | 1/5 (88 checkboxes, 154 buttons) |
| Negative scoring | Missing | — | — |
| Question import (Excel, text) | Partly | Questions come in from Word scripts, with the right answer and pass mark (stage K) | — |
| Question banks | Missing | In the backlog (`docs/CHECKLIST.md`) | Unused |
| Result slides (with review, retry, print) | Partly | Any number of result slides, review, retry (decision 51). No print button | 4/5 (5) |

## Player

| Storyline feature | Status | Haoua today | Ours |
| --- | --- | --- | --- |
| Responsive player (phones and tablets, mobile controls) | Left out on purpose | A fixed 1280 × 720 stage scaled to fit any screen, phones included, with no reflow (decision 11) | 5/5 (fixed size) |
| Responsive playback restrictions (orientation) | Missing | — | — |
| HTML5 gestures (swipe, drag, pinch) | Partly | Taps, and touch scrolling in panels. No swipe between slides or pinch to zoom | — |
| Modern player | Has | One bar under the slide, mirrored in Arabic, labels in both languages (decisions 18, 27) | 5/5 (never mirrored there) |
| Modern player custom colour | Has | The player's accent colour in Course settings › Player, checked for contrast | — |
| Course cover photo | Missing | — | — |

## Previewing and publishing

| Storyline feature | Status | Haoua today | Ours |
| --- | --- | --- | --- |
| Responsive preview (devices and orientations) | Missing | The preview shows the course at the size of its window | — |
| Preview selected scenes and slides | Has | Preview from the current slide, in either language, with an LMS log (decision 32) | — |
| Publish to Review | Missing | — | — |
| Publish to Reach | Missing | — | — |
| HTML5 output | Has | Every package is HTML5 | 5/5 |
| LRS support (results to an LRS, the LMS or both) | Has | cmi5, and "Also send detailed tracking to an LRS" beside SCORM, with copies of the result (decision 64) | — |

## Accessibility

| Storyline feature | Status | Haoua today | Ours |
| --- | --- | --- | --- |
| WCAG 2.1 support | Has | Audited against WCAG 2.2 A and AA, with axe-core on every push in three browsers and both languages (decision 54). The screen reader runs by hand are still to do | — |
| Section 508 support | Has | Section 508 points to WCAG 2.0 AA, which the 2.2 AA audit covers | — |
| Accessible text (learners change text appearance) | Partly | Browser zoom to 400% works, also in Moodle's frame (decision 54). No text settings of the player's own | — |
| Accessible semantic formatting (headings, links, lists) | Partly | Lists, language and direction are marked up. No headings or links in text | — |
| Accessible text styles | Missing | No text styles | — |
| Accessible feedback layers | Has | Answer marks never by colour alone, focus kept in the layer (decisions 28, 29) | 4/5 |

## New in 2025 and 2026

| Storyline feature | When | Status | Haoua today | Ours |
| --- | --- | --- | --- | --- |
| AI Assistant chat (audio, images, JavaScript animations) | Dec 2025 | Partly | Haoua doesn't build AI in. An AI app on the same PC can read and import outlines (decision 62), and Haoua writes a guide for any AI assistant (decision 41). It makes no audio or images | — |
| AI-built entrance animations (JavaScript) | Dec 2025 | Left out on purpose | No JavaScript in courses: built-in actions replace it (decision 16) | — |
| Localized text-to-speech and AI narration | Dec 2025 | Left out on purpose | Haoua never generates audio (decision 66) | — |
| Accessibility checker (WCAG) | May 2025 | Partly | The check before publishing reports missing alt text, captions, low contrast, overflow, slides learners can't reach, and missing Arabic. It isn't organised by WCAG criterion | — |
| AI captions for audio and video | May 2025 | Partly | Captions are made from each clip's script text (decision 45). Video captions are imported. No speech recognition | 5/5 (60 files, 1 Arabic) |
| Exact rounded corners | May 2025 | Missing | — | — |
| Merge shapes | May 2025 | Missing | — | — |
| AI alt text suggestions | Apr 2025 | Missing | — | — |
| Player sizing (locked or fit to the browser) | Apr 2025 | Has | Scaled to fit, with zoom past the window when the browser zooms (decision 54) | — |
| Articulate Localization (70 or more languages) | Apr 2025 | Left out on purpose | Two languages, English and Arabic, by design: one course, one score (decisions 8, 24). One-language courses since decision 59 | 5/5 (two-language copies) |
| Multiple translation glossaries | Aug 2025 | Missing | The translation table has no glossary | — |
| Morph transitions | Mar 2025 | Missing | — | — |
| Advanced JavaScript API | Mar 2025 | Left out on purpose | Decision 16 | 5/5 (23 JavaScript triggers, all replaced by built-ins) |
| Set-focus trigger | Mar 2025 | Missing | Focus moves on its own: slide change, layers, feedback (decision 54) | — |
| Math equations (LaTeX) | Feb 2025 | Missing | — | — |
| AI voice library | Feb 2025 | Left out on purpose | Haoua never generates audio (decision 66). Recordings come from the voice studio (decision 45) | 5/5 (studio recordings) |
| Sync timelines with audio | Apr 2026 | Has | Animations start with their script segment's clip, so the Arabic version re-times itself to the Arabic audio (decision 45) | Dry run |
| Theme colour from an image or prompt | Apr 2026 | Missing | — | — |
| Accessible Likert scale | Apr 2026 | Missing | No Likert questions | — |
| Timelines per language | Apr 2026 | Has | Clip-tied starts and per-language media give each language its own timing (decisions 24, 45) | — |
| AI image editing in the chat | Q2 2026 (search result) | Missing | — | — |
| Translation layout fixes (overflow found and fixed across the project) | Q2 2026 (search result) | Has | Overflow per language, listed in the check, each with one-click fixes (stage AC) | Dry run |
| Skip-ahead quizzes | Q2 2026 (search result) | Missing | — | — |
| AI Tutor | Q2 2026 (search result) | Missing | — | — |

## More from the compare page

| Storyline feature | Status | Haoua today | Ours |
| --- | --- | --- | --- |
| Streaming video (YouTube and others) | Missing | Videos are in the package | — |
| Video transcripts | Missing | Captions only | — |
| Background audio | Has | One music track, mute, lowered under voiceovers (decision 50) | 5/5 (18 JavaScript music triggers) |
| Text-to-speech, and its captions | Left out on purpose | Haoua never generates audio (decision 66) | — |
| Feedback masters | Partly | Quiz slides come with feedback layers from their template (decision 33) | — |
| Focus order (tab order) | Has | Tab order per object (Properties) | — |
| Elapsed-time variables | Missing | — | — |
| Random number variable | Missing | — | — |
| Jump-to-time trigger | Missing | — | — |
| Course completion trigger | Partly | Completion comes from the reporting result slide, or the last slide in cmi5 (decisions 51, 64). No action for it | — |
| Toggle hidden or disabled state | Has | Show, hide and "change state", disabled included (decision 46) | 5/5 (4 change-state triggers) |
| Print slide trigger, print quiz results | Missing | — | — |
| Question result variables | Partly | Result slides hold the score, and conditions read variables. No variable per result | — |
| Custom xAPI statements | Partly | Statements for answers, slides, scenarios and video, in both languages (decision 64). None of the author's own | — |
| Publish to cmi5 | Has | Decision 65 | — |
| Plain xAPI (Tin Can) packages | Left out on purpose | Decision 64: no plain xAPI packages for now | — |
| Publish to video | Missing | — | — |
| Player captions font size | Missing | — | — |
| Course playback speed | Missing | — | — |
| Full-screen toggle | Missing | — | — |
| Conditional seekbar (read-only until played) | Has | Decision 50 | 5/5 (seekbar) |
| Glossary, attached resources, custom player tabs | Missing | — | Unused |
| Review and retry only incorrect, score only viewed questions | Missing | — | — |
| Quiz tracking with several completion criteria | Partly | One reporting result per course, or completion at the last slide in cmi5 (decisions 51, 64) | 5/5 (Passed/Failed) |
| Hyperlinks in text, and their states | Missing | "Open a web page" is a trigger action (per language). No links inside text | Not measured |
| Tables in text | Missing | — | — |
| Custom bullets, character and line spacing, ligatures | Missing | Lists with standard bullets; Arabic ligatures come from the font. None of these settings | — |
| Detect missing fonts | Has | No check needed: only the bundled course fonts can be chosen, and they ship inside every package | 5/5 |
| Eyedropper | Missing | — | — |
| Relative start points for motion paths | Has | Every move starts where the object is (decision 47) | — |
| Cue-point and timeline-time triggers | Has | Cue points on every layer (decision 43) | 2/5 (28) |
| Animation-completes trigger | Missing | — | — |
| Hide or disable player buttons per slide | Has | Previous, Next and Submit hidden per slide (decision 52) | — |
| Slider interactions | Missing | — | Unused |
| Dial interactions | Missing | — | Unused |
| Object intersection, and enters or leaves the slide | Missing | — | Unused |
| Copy layers between slides | Has | Decision 52 | — |
| Edit or duplicate several layers at once | Missing | — | — |
| Read-only seekbar | Has | Decision 50 | — |
| Custom slide sizes | Has | Course settings | — |
| Import slides from PowerPoint | Missing | Not planned (user, 26 Nov: we work from Word scripts) | — |
| Import slides from other projects and templates | Has | Copy and paste between projects; templates (decisions 39, 52) | — |
| Font themes, design themes | Has | Client profiles (decision 40) | — |
| Default object styles | Missing | — | — |
| Right-click triggers | Missing | — | — |
| Variables (true or false, number, text) and references in text | Has | Shown in text with the learner's numerals (decision 9) | 5/5 (72 variables, 44 references) |
| Lightboxes | Missing | In the backlog | Unused |
| Buttons | Has | With automatic state looks (decision 46) | 5/5 |
| Button sets (one selected at a time) | Missing | Grading by conditions covers it, built by hand | — |
| Hotspots | Has | Mirrored with their picture in Arabic (decision 26) | 2/5 (36) |
| Data-entry (text entry) fields | Missing | — | Unused |
| Interactive markers | Missing | — | — |
| Mouse cursors | Missing | — | — |
| Scrolling panels | Has | Decision 48 | 5/5 (41) |
| Shapes and captions | Has | Shapes, text boxes, icons | — |
| Embedded web objects | Missing | Nothing in a package reaches the network (Phase 1d) | Unused |
| Drag-and-drop freeform | Missing | — | Unused |
| Text-entry freeform | Missing | — | Unused |
| Hotspot freeform | Missing | — | Unused |
| Shortcut-key freeform, key-press triggers | Missing | — | — |
| Several quizzes in one course | Has | Several result slides, each scoring its own questions (decision 51) | 4/5 |
| Randomise questions | Missing | Comes with question banks | Unused |
| Customisable passing score | Has | Course settings, or the LMS's own in cmi5 | 4/5 |
| Time limit | Missing | — | — |
| Answer shuffling | Has | Decision 34 | — |
| Customisable feedback | Has | Feedback layers per question, per language | 4/5 |
| Branching | Has | Triggers and conditions (decisions 49, 52) | 5/5 (265 jumps) |
| Quiz review and remediation | Has | Review on result slides (decision 51) | 3/5 |
| Number of quiz attempts | Missing | Retry is unlimited | — |
| Multi-level course menu | Missing | One level, slides only | — |
| Slide notes or transcript in the player | Missing | — | — |
| Resume playback | Has | Resume prompt, slide, layers, variables, quiz and language (decision 30) | 5/5 |
| Restricted or locked navigation | Partly | Restricted menu navigation, slides left out of the menu (decision 52). No "locked" mode | 5/5 (restricted) |
| Publish for web (no LMS) | Missing | Packages are SCORM 1.2, SCORM 2004 or cmi5 (decision 65) | — |
| Publish for SCORM 2004 and SCORM 1.2 | Has | Decisions 1, 65; checked in Moodle 4.5 and 5.3 | 5/5 (SCORM 2004) |
| Publish for AICC | Missing | — | — |
| Publish for CD or a local folder | Missing | — | — |
| Publish to Word | Partly | The translation table exports to Excel, and the recording list for the studio too (decisions 38, 45) | — |
| Right-to-left language support | Has | The heart of Haoua: mirrored layout and player, per-paragraph direction, Arabic numerals as an option (decisions 5, 9, 27, 31) | 5/5 (441 RTL text boxes) |
| Translation features | Has | The translation table with an Excel round trip, Compare view, missing Arabic blocking Publish (decisions 31, 38, 59) | 5/5 (copies by hand) |

## What to build

Missing features that our courses or a likely buyer would need, roughly in order of need. Our own courses need none of them (summary above).

A likely buyer is a training team like ours, in the region, making compliance and soft-skills courses in Arabic and English. Sizes are rough working days for building and testing, on the same terms as the stages so far:
- **S:** up to 3 days.
- **M:** 1 to 2 weeks.
- **L:** 3 to 5 weeks.
- **XL:** more than that.

| Feature | Who needs it | Size | Notes |
| --- | --- | --- | --- |
| Question banks with random draw | Buyers; any team that reuses quizzes | M | In the backlog. Draw kept through resume and a language switch, reported by question ID |
| Quiz settings: number of attempts, time limit, retry only incorrect | Buyers (compliance courses often cap attempts) | M | Attempts and the time limit must hold through resume and suspend data |
| Drag and drop, matching and sequence questions | Buyers | L | One drag engine for all three, keyboard operable for WCAG 2.2 (dragging alternative, 2.5.7), mirrored in Arabic. Also covers sliders later |
| Text entry, fill-in and numeric questions | Buyers | M | Arabic and Western digits already read as numbers (decision 35). Needs answer matching that ignores Arabic letter variants, which the verbatim check already does |
| Hotspot questions | Buyers | S | Hotspots and grading exist; this is a question form around them |
| Grouping, align and distribute, format painter, animation painter | Every author | M | Everyday editing that authors from Storyline will look for first |
| Find and replace in course text | Every author | S | Both languages, also in the translation table |
| Hyperlinks in text | Buyers (policy links) | S | Per language, opening in a new tab, announced to screen readers |
| Tables in text | Buyers (comparisons, contact lists) | M | Right-to-left columns and reading order for screen readers |
| Text styles (headings, body) | Buyers; accessibility (real headings) | M | Gives screen readers headings, which the semantic formatting row also needs |
| Scenes and a map of the course | Long courses | M | Scenes in the slide list and menu; the menu then gets two levels |
| Publish for web (no LMS) | Buyers selling to clients without an LMS | S | The player already runs without an LMS (the preview does) |
| Playback speed and full screen | Learners; buyers comparing players | S | Speed must also apply to captions and timelines |
| Slide notes or a transcript in the player | Accessibility; buyers | M | The script is already in the course, so a transcript can come from it |
| Reviewer comments (an alternative to Articulate Review) | Buyers with SMEs or clients signing off | L | Without a server: a review package that collects comments into a file the author imports. A hosted service would be XL |
| Screen recording and software simulations | Buyers making system training | XL | Recording, step capture, hotspots per step, and try-it and test-me modes |
| Characters and stock photos | Buyers | XL | Content to license or commission rather than code. The illustration library is our route (decision 44) |
| Arabic editor interface | Arabic-speaking authors at buyers | M to L | Strings are already outside the code (decision 12). Needs translation, a mirrored editor layout and testing |

Also missing, but unlikely to matter to us or a likely buyer:
- **Unused by our courses:** lightboxes (in the backlog), sliders, dials, intersection triggers, interactive markers, mouse cursors.
- **Cheap when wanted (S each):** key-press triggers, random and elapsed-time variables, jump to time, print, a course cover.
- **Large:** publish to video (L), and LaTeX math (M).
- **Articulate's services:** Review, Reach and the Content Library. Haoua would need its own server or a partner for these.
- **Not planned:** PowerPoint import (user, 26 Nov: we work from Word scripts).
