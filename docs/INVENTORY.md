# Storyline feature inventory

What our existing Storyline courses actually use, measured on 14 Oct 2026. Use it to prioritize within a phase and as the reference for the Phase 4 .story importer.

Five courses were analyzed: 187 slides, 751 triggers, 44 quiz questions. The team only builds security-awareness courses, so these five cover the full range. Counts come from a script that reads the XML inside each .story file (Storyline 360, version 3.105). No course content is included here.

## Key findings

- **Every slide is built twice.** All five courses use the same structure: a language-selection slide, then a full English scene and a duplicated Arabic scene. Haoua's one-course, two-language model replaces this.
- **The player is never mirrored.** All five show English, left-to-right player labels to Arabic learners (`righttoleft=false`, English text labels).
- **Export standard:** all five publish SCORM 2004 4th edition with Passed/Failed reporting.
- **Layers are core.** Show layer is the second most common trigger action (234 uses) and appears in every course.
- **Animation is heavy.** 1,899 entrance/exit animations and 310 motion paths across the five courses.
- **JavaScript does two things only.** 18 triggers add background music with a mute icon; 5 check a hard-coded expiry date (27 Nov 2025) and lock the course.
- **Arabic captions are missing.** Only 1 of 60 caption files is Arabic.
- **Fonts:** Raleway, Tajawal and Montserrat cover most text (all OFL). DIN Next LT Arabic (51 text runs) and Calibri (72) can't be bundled without a license.
- **Media is heavy:** 34 to 336 MB per .story file. Current publish settings: JPEG quality 80, audio 48 kbps.
- **Player settings in use:** restricted menu navigation, seekbar, captions button, volume control, resume prompt.

## Usage by feature

"Courses" is out of 5. The last column is the phase the feature is planned for in `docs/CHECKLIST.md`.

| Feature | Courses | Uses | Phase |
| --- | --- | --- | --- |
| Jump to slide or scene | 5 | 265 triggers | 1 |
| Show/hide layer | 5 | 234 triggers, 92 layers (2 modal) | 1 (modal: 2) |
| Entrance/exit animations (mostly fade, fly, float; also zoom, grow, wipe, split, bounce, swivel) | 5 | 1,899 | 2 |
| Motion paths (line and arc) | 5 | 310 paths, 100 triggers | 2 |
| Scrolling panels | 5 | 41 | 2 |
| Text boxes (explicitly RTL) | 5 | 1,101 (441 RTL) | 1 |
| Images | 5 | 778 | 1 |
| SVG and vector images | 3 | 22 | 1 |
| Hotspots | 2 | 36 | 1 |
| Timeline-ends triggers | 5 | 120 | 1 |
| Audio narration | 5 | 202 objects, 193 MP3 files | 3 |
| Captions (WebVTT) | 5 | 60 files: 59 English, 1 Arabic | 3 |
| Video | 3 | 26 | 3 |
| Cue-point triggers | 2 | 28 | 3 |
| Multiple choice questions | 4 | 42 | 1 |
| Multiple response questions | 1 | 2 | 2 |
| Result slides | 4 | 5 | 1 |
| Quiz review slides | 3 | 3 | 2 |
| Custom checkbox/button interaction instead of quiz slides | 1 | 88 checkboxes, 154 buttons | 2 |
| User variables | 5 | 72 | 1 |
| Variable references in text | 4 | 44 | 1 |
| Trigger conditions | 5 | 23 triggers | 2 |
| Disabled triggers | 5 | 57 | 1 (enabled flag) |
| Object states (all built-in, no custom) | 5 | 621 states, 4 change-state triggers | 2 |
| JavaScript triggers | 5 | 23 | Replaced by built-ins (2) |
| Slide transitions (fade) | 4 | 44 | 2 |
| Emphasis animations | 1 | 12 | 3 |
| Stage size | 5 | 1280x720 | 1 |

**Not used in any of the five:** question banks with random draw, drag and drop, matching, sequence, fill-in, numeric and hotspot questions, freeform questions, sliders, dials, text entry, web objects, lightbox slides, custom states, glossary, resources, Arabic player labels.

## Notes on the .story format (for the Phase 4 importer)

A .story file is a zip archive. These are the places the inventory read from.

| What | Where in the archive |
| --- | --- |
| Scenes and slide order | `story/story.xml` → `sceneLst/scene/sldIdLst` |
| Slides | `story/slides/*.xml`, root `sld`; `layoutType` is `Content`, `Quiz Questions`, `Result Slides` or `Quiz Review` |
| Layers | `sldLayerLst/sldLayer` inside a slide (`modal` attribute) |
| Objects | children of `shapeLst`: `textBox`, `pic`, shapes (`rect`, `roundRect`, `oval`, ...), `btn`, `clkAreaOval` (hotspot), `dragDropPnl` (named "Scroll": a scrolling panel), `svgimage`, `importedVector`, `video`, `sound`, `group` |
| Quiz questions | `multiChoiceIntr`, `multiRespIntr`; choices are `radio` or `checkBox`; results are `rsltsIntr` |
| Motion paths | `linePath`, `arcPath`; started by triggers with action `Move` |
| Triggers | `trigLst/trig/data`: `event` (`OnClick`, `OnStart`, `OnEnd`, `OnNextButtonClick`, `OnTimelineEvent`), `action`, `enabled`; conditions in `condLst`; JavaScript in `data/other/@js` |
| Trigger actions seen | `jumpToSlide`, `jumpToScene`, `showSubSlide` (show layer), `hideSubSlide`, `Move`, `playMedia`, `stopMedia`, `submitInteraction`, `SubmitQuizSL`, `ReviewQuizSL`, `executeJavaScript`, `exitProject`, `Emphasize`, `changeShapeState` |
| Animations | `entr` / `exit` children (`fade`, `fly`, `float`, `zoom`, `growShrink`, `wipe`, `split`, `bounce`, `swivel`) with direction attributes; emphasis in `emphAnims` |
| Text | `<text>` holds an escaped XML document (`Block`, `Span`, `FontFamily`); `rtl="true"` on the object marks RTL text |
| Variables | `story/story.xml` → `varLst/var` (`type="builtIn"` for Storyline's own) |
| Quiz settings | `story/story.xml` → `quizMgr` |
| Publish settings | `story/story.xml` → `propLst/prop[@id="3"]`, an embedded XML string containing `<lms type="Scorm2004" edition="Edition4" reporting="PassedFailed">` |
| Player settings | `story/playerProps.xml` (`righttoleft`, `MenuFlow`, `textlabels`, seekbar, captions and volume controls) |
| Media and captions | `story/media/` (`.mp3`, `.mpeg`, `.jpg`, `.png`, `.gif`, `.svg`, `.vtt`) |

Watch out: every trigger carries empty placeholder elements such as `<video/>`, `<audio/>` and `<sldLayer/>`. Count or import only elements that have a `g` (GUID) attribute, or the numbers come out several times too high.
