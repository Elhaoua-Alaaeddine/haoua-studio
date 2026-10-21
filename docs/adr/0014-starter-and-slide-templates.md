# 0014. Starter course and slide templates

Date: 2026-10-20
Status: Proposed (Decided after the user's usability test)

## Context

All five current courses share one structure: a language choice, then an intro, content, a scenario, a quiz and the results (`docs/INVENTORY.md`). In Storyline every slide is built twice, once per language. Decision 20 asks for a starter course with that structure and slide templates for the most used patterns. Show layer is the second most common trigger action (234 uses), mostly for click-to-reveal. Phase 1 can build three of the five patterns on the checklist: click-to-reveal, a multiple-choice question and the results. Scrolling panels come in Phase 2 and narration in Phase 3.

## Decision

**Starting a course.** The New project dialog has "Start from" (the user's choice, 20 Oct):
- **Security-awareness starter**, selected by default.
- **Blank course**: one empty slide, as before.

**The starter** has six slides, built from the same templates the New slide menu offers, in English and Arabic:
1. **Choose your language**: both languages on one slide, an English button and an العربية button, each changing the language and going to the next slide.
2. **Intro**: the course title and three learning objectives as a list.
3. **Key points**: the click-to-reveal template.
4. **Scenario**: a short situation and two options; each option shows its own feedback layer with a Close button, so the learner can try both. The scenario isn't scored.
5. **Question**: the multiple-choice template.
6. **Your result**: the result template.

Text the author must replace says so in both languages ("Write the course title"). The pre-publish check refuses to publish while any of these instructions is left as it is, in either language (user, 21 Oct; the Arabic text was approved the same day). The question starts empty, as a new question does, so the check also stops a course whose quiz was never written.

**Slide templates**, in the New slide menu next to the quiz slides:
- **Click to reveal**: a title and three buttons, each showing its own layer with a panel, text and a Close button. Authors delete the buttons they don't need with their layers.
- **Multiple choice**, **True/false** and **Result** are unchanged (ADR 0011).

**Where the code is.** The templates are functions in `@haoua/schema` (`templates.ts`) that build slides through `CourseDoc`, like the quiz templates. Each is one undo step. Positions are for 1280×720 and scale to the course's stage. Text is centred or placed so that the Arabic layout needs no change.

## Consequences

- A new course starts with the structure every current course has, in both languages, with no slide built twice.
- The starter's Arabic text needs the same native-speaker review as the sample's.
- More templates (scrolling policy panel, narrated content) join the New slide menu in Phases 2 and 3.
