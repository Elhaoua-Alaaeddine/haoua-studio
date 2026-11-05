# 0027. Per-slide navigation, and copy and paste between projects

Date: 2026-11-04
Status: Decided (user, 5 Nov 2026)

## Context

Two smaller items close Phase 2.

**Navigation.** Storyline's slide properties decide, per slide:
- what happens when the learner comes back to the slide;
- which of the player's buttons it shows;
- whether the menu lists it.

Our courses use these for language-choice slides, slides with their own buttons, and slides learners go back to.

**Copy and paste.** Until now it worked within one project: pasting into another project would have pointed at its pictures, variables and recordings, which aren't there.

The user's brief for stage W (4 Nov) asks for:
- **Copy and paste between projects:**
  - objects, slides and layers, with their pictures, recordings and icons;
  - colour roles stay roles and take the target course's colours;
  - triggers and conditions keep working when what they point to comes along, and the paste report lists any reference that couldn't be kept;
  - company details, variables and reporting IDs merge without duplicates, and a reporting ID that clashes gets the next free number.
- **Per-slide navigation:** a slide revisited resumes its saved state or resets to its start; Previous, Next and Submit can be hidden per slide; a slide can be left out of the menu. All in the slide's Properties, mirrored in Arabic.
- **AI authoring:** the navigation settings in the outline format and the AI guide.

## Decision

### Navigation

**Format.** On the slide:
- `revisit`: `resume` or `reset`. Without it, the behaviour so far: the timeline starts again with its layers closed, and objects keep their states, as Storyline's "automatically decide" mostly does.
- `hideButtons`: some of `previous`, `next` and `submit`.
- `hideFromMenu`: true.

**The player.**
- **Resume.** Leaving the slide, the player remembers:
  - its shown layers;
  - what triggers showed or hid;
  - where each timeline was.

  Coming back, it restores them and carries on from there. Timeline-start triggers don't run again. A timeline that had ended comes back past its end, so its end triggers don't run again either. The memory lasts the visit; it isn't in the resume data, to keep that small.
- **Reset.** Coming back, the slide also loses its objects' lasting states, visited ticks included.
- **Hidden buttons** aren't shown in the bar and can't be pressed, from the keyboard either. The bar keeps its layout and mirrors in Arabic as before.
- **Left out of the menu:** the menu leaves the slide out; the other slides keep their numbers.

**The editor.** A Navigation section in a slide's Properties:
- "When the learner comes back to this slide", with three choices;
- a checkbox each to hide Previous, Next and Submit;
- "Leave this slide out of the menu";
- help that says a slide hiding Next needs its own way on.

**The outline.** `navigation: { revisit?, hide?, menu? }` on a slide. It is exported when set. An outline without it leaves the slide's settings alone; `{}` sets the defaults back. The guide says how.

**Schema 14:** a marker migration.

### Copy and paste between projects

**One clipboard for the window.** It now lasts when another project opens. The clip carries what its parts refer to outside themselves:
- the variables and company details it uses;
- its pictures' and recordings' asset records, and their files, read when copying;
- for slides and layers, their script segments and recordings;
- for objects, the layer's triggers that start from them, as Storyline copies them.

**Layers** can now be copied, cut and pasted, from the Layers panel or with the usual shortcuts, onto any slide.

**Pasting.**
- **Files.** Asset keys are the files' content hashes, so a picture or recording has the same key in every project. The editor stores the files the target project lacks, then their records. A file that can't be read is listed in the report, and the picture or recording shows as missing.
  - The copy reads its files with a new app command, `read_asset`. It reads only a key Haoua makes (a SHA-256 in hex and a stored extension) from the open project's assets folder.
  - The CSP stays as ADR 0002 set it: the webview still can't fetch from the asset protocol.
  - `pnpm test:app` checks the command in the real app.
- **Variables** are matched by name (any case) and type. When none matches, a variable is added, with " 2" after its name if the name is taken.
- **Company details** are matched by name. When none matches, a detail is added with the source's values, which the report says to check.
- **IDs inside rich text** are rewritten too, so a variable or detail shown in a text box points at the target's own.
- **Script codes.** A segment keeps its code unless the target course uses it; then it gets the next free code of the slide it lands on. Recordings and objects that start with that segment follow it.
- **Reporting IDs.** A question keeps its reporting ID unless the target course uses it; then it gets the next free number, with its label. Its choices and graded conditions follow.
- **Colour roles** are stored as roles, so they take the target course's colours with no change.
- **Icons and illustrations** carry their drawings, so they need nothing.

**References that can't be kept.** After a paste, every pasted trigger is checked against the slide and course it landed in:
- a trigger whose event is about an object that isn't there is removed;
- an action or condition on a missing slide, layer, object, motion path or variable is taken off;
- a trigger left with no action is removed.

Each removal is listed in the paste report as a sentence, such as "Slide 3: “show layer Feedback” was taken off its trigger." The same check runs for pastes within a project, where a layer or object can be missing on another slide. Two more fixes happen without a report line:
- an object whose scrolling panel didn't come along leaves the panel;
- a pasted result slide keeps only the questions the course has.

**The paste report** is a dialog after a paste:
- from another project, it lists what was added, matched or renumbered;
- after any paste, it lists what couldn't be kept and the files that couldn't be brought.

A paste with nothing to say shows nothing.

## Consequences

- Authors can build a course from parts of others, the reason the user asked for it, without broken pictures, duplicate variables or clashing reporting IDs.
- **Object copies now bring their triggers**, within a project too: pasting a button brings what it does. Duplicate (Ctrl+D) does as well.
- **Slide copies bring their script and recordings.** Duplicate (Ctrl+D) is unchanged: the copy has no script, as before.
- **Clip size.** The clipboard holds its files' bytes in memory until the next copy, so copying a slide with long recordings holds several MB.
- **Resume memory** lasts the visit only. A learner who leaves the course and resumes finds a resuming slide as it starts.
- **Left for later:**
  - copying the course background's objects into another course;
  - pasting into a running preview;
  - Storyline's "automatically decide" as its own choice.
