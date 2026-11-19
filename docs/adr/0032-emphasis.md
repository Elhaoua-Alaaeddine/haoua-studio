# 0032. Emphasis animations

Date: 2026-11-15
Status: Decided (user, 19 Nov 2026)

## Context

One of our five courses uses emphasis animations, 12 in all (`docs/INVENTORY.md`): an object that is already on the slide moves or changes for a moment to draw the eye. Haoua had entrances, exits, motion paths and icon motion, but nothing for an object that is already showing. Stage AA of Phase 3 (proposal of 10 Nov) adds it: started on the timeline, at a cue point or by a trigger, and still under reduced motion.

## Decision

- **Five effects,** each played on an object while it shows, then back to how it was:
  - **pulse:** grows by 8% and back;
  - **grow and return:** grows by 18%, holds, and comes back;
  - **spin:** one full turn;
  - **teeter:** rocks side to side, less each time;
  - **colour pulse:** a ring of colour around the object, in a colour role (accent by default), so a client's colours reach it.
- **One emphasis per object,** stored as `emphasis` on the object, in course.json too: effect, length (0.5 to 5 s), plays in a row (1 to 3), and when.
- **When it plays:**
  - a set time after the object appears on its timeline (1 s by default);
  - or only when a trigger plays it, with a new action, "Emphasise an object". A trigger covers the other cases the proposal named: a cue point, a click, a variable changing, as motion paths do (ADR 0022).
- **In the player** it is a Web Animation **added** to the object's own transform (`composite: add`), so an object that is rotated, entering or on a motion path doesn't jump. A hidden object isn't emphasised. Pause holds an emphasis with everything else on the stage (ADR 0029).
- **Reduced motion:** pulse, grow, spin and teeter don't play, so nothing moves. The colour pulse still plays: it doesn't move, and it is the one way left to draw the eye.
- **Flashing:** a colour pulse can't be shorter than half a second, so it never pulses more than twice a second, under WCAG 2.3.1's three flashes.
- **In the editor:** Properties › Emphasis, under Animation. The trigger builder offers "Emphasise an object", listing objects that have an emphasis. The check before publishing finds an "emphasise" action whose object is gone or has no emphasis.
- **In the outline format:** a slide's `emphasis` lists parts (title, points, illustration) with an effect and `after` seconds. It is exported back by name, never as numbers of pixels, and the AI guide says to use it sparingly.
- **Schema 15:** stage Y's version marker now also covers emphasis. 15 hasn't been released, so no new version is needed.

## Consequences

- The course with emphasis animations can be rebuilt.
- Emphasis doesn't show on the editor's stage, as entrances don't. The preview plays it.
- Learners with reduced motion lose four of the five effects. Authors who need the eye drawn for everyone can use a colour pulse.
