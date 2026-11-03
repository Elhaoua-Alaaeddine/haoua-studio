# 0022. Motion paths, more effects and slide transitions

Date: 2026-11-03
Status: Decided (user, 3 Nov 2026, after stage R, with its defaults)

## Context

Our five inventoried Storyline courses have:
- 1,899 entrances and exits, mostly fade, fly and float (stage L), and also zoom, grow, wipe, split, bounce and swivel;
- 310 motion paths, all lines and arcs, started by 100 triggers with Storyline's `Move` action;
- 44 fade slide transitions.

The user's brief for stage R (3 Nov) asks for:
- **Paths:** line and arc paths drawn and edited on the stage, shown on the timeline, and started on timeline start, at a cue point or by a trigger's "Move" action, as in Storyline.
- **Arabic:** a path mirrors horizontally when its object's layout is mirrored. This is on by default and can be switched off per path. Wipe, split and fly directions stay logical.
- **Effects:** zoom, grow, wipe, split, bounce and swivel, mirrored where they have a direction.
- **Reduced motion:** a path shows the object at its end without moving, and effects fade or appear.
- **AI authoring:** paths, effects and transitions in the outline format and the AI guide.

## Decision

### Effects

`AnimationSpec.effect` gains six values: `zoom`, `grow`, `wipe`, `split`, `bounce` and `swivel`. The pose has scale, a turn about the vertical axis and a cut from each side, so one pure function still gives an object's pose at any time.

- **Zoom:** from 30% size, fading in.
- **Grow:** from nothing to full size.
- **Wipe:** revealed from its side.
  - The side is logical: `start` is the left in English and the right in Arabic, as fly and float are.
  - It is drawn as a CSS `clip-path: inset(…)`.
- **Split:** opens from the middle, either sideways or up and down. It has no side, so it looks the same in both languages.
- **Bounce:** comes 120 px from its side, which is the top by default. It lands and bounces twice, fading in over the first third.
- **Swivel:** turns 90° about the vertical axis to face the learner, fading in.
- **Exits:** each effect reversed.
- **Reduced motion:** every effect becomes a fade.

There are seven new presets, which the outline can also name:
- zoom in;
- grow in;
- wipe in from the start side;
- split open;
- bounce in;
- swivel in;
- zoom out.

### Motion paths

**Format.** An object has `paths`. Each path is a line or an arc with:
- `name`;
- an end, `dx` and `dy` from the object's place, in English-layout pixels;
- `bend`, an arc's bow at its middle, to the left of its way;
- `durationMs`;
- `easing`: steady, speeding up, slowing down, or both (the default);
- `mirror`, on by default.

The arc is a quadratic curve through the line's middle, shifted by `bend`.

**Starting a path.** The new action `{ type: 'movePath', objectId, pathId }` starts it, from any trigger event:
- the timeline starting;
- a cue point;
- a click;
- a state change.

This is what Storyline does. Adding a path also adds "When the timeline starts, move it along the path". Deleting a path deletes the moves along it, and any trigger left empty goes too. The pre-publish check treats a move along a deleted object or path as a broken trigger.

**Where moves start.** Every move starts from the object's own place, and the object stays at the end. This is Storyline's default (relative start point off). Relative paths are left for later.

**Arabic.** A path runs mirrored when:
- the language is Arabic;
- the object's layout is mirrored, meaning its Arabic `x` differs from its English one;
- and the path's `mirror` is on.

Mirroring flips the end's `dx` and the arc's bend.

**The player.**
- It moves the object with the CSS `translate` property, which composes with the entrance and exit transforms. The frames are sampled from the same functions as the editor's playhead, so arcs and easing match.
- **Reduced motion:** the object is at the end at once.
- **A language switch** puts moved objects at their path's end in the new language.
- **Leaving a slide** resets the slide's objects. Moves aren't saved in the resume data, as timeline timers aren't (ADR 0018).

**The editor.**
- **Properties:** a Motion paths group with "Add a line", "Add an arc", and fields for:
  - the name and shape;
  - across, down and curve;
  - how long and the speed;
  - mirroring;
  - Delete.
- **The stage:**
  - It draws the selected object's paths from its middle, with a dashed outline where it ends.
  - It has an end handle and, on an arc, a curve handle, both dragged with the mouse. The fields do the same from the keyboard.
  - In Arabic, a mirrored path shows mirrored and is dragged as it shows.
- **The timeline:** a mark under the object's bar for each move its triggers start when the timeline starts or at a cue point.
- **The playhead** plays those moves.
- **The trigger editor** offers "Move an object along a path".

### Slide transitions

- **Format:** a slide can have `transition: { effect: 'fade', durationMs }`, 500 ms by default.
- **The player:** the slide fades in over the one before. The slide before can't be used and is hidden from screen readers meanwhile, and is removed when the fade ends.
- **Reduced motion:** a fade isn't movement, so the transition stays.
- **The editor:** "Transition into this slide" (None or Fade) and how long it takes, in the slide's properties.

### Outline and guide

Slides in the outline can have:
- `"paths"`: up to 3. Each has a `part` (title, points or illustration, one the slide has), a `shape`, `toward` a logical side, and a `distance`, short (160 px) or long (400 px). Each starts when the timeline starts.
- `"transition"`: `"fade"` or `"none"`.

Paths and transitions are exported the same way. The generated guide describes them and the new presets.

### Schema 9

- Paths and transitions are plain values on existing entities, so older courses need no change.
- The version stops older apps from editing (and dropping) them.

## Consequences

- **Effects:** every entrance and exit effect in our courses is now available.
- **Paths:** every path shape in our courses is now available. Their triggers map to "move along" actions, which a .story salvage tool could use if the user ever wants one.
- **Mirroring:** a path mirrors only where its object's layout does. An object placed the same in both languages keeps its path's way. Authors can stop a path mirroring.
- **Left for later:**
  - relative start points;
  - orienting an object to its path;
  - paths on the course background;
  - other path shapes;
  - more transitions.

  None are in our courses.
- **Resume:** a resumed slide starts again, its paths with it.
