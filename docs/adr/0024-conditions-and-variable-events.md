# 0024. Conditions on states, all or any, and "a variable changes"

Date: 2026-11-03
Status: Decided (user, 4 Nov 2026, after stage T)

## Context

Until now a trigger's conditions tested variables only, and all of them had to hold. Our courses need more:
- conditions joined by "or" as well as "and";
- conditions on objects' states, most often "Next works once every reveal button has been visited";
- a trigger that runs when a variable changes.

In Storyline the first two take a variable per button or JavaScript.

The user's brief for stage T (3 Nov) asks for:
- **The builder:** conditions read as sentences in the trigger builder, built from dropdowns, with "all of these" or "any of these", and one level of grouping.
- **States:** conditions on variables and object states, Visited included, so that "Next when every reveal button is visited" needs no variables. The click-to-reveal template gets that as a one-click option.
- **The event:** "When a variable changes".
- **AI authoring:** conditions and the event in the outline format and the AI guide.

## Decision

### Conditions

**Format.**
- A trigger's `conditions` are a list. Its new `match` is `all` (the default, so older triggers keep their meaning) or `any`.
- One level of grouping only: no nested groups.
- A condition is either:
  - a variable compared with a value, as before. Its `kind` is `variable` or missing, as in older courses;
  - an object's state: `{ kind: 'state', objectId, is, state }`, as in "Button 2 is Visited" or "Button 3 is not Disabled". The state is a lasting one: normal, selected, visited or disabled.

**Clicks count as visits.** A click now marks any object visited, whether or not it shows a tick, so "is Visited" works for every object.
- This is what ADR 0021 already said: "otherwise marks it visited". Until now the code had done it only for objects with a visited look.

**Next waits for its conditions.** As decided in stage S, a player button is disabled while none of its triggers' conditions hold. Next waiting for every reveal button is then simply Next's own trigger with a "Visited" condition per button.

**The trigger builder.**
- Each condition is a row: what it tests, how, and against what:
  - what it tests: a variable or an object, in two groups of one dropdown;
  - for a variable, a comparison and a value;
  - for an object, "is" or "is not" and a state.
- With two or more conditions, a dropdown chooses "All of these" or "Any of these".
- The sentence joins them with "and" or "or": "When the learner clicks Next, go to the next slide, only if Q1 Score is more than 50 and Button 2 is Visited."

**The pre-publish check:** a state condition on a deleted object is a broken trigger.

### "When a variable changes"

**The event** `{ type: 'variableChange', variableId }`.
- **When it fires:** when a trigger's action gives the variable a different value. Setting the value it already has is no change.
- **How it runs:** it goes through the same queue as state changes, so chains run in order, and the existing cascade limit stops loops.
- **Which variables:** the built-in variables (score, language, progress) aren't offered.
- **The pre-publish check:** an event on a deleted variable is a broken trigger.

### The click-to-reveal option

"Click to reveal, Next after every point" in the New slide menu. It builds the same slide, with the slide's Next trigger needing all three point buttons to be Visited.

### Outline and guide

- **The format:**
  - `"next": { "match"?: "all" | "any", "when": [...] }`: conditions on the slide's Next.
    - Each condition is `{ "opened": layer name }`, meaning its reveal button was clicked, or `{ "variable": name, "operator"?, "value" }`.
    - It can't go with `"scrolling"`, which decides that itself.
  - `"onVariableChange": [{ "variable", "show": layer name }]`.
- **Variables:** the exported outline lists the course's variables, read-only, so an assistant knows their names. Names match ignoring case, and the checks name what exists.
- **Rebuilding:** building again removes the conditions an earlier outline put on Next. The slide remembers that it put them there.
- **Export and the guide:** both cover the same.

### Schema 11

A marker migration. Older apps would read a state condition as a variable with no ID and every list as "all of these", so they must not edit such courses.

## Consequences

- "Next after every point" and similar rules need no variables and no JavaScript.
- Objects that never showed a visited look now become visited when clicked. Nothing looks different, and resume data gains one letter per clicked object per slide, well within the budget the resume test checks.
- **Left for later:**
  - nested groups, such as "(A and B) or C";
  - conditions on layers being shown;
  - events for built-in variables.
