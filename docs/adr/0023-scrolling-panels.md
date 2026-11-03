# 0023. Scrolling panels and the scrolling policy

Date: 2026-11-03
Status: Decided (user, 3 Nov 2026, after stage S)

## Context

All five inventoried courses use Storyline's scrolling panels, 41 in all. Storyline stores them as `dragDropPnl` objects named "Scroll". The most common use is an Acceptable Use Policy that learners must read to the end before going on, which Storyline can only do with JavaScript.

The user's brief for stage S (3 Nov) asks for:
- **Content and scrolling:** a scrolling panel that holds any objects, scrolled by mouse wheel, touch, keyboard and screen reader.
- **Arabic:** the scroll bar on the left, checked in all three browser engines.
- **A trigger event**, "when the learner reaches the end of the panel", so a policy slide can enable Next or an "I have read the policy" button only then.
- **A template:** a scrolling policy in the New slide menu, in both languages and in colour roles.
- **AI authoring:** panels and the event in the outline format and the AI guide.

## Decision

### The panel

**Format.**
- A new object type, `panel`, with a box style: fill, border and corners in colour roles.
- Any other object can sit in a panel by naming it as its `panelId`, on the same layer. A panel can't sit in a panel.
- Objects in a panel keep their geometry in slide coordinates, so:
  - moving the panel moves them, both in the stage and in the schema's `editGeometry`;
  - the Arabic mirroring and per-language positions work as for any object.
- Deleting a panel deletes what is in it, as in Storyline, in one undo step.
- A `panelId` that names nothing on the layer is dropped on export, and the object simply shows on the slide.
- Schema 10 is a marker migration.

**The player.**
- The panel is a scroll container: `overflow-y: auto`, never sideways, with `overscroll-behavior: contain` and `touch-action: pan-y`. Mouse wheel, touch and keyboard all work natively: the panel takes focus, and arrow keys, Page Up and Down, Home, End and Space scroll it.
- Its contents are moved inside it, placed from its inner corner, so they scroll and are clipped with it.
- It is a `region` named by its alt text, so screen readers can find it and read its contents in order.

**The scroll bar** sits where the panel's direction puts it: on the right in English and on the left in Arabic. The panel takes the course's text direction.
- **Measured, not assumed:** an end-to-end test checks where the content starts, which a bar on the left moves in by its width. It runs in all three engines, which agree.
- **How the test gets real bars:** headless browsers draw overlay scroll bars that take no room. So it runs Chromium without its hidden scroll bars, Firefox headed with overlay scroll bars off, and WebKit with a styled bar. WebKit's `clientLeft` leaves out a left scroll bar, so the test reads the content's position instead.

### The end of the panel

**The trigger event** `{ type: 'panelEnd', objectId }`: "When the learner reaches the end of <panel>".
- **When it fires:** once a visit, when a marker after the last object in the panel comes into view. An IntersectionObserver on the panel watches it.
- **How it counts the end:** whatever brings the end into view counts: the wheel, touch, keys, or a screen reader or focused control scrolling it.
- **Short content:** a panel whose content fits is seen in full as soon as it shows.
- **Before the slide starts:** an end reached while the slide waits (the resume prompt or the Start overlay) is passed on once the slide's timeline starts.
- **The pre-publish check:** a trigger waiting for the end of a deleted panel is a broken trigger.

**Next waits for its conditions.** A player button is disabled while none of its triggers would do anything: none is on with its conditions holding.
- **What it enables:** with this, Next can wait for a variable that the end of a panel sets. Before, Next showed as enabled and did nothing.
- **Other slides:** this changes nothing for slides whose Next triggers have no conditions.

### The scrolling policy template

The template, in the New slide menu:
- a title;
- a scrolling panel ("The policy" / "نص السياسة") holding a text box taller than the panel, whose instruction text blocks publishing until it is replaced;
- an "I have read the policy" / "قرأتُ السياسة" button.

Its triggers:
- the timeline starting disables the button;
- the end of the panel makes it normal;
- clicking it sets a new boolean variable, "Policy accepted" (numbered when one exists), and goes to the next slide;
- the slide's Next waits for the same variable.

All colours are colour roles.

### Outline and guide

- **The format:** a `"titleAndBody"` slide can have `"scrolling": {}` or `"scrolling": { "confirm": text }`. Its points become paragraphs in a panel, as many as the text has, and the learner must reach the end before going on.
  - **With "confirm":** the button, its words from the script, works from then on.
  - **Without it:** Next waits for the end.
  - **The variable:** the slide keeps it, so building again reuses it and removes the earlier panel, triggers and Next condition.
- **Export:** the same.
- **The guide:** describes it.

## Consequences

- Policies and other long texts no longer need JavaScript to wait until they've been read.
- What counts as read is that the end came into view. Nobody can tell whether the learner actually read it, in Storyline or here.
- On Windows 11 with overlay scroll bars, which is the default in Firefox, a learner may not see a scroll bar until scrolling. The panel's frame and the disabled button show that there is more. A styled scroll bar that always shows is left for later, if testing calls for it.
- **Left for later:**
  - scrolling sideways;
  - panels in panels;
  - a panel on the course background;
  - remembering where a learner had scrolled after resume. A resumed slide starts again, its panel back at the top.
