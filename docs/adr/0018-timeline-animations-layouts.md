# 0018. The timeline, entrances and exits, presets and layouts

Date: 2026-10-29
Status: Proposed (stage L, Phase 1.5; built on `docs/proposals/phase-1.5.md`, section L, and the user's notes of 29 Oct)

## Context

Our Storyline courses depend on timing: about 1,900 animations across the five inventoried. The first usability run's one finding was "there is no timeline". Every object has had a `timeline` (start and end) and an empty `animations` list since Phase 1, and the player has only ever used the slide's duration to send its timeline-end triggers. Stage N will time objects to voiceover clips on the same timeline.

The user's brief (29 Oct):
- a timeline like Storyline's, in the bottom panel, with the Script tab still on the right so both show while syncing;
- layers with their own timelines;
- fade, fly and float first, with logical directions and `prefers-reduced-motion`;
- timeline-end and cue-point triggers.

## Decision

**Timelines.**
- Every layer has a timeline. The base layer's is the slide's `durationMs`; a named layer has its own `durationMs` (5 s to start with) and starts when the layer is shown. Hiding a layer stops its timeline.
- An object shows from its `startMs` to its `endMs`, or to the end when `endMs` is null. Ending an object after its timeline's end lengthens the timeline, as in Storyline. A timeline never ends before what is on it starts.
- An object hidden at start stays hidden until a trigger shows it; a trigger's show or hide wins over the timeline.
- Each layer has named cue points. Its timeline-end and cue-point triggers run on that layer's timeline only. Cue-point events moved here from Phase 3 at the user's request.
- In course.json, every layer has `durationMs` and `cuePoints` (the base layer's `durationMs` is the slide's). These are optional fields for older files, so the format version stays 1.
- The pre-publish check treats a trigger that waits for a deleted cue point as broken.

**Entrances and exits.**
- An object has at most one entrance and one exit: `fade`, `fly` or `float`, with a direction and a duration. An entrance can also run "by paragraph", entering a text box's paragraphs and list items one after another.
- Directions are logical: `start` is the left in English and the right in Arabic (from the course's text direction), and `end` is the opposite. Top and bottom stay as they are.
  - A fly comes from, or goes to, beyond the slide's edge.
  - A float moves 40 px and fades.
  - A fade only fades.
- With `prefers-reduced-motion`, nothing moves: a fly or a float becomes a fade.
- One pure function, `poseAt`, gives an object's pose at a time on its timeline. The player hands the two ends of each animation to the Web Animations API, so no dependency is needed. The editor's playhead applies the pose at its time.

**The player.**
- For the base layer and each shown layer, the player schedules timers:
  - an object appearing, with its entrance, and leaving, with its exit;
  - each cue point;
  - the timeline's end.
- A new slide or language starts them again. These timers aren't part of the resume data: a resumed slide starts its timeline again, as before.

**Presets.**
- Named recipes in the schema, which the course outline (stage O) uses as well:
  - fade in;
  - fly in from the start side;
  - float up;
  - points appear one by one;
  - fade out;
  - fly out to the end side.
- Applying one sets the object's entrance or exit; it can be changed afterwards.

**Named layouts.**
- Six layouts, each a set of named slots in 1280×720, scaled to the slide:
  - title and text;
  - title, points and an illustration;
  - title, an illustration and points;
  - title and two columns;
  - section title;
  - picture and text.
- Applying one, in one undo step:
  - each slot keeps the object it had by name;
  - otherwise it takes the objects that filled slots of its kind before, then the slide's other objects of that kind, title first, in reading order;
  - the objects are placed, with the Arabic layout mirrored;
  - the slide remembers which object fills each slot, so choosing another layout moves the content.
- Choosing "None" forgets the layout and leaves everything where it is.

**The editor.**
- The timeline sits in the bottom panel, with the slide's layers beside it, as in Storyline. It shows the timeline of the layer being edited:
  - a row per object, top of the stack first;
  - a bar per object, with marks for its entrance and exit;
  - a ruler to click or drag the playhead;
  - play, pause, and "Back to editing";
  - the timeline's end;
  - cue points to add, drag, rename (double-click or F2) and delete.
- Dragging snaps to other bars' ends, cue points, the playhead, the start and the end, within 8 px; Alt drags without snapping.
- Every bar, bar end, cue point and the end is a slider. Arrow keys move by 0.1 s, or 1 s with Shift; End on a bar's right edge shows it to the end.
- While the playhead is set, the stage shows the edited layer as learners see it at that moment. Back to editing, or another slide or layer, shows everything again.
- Properties has an Animation group (preset, entrance, exit, direction, duration, point by point) and, for a slide, its Layout.
- The trigger editor offers "The timeline reaches <cue point>".

**Schema 5.**
- Layers keep `durationMs` and `cuePoints`, and slides `layout`, all as plain values on existing entities, so nothing older changes.
- The version stops older apps from editing a course that has them.

## Consequences

- Stage N can put clips on the same timeline and time objects to them.
- Motion paths, more effects and emphasis animations (Phase 2 and 3) extend `AnimationSpec` and `poseAt`.
- While a browser tab is hidden, browsers slow timers down, so a timeline's events can arrive late. Storyline courses behave the same way, and the learner can't see that slide meanwhile.
- The modal layers and "hide other layers" options (Phase 1.5, "Layers, advanced") are still to come; layer timelines are done.
