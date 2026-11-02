# Phase 2 proposal: order, effort, and the future of .story import

Status: Approved by the user, 3 Nov 2026, with the changes in "Approved changes" below.

## Approved changes (user, 3 Nov 2026)

- **A course background** instead of a background picture: a layer shown behind every slide, which can hold pictures, shapes in colour roles and logo slots, so a client's logo and brand bar appear on every slide once a profile is applied. Each slide has a "Hide background" option. It goes in stage Q, which grows from about 9 to about 14 days, because it is layer machinery and it is how a client profile reaches every slide.
- Question banks and lightbox slides go to a backlog section of the checklist.
- Stage U: an expired course shows a clear message in both languages ("This course is no longer available. Contact your administrator."), and never closes silently.
- Phase 4: the .story salvage tool goes to the backlog. The user decides after the timed benchmark and after checking which courses have current scripts. cmi5/xAPI stays separate.
- Working rules as in Phase 1.5: manual checks go to "Before team rollout", each stage adds its features to the outline format and the AI guide, and each stage ends with a stop.

## What decides the order

**What our courses use** (`docs/INVENTORY.md`, five courses). Used in all five:
- show layer: 234 triggers, 92 layers, 2 of them modal;
- entrance and exit animations: 1,899, with fade, fly and float already built;
- motion paths: 310;
- scrolling panels: 41;
- object states: 621, all built in;
- trigger conditions: 23 triggers;
- JavaScript, used only for background music and an expiry date: 23 triggers.

Used in four: fade slide transitions (44).

**What Phase 1.5 taught us.**
- **Click to reveal is the pattern everything else hangs on.** Layers, narration on layers and the outline's reveal layers now exist. What still makes a reveal slide look unfinished next to Storyline:
  - buttons have no hover, pressed or visited look, so there are no ticks on the points already seen;
  - opening one layer doesn't close the others.
- **The timeline engine extends cheaply.** Entrances, exits, icon motion and narration timing all run through pure pose functions shared by the player and the editor. More effects, motion paths and transitions are more of the same, not a new engine.
- **Every new feature should reach the outline format and the AI guide** in the same stage. Otherwise assistants can't use it, and the guide falls behind (it is generated, so it only needs the vocabulary added).
- **Named layouts and client profiles already do most of what "slide masters" were for:** consistent positions and the client's look. A full master-slide system can shrink.
- **Starting a slide from a point in its timeline already works** (a language switch uses it), so a seekbar is now cheap.

## Proposed order

Stages continue the lettering. P stays reserved for the MCP server, later. Effort is rough, in working days, and includes tests, the outline vocabulary and docs.

| Stage | What | Why now | Effort |
| --- | --- | --- | --- |
| **Q. States, layers and the course background** | Built-in states for buttons, shapes, text and choices: normal, hover, pressed, selected, visited, disabled. States are edited in Properties, with the course's colour roles. A "visited" tick on reveal buttons. A "change state" action, and "state changes" as a trigger event. Layer settings: "hide other layers when this one opens", modal layers, and pausing the slide's timeline while a layer is open. The click-to-reveal template and the outline's reveal layers use them. The course background (approved change): a layer behind every slide with pictures, shapes and logo slots, and "Hide background" per slide | All 5 courses; it finishes our most used pattern, and puts a client's brand on every slide | 14 |
| **R. Motion and more effects** | Motion paths (line and arc), drawn on the stage with handles, mirrored for Arabic, started by the timeline, a cue point or a trigger ("Move"). Entrance and exit effects: zoom, grow, wipe, split, bounce, swivel. Fade slide transitions. All with reduced motion and the playhead, as now | All 5 (310 paths, 1,899 animations); transitions in 4 | 11 |
| **S. Scrolling panels** | A panel that scrolls its text, pictures and icons, with the keyboard and the scroll bar on the right side for Arabic. A "scrolling policy panel" template, and a layout name for the outline | All 5 (41 panels) | 7 |
| **T. Conditions and events** | AND/OR condition groups, written as sentences like the rest of the trigger builder. Events for "a variable changes" and "a state changes" | All 5 (23 triggers); quizzes in V need them | 5 |
| **U. Player media and built-ins** | Background music per course, with a mute button in the bar (replaces the JavaScript). A volume control and a seekbar, moved forward from Phase 3: our courses use both, and narration now makes them matter. The course expiry date as a setting: an expired course shows "This course is no longer available. Contact your administrator." in the learner's language and never closes silently (replaces the JavaScript) | All 5 use the JavaScript; seekbar and volume are in the courses' player settings | 6 |
| **V. Quizzes, more** | Quiz review slides (3 courses), several result slides (4), multiple-response questions (1), and custom checkbox interactions graded through variables and states (1 course, 88 checkboxes), built on Q and T | Fewer courses, but needed for parity | 9 |
| **W. Smaller items** | Copy and paste between projects. Per-slide properties (revisit behaviour, a slide's place in restricted navigation) | Day-to-day comfort | 5 |

**Total:** about 57 working days, with the course background in Q.

**Dropped or shrunk.**
- **Slide masters:** shrink to a background picture per course and per client profile, about 2 days, added to W if you want it. Layouts and client profiles cover the rest.
- **Question banks and lightbox slides:** unused in our courses. Move them to a backlog, out of Phase 2.

**Usability test.** At the end of Phase 2, five tasks with colleagues, built around a reveal slide with states and a quiz with review.

## Should Phase 4's .story import stay?

**My recommendation: shrink it to a salvage tool, about 7 days instead of about 30.**

Why a full importer is worth less now:
- **The script is now the source of truth.** A course built from its Word script with the importer, a layout or an assistant's outline, and the studio's recordings is cleaner than a converted one, and it follows our rules: one bilingual course, colour roles, layouts, the verbatim text.
- **A converter would carry over what we're leaving behind:**
  - every slide doubled per language, which needs pairing heuristics;
  - English-only player labels;
  - fonts we can't bundle (DIN Next LT Arabic, Calibri);
  - JavaScript;
  - pixel layouts.

  Each needs cleaning by hand afterwards.
- **It would need every Phase 2 feature first** (states, motion paths, scrolling panels) to be faithful, so it couldn't start before Phase 2 ends.
- **It must be tested on our real courses,** which stay in `private/` and can't be in CI.

What is still worth keeping, as "Salvage from a .story file":
1. **Media.** Copy a .story's pictures, MP3 narration and VTT captions into a project, named by slide and scene. This is worth most if a course has no studio recordings to redo: the courses hold 193 MP3 files.
2. **A script draft.** Write each English and Arabic scene's slide text, in order, into our Word template, so a course that has lost its script can go through the script importer.
3. **A report** of what the .story used, which the inventory script already does.

**The questions that decide it:**
- How many of our existing courses have no current Word script?
- Will the studio re-record narration anyway?

If every course has its script and new recordings are planned, Phase 4's .story work can be dropped altogether. The timed benchmark (rebuilding one course from its script, in "Before team rollout") is the evidence: if a rebuild takes a fraction of the Storyline time, salvage is all we need.

**Not affected.**
- **cmi5/xAPI** stays in Phase 4 as its own item. All five courses publish SCORM 2004, so it waits until an LMS needs it.
- **The installer's "Open with" for .story** goes with the salvage tool, or is dropped.

## What I need from you

1. Approve or change the order and the effort: Q to W.
2. Slide masters: the 2-day background picture, or drop it.
3. The two .story questions above: courses without scripts, and re-recording.
