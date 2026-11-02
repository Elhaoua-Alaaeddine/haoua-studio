# 0021. States, layer settings and the course background

Date: 2026-11-03
Status: Proposed

## Context

Stage Q of Phase 2 (approved 3 Nov) covers three things.

- **Built-in states.** Every state in our Storyline courses is a built-in one: hover, down, selected, visited and disabled. A visited tick on reveal buttons is the most common.
- **Layer settings.** Storyline's "hide other layers", modal layers, and pausing the slide while a layer shows.
- **A course background.** It replaces slide masters. The user asked for it on 3 Nov: "a layer shown behind every slide that can hold a picture, shapes in colour roles and logo slots, so a client's logo and brand bar appear on every slide after applying a profile", with a per-slide "Hide background".

The user answered two questions for this stage:

- **Where the background is edited:** at the top of the slide list. While it is selected, a coloured banner says "Editing the course background: changes appear on every slide".
- **How states are made:**
  - States are automatic and editable.
  - When the button colour is already very dark, hover and pressed are lighter instead of darker.
  - The visited tick sits on the inline-end side, so it mirrors in Arabic.
  - The tick isn't shown by colour alone.

## Decision

### States

**Format.**
- An object can have looks for `hover`, `pressed`, `selected`, `visited` and `disabled`.
- A look can set any of these: fill, border, text colour (each a colour role in the editor), opacity, and a tick (visited only).
- A state with no look shows the object as normal.
- Normal, selected, visited and disabled last. Hover and pressed come from the pointer and the keys: Enter and Space press a focused object.
- When several states apply, the strongest wins, in this order: disabled, pressed, hover, selected, visited.

**Automatic looks.** Buttons get these on export, unless the author set the state or turned it off:
- **Hover and pressed:**
  - 12% and 24% darker;
  - 18% and 34% lighter when the button's fill is darker than 0.12 relative luminance.
- **Disabled:** 45% opacity.
- **Visited:** a tick, on buttons that show a layer.

The editor stores only the author's own looks: `null` is "off", missing is "automatic". So a profile's colours flow into the automatic looks.

**Behaviour in the player.**
- **A click:**
  - toggles `selected` on an object that has a selected look;
  - otherwise marks it `visited`.
  - A click on a disabled object does nothing.
- **Accessibility:**
  - A selectable object has `aria-pressed`.
  - A disabled object has `aria-disabled`.
  - The tick is an icon with visually hidden words in the learner's language: the new player label `visited` ("Visited" / "تمّت زيارته").
  - The tick sits at `inset-inline-end`.
- **Triggers:** a "change state" action and a "state changes" event.
  - Either one on a deleted object is a broken trigger in the pre-publish check.
- **Resume:** lasting states are kept per slide as one letter per object (`-`, `s`, `v`, `d`) under the key `os`. This keeps the 4096-character SCORM 1.2 budget.

**Editing.** A States group in Properties for buttons, shapes and text:
- a state picker;
- Automatic (buttons only), No change, or Its own look;
- colour-role fields;
- a short explanation of the state.

The stage shows the state being edited while the group is on screen.

**Choices.** Choices keep their native radio buttons and the quiz's answer marks. They get no states of their own.

### Layer settings

- **Hide other layers:**
  - Showing the layer hides the slide's other layers.
  - New layers have it on, as in Storyline.
  - This includes the click-to-reveal template, the outline's reveal layers and quiz feedback.
- **Modal:** while the layer shows, only it can be used. The last modal layer shown wins, and quiz feedback is always modal.
- **Pause the slide:** the slide's timeline waits while the layer shows, and carries on when it closes.

The base layer has no settings. They are edited in Properties when a layer is picked and nothing is selected.

### The course background

- **Storage:**
  - Its objects live in two new top-level types, `backgroundObjects` and `backgroundOrder`.
  - It works like segments (ADR 0017): older courses need no change, and two devices can't collide creating it.
  - It needs a marker migration to schema 8.
- **Editing:**
  - The editor reaches it as a slide with the ID `background` and only a base layer, through the same object commands as any slide.
  - It has no triggers, timeline, layers or script.
  - Its objects have no states, because nothing behind a slide can be clicked.
- **Export:**
  - Colour roles and logo slots resolve on export. Applying a client profile brands every slide.
  - course.json gets `background` (a layer) and per-slide `hideBackground`.
  - The player draws the background first, under the base layer, on no timeline.
- **The editor's display:**
  - It is pinned above the slides in the slide list, reached with the arrow keys, and never numbered, moved, copied or deleted.
  - The banner shows while it is edited.
  - The stage and the thumbnails draw it behind every slide. It can't be picked on a slide.
- **Hiding it:** "Hide the course background on this slide" is in the slide's properties. The outline format has `hideBackground` too.

## Consequences

- **What existing courses get:**
  - Every button gets hover, pressed and disabled looks without any work.
  - Every reveal button gets its tick.
- **What authors can change:** a course can turn the automatic looks off one state at a time.
- **Profiles:** one background per course, so applying a profile brands every slide. Slides that need the whole screen opt out.
- **Arabic labels:** "تمّت زيارته" and the trigger sentences need a native speaker's check before team rollout.
- **Left for later:**
  - Custom named states, and states on choices.
  - A second background per section.
  - The background's own timeline or motion.
- **Stage T:** the "state changes" event already exists, so stage T keeps AND/OR conditions and "a variable changes".
