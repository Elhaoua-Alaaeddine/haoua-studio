# 0011. Quiz authoring

Date: 2026-10-17
Status: Decided (21 Oct 2026: its open points are settled, decision 34 was already Decided)

## Context

Stage G makes the quiz authorable. The player has played questions, feedback layers and the result slide since stage D (ADR 0007), but until now only the sample course had any, built in code. Four of the five current courses have multiple-choice questions (42 in all) and a result slide (inventory). Authors know Storyline's question slides, its Form View and its Quizzing slides.

## Decision

**Ready-made slides.** "New slide" is a split button, like PowerPoint's. One click adds a blank slide (Ctrl+M still works), and the arrow offers:
- **Multiple choice question:**
  - an empty question text box and the choice list with four empty choices;
  - Correct and Incorrect feedback layers, each with a neutral panel (decision 28), a short message in both languages ("Correct." / "إجابة صحيحة.", "Incorrect." / "إجابة غير صحيحة.") and a Continue button that goes to the next slide;
  - Storyline's default trigger: Submit grades the answer.
- **True/false question:** the same, with True/صح and False/خطأ, reported as `true` and `false` as SCORM requires. The two answers can't be removed or reordered, and their IDs can't change.
- **Result slide:**
  - the score as a variable (`Your score: 80%`, the percent sign from the variable's format);
  - a Passed layer;
  - a Failed layer with a centred Try again button that retries the quiz;
  - the default trigger that submits the results when the slide starts.

  A course has one result slide in Phase 1, so the menu greys the item out once there is one. More than one comes in Phase 2.

Positions are laid out for 1280×720 and scale to the course's slide size. Text the author must write (the question, the choices) starts empty. On the editor's stage an empty choice says "Choice A: type it in the Question tab" instead of falling back to English, so a gap shows. Feedback, buttons and the result messages start in both languages, since most courses keep them.

**The quiz form.** A question or result slide gets a third tab in the side panel (Question or Result), like Storyline's Form View. A new quiz slide opens on it. The Question tab holds:
- the text box that asks the question (its text is the LMS description);
- the choices, each in English and Arabic, with "Right answer", move up and down, delete (at least two remain) and "Add a choice" (up to ten);
- options: shuffle (multiple choice only), "Show correct/incorrect on choices" and points;
- the layer to show when the answer is right and when it is wrong;
- the reporting IDs, under "Reporting IDs (advanced)".

The Result tab holds the Passed and Failed layers, and points to Course settings for the pass mark and retries. Deleting a layer that a question or result shows clears that link in the same undo step.

**Reporting IDs.**
- They stay generated (`Q01`, `Q01_A`) unless the author changes them.
- A label from the question (20 Oct 2026, the user's rule), so an LMS report says which question a row is about:
  - A new question starts as `Q01`, since its text starts empty.
  - When the author first leaves its question text box with English in it, the ID becomes `Q01_` plus up to three meaningful words of the English text: lowercase ASCII, accents dropped, at most 30 characters (`Q01_receive_email_technical`). Small words such as "you", "the" and "what" are skipped.
  - That happens once. Later changes to the text leave the ID alone, so reports stay matched.
  - An ID the author sets under Advanced is never relabelled. Questions made before this rule, and the sample's `Q01`, keep their IDs.
  - Choices keep the number part: `Q01_A` in SCORM 2004, letters in SCORM 1.2.
  - A copied question gets the next number and keeps the label (`Q03_receive_email_technical`).
- An ID is 1 to 64 characters: letters A to Z, digits, `_`, `-` and `.`. That is safe as an identifier in SCORM 1.2 and 2004.
- Question IDs are unique in the course, choice IDs within their question. The form explains a refused ID and keeps the old one.
- Renaming a question renames its choices that still follow its old ID (`Q01_C` becomes `PHISH-01_C`), so the two stay matched. A label doesn't count: `Q01_receive_email` and `Q01` both give `Q01_C`.

**Shuffled choices.**
- A shuffled question gets its own order the first time an attempt shows it.
- The order holds for that attempt, through a language switch and a resume. In the resume data it takes one base-36 character per choice, and it is dropped if the course was republished with other choices.
- A retry is a new attempt, so it shuffles again.
- Answers are reported by the chosen choice's ID, never its place.
- The editor's stage always shows the authored order.

**Numbers as typed.** `normalizeDigits` and `parseNumber` in `@haoua/course-format`:
- They read Western, Arabic-Indic (٠–٩) and Persian (۰–۹) digits, the Arabic decimal and thousands separators, a minus sign (− or `-`), direction marks and spaces between thousands.
- A lone comma is a decimal comma ("2,5" is 2.5) unless it groups thousands ("1,000" is 1000).
- The editor's number fields use them now, so Arabic-keyboard digits work there. Numeric questions will use them in Phase 2.

## Consequences

- Authors build a question by filling a form, and design its look on the stage as on any slide.
- The pre-publish check (stage H) sorts quiz problems as the user decided on 19 Oct:
  - **Warning:** text missing in one language. Learners then get the other language, as the player falls back to it.
  - **Error, blocks publishing:** text missing in both languages, an empty question, or a question with no right answer.
- 19 Oct 2026: the user confirmed a new choice order on every retry (decision 34 Decided).
- A course with two result slides (one current course has two) waits for Phase 2.
- Changing a reporting ID after learners have answered splits the LMS report. Keeping the IDs under Advanced, with a warning in their help text, is the guard for now.
