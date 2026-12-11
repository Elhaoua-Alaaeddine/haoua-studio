# 0044. Building from our real scripts

Date: 2026-12-01
Status: Decided (user, 1 Dec 2026, with the answers to `docs/proposals/real-script-workflow.md`)

## Context

Our real workflow:
1. Writers write the script in Word, in our usual two-column format with no markers, and it goes through reviews.
2. The voice studio records from the reviewed script, before the course is built.
3. Then the course is built in Haoua, with only some of the script's text on screen.

Haoua presented the marker template as the way to write a script. The dry run (`docs/verification/dry-run.md`) showed that most of the unmarked path already works. It left three gaps:
- the wording;
- questions the script doesn't mark in a way the importer reads;
- recordings made before Haoua, which can't carry Haoua's codes.

## Decision

The user's answers (1 Dec):
1. **Unmarked scripts are the main path.**
   - The template moves to Help, as "Script markers (optional)…".
   - The marker guide is the source of the AI guide's quiz rules.
2. **Answer 9 of Phase 5 and decision 41 change as the proposal words them** (ADR 0041's amendment). A question's words come only from the script, by the importer, the Script tab or an outline, with every word of an outline's question found in the script.
3. **The Script tab marks questions.**
   - A role menu on each part of the script: Text, Question, Answer, Right answer, Place or match, Typed answer, Feedback if right, Feedback if wrong.
   - Then "Make a question", with a preview of the question before it is built, in one undo step.
4. **Recordings: the recording list goes to the studio right after review** (option A).
   - **Codes come from the script's own numbers** where it has them: "Slide 4" is S04 and "Q2" is Q02. Elsewhere they come from the slide's place, never one another slide's parts already use.
   - **Codes are never renumbered** when slides are added, moved or deleted, such as a language slide or a draw slide.
   - **Exporting the recording list fixes the codes it lists.** A listed part's code can't be renamed, and pairing the slide again keeps each listed code with its own words.
   - Matching the studio's own naming (option B) stays the fallback, once we know it. Matching by order (option C) is not done.
5. **final-checks.md and CHECKLIST.md:** importing one of our normal scripts replaces the native speaker's check of the template's first page. The voice studio gets the recording list with the reviewed script.

Also (user): **nothing in a script is dropped silently.** Lines after a question's choices are kept as a part of the script, listed in the import's summary, and can be marked as feedback with the role menu.

## How it works

- **One builder.** "Make a question" writes the slide's marked parts as a one-slide outline with a `question`, as Make a reveal writes its reveal. The outline's checker and builder do the rest, so the Script tab and an assistant's outline share the verbatim check.
- **In place.** The slide becomes a question slide:
  - it keeps its ID, its script, its recordings and its pictures;
  - its text boxes give way to the question template's question box and choice list;
  - it gets Correct and Incorrect feedback layers. Feedback from the script goes on them and is heard there.
- **The outline's `question`.** On a content slide it holds:
  - a type;
  - a prompt;
  - choices, each optionally "right": true and, for drag and drop or matching, the place it goes;
  - places;
  - typed answers or a number;
  - feedback if right and if wrong.

  Every string is looked up in the slide's script. If one isn't found, the whole question is left out.
- **The right answer.**
  - Where the script states one ("Correct answer: B"), the outline's must agree, or the question is a problem.
  - Where it doesn't, the outline review lists the question with its right answer, and Build waits until the author ticks it.
  - A numeric question's number must appear in the script.
- **Codes.** The importer keeps each slide's heading from the script ("Slide 4", "Q2"). The recording list shows it, so the studio finds each row.

## Consequences

- Writers keep their format. The builder imports the reviewed script into the course's project and sends the recording list with it, before any design.
- Questions an outline marks need the author's tick only where the script doesn't state the answer.
- A course written before this change keeps its codes. Only new imports take the script's numbers.
- No new dependency, and no schema change: new part roles are new values of a part's kind (older apps read them as text), and the script's heading and a part's "listed" mark are new optional fields.

## Amended 8 Dec 2026 (user, ADR 0046)

Our audio is recorded from the reviewed script before Haoua sees it, so importing it as it is named is now the main path (ADR 0046). Answer 4's recording list, sent to the studio right after review, stays as an option; its codes from the script's numbers and their fixing once exported are unchanged.

## Amended 11 Dec 2026 (user, ADR 0048)

The AI guide's "Marking a question" no longer quotes the marker guide: it describes the outline's own fields, with a full example, because our scripts don't use markers. An assistant marks a right answer only where the script names it or the author says which; otherwise Haoua asks the author on import. An outline may change a question, and its right answer, when the author asks: the review lists the change for the author to tick.
