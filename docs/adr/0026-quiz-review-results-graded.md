# 0026. Quiz review, several result slides, multiple response and graded slides

Date: 2026-11-04
Status: Decided (user, 4 Nov 2026, after stage V: all five choices kept)

## Context

Phase 1 gave us one kind of quiz: multiple choice and true/false questions, and one result slide that scores every question. The inventory (`docs/INVENTORY.md`) shows our Storyline courses also use:
- quiz review slides, in 3 of 5 courses;
- more than one result slide, in 4 of 5 courses;
- multiple response questions, in 1 course;
- a course whose checkboxes and buttons are graded through variables and states instead of quiz slides (the Data Classification course: 88 checkboxes and 154 buttons).

The scripts end their quizzes with a results slide showing "Review Quiz".

The user's brief for stage V (4 Nov) asks for:
- **Review:** "Review quiz" on the result slide goes through the questions showing the learner's answers. A course setting, "Show the right answers in review", is on by default.
- **Several result slides:** each covers a chosen set of questions. One result slide is reported to the LMS, the last by default, chosen in Course settings.
- **Multiple response:** all-or-nothing scoring, as Storyline's default. Reported in each standard's own format: in SCORM 2004, choice IDs separated by `[,]`; in SCORM 1.2, letters separated by commas. Both checked in the Moodle harness.
- **Graded slides:** any slide can become a graded question whose right answer is a set of conditions, reported to the LMS as an interaction.
- **AI authoring:** all of it in the outline format, the script importer where scripts show it, and the AI guide.

## Decision

### Multiple response

**Format.** `question.type` is `multipleResponse`, with `correctChoiceIds`: the right choices. `correctChoiceId` stays null.

**The player.**
- The choices are native checkboxes in the same fieldset the radio buttons use, so keyboard, screen readers and right-to-left layout work as before.
- **Submit** works once at least one box is ticked.
- **Scoring** is all or nothing, as Storyline's default: right only with every right choice and no other.
- The picked choices are kept in the authored order, so the same answer always reports the same way.

**Reporting.** A `choice` interaction in both standards:
- SCORM 2004: the choices' reporting IDs separated by `[,]`, such as `Q03_A[,]Q03_B[,]Q03_D`, for the learner's response and the right pattern.
- SCORM 1.2: the choices' letters separated by commas, such as `a,b,d`.
- Checked in the Moodle harness on 4.5 and 5.3 in both standards (`e2e/moodle/quiz.spec.ts`): Moodle stores exactly these.

**The editor.**
- "Multiple response question" in the New slide menu.
- A multiple choice question can switch to it ("Right answers": one or several) and back, keeping as much of its right answer as fits.
- Each choice's "Right answer" is a checkbox.

### Several result slides

**Format.**
- `result.questions`: the question slides it scores, by ID.
- Without it, the default: the questions after the result slide before it, or since the start of the course, up to this one. A course with one result slide scores all its questions, as before.
- `settings.quiz.reportedResultId`: the result slide whose result goes to the LMS. Without it, the last one.

**The player.**
- Each result slide has its own result, kept in the quiz state and the resume data by its ID (key `rs`). Data saved before reads its one result as the reported slide's.
- The built-in Score shows the current result slide's own score, and elsewhere the reported one's.
- Only the reported slide's result sets the LMS's score, completion and success.
- **Try again** on a result slide clears only its own questions and its result. A graded slide's objects go back to their normal state too.

**The editor.**
- Any number of result slides from the New slide menu.
- The Result panel lists the course's questions as checkboxes, the default ones ticked, with a button back to the default. It says whether this slide's result reports.
- Course settings, Quiz: "Result reported to the LMS", when there is more than one.
- **The pre-publish check** warns about a question no result slide scores.

### Quiz review

**The action** "Review the quiz" (`reviewQuiz`). New result slides have a "Review quiz" button that runs it ("مراجعة الاختبار" in Arabic), under the Passed or Failed message.

**The player.**
- It goes to the result slide's first question, with the learner's answers locked.
- Next and Previous in the bar go through the questions; Next after the last goes back to the result slide. Going anywhere else also ends the review. Review is not saved for resume.
- No trigger of a reviewed question runs: no feedback layer, no Submit, and clicks change nothing, a graded slide's objects included.
- **A line over the question** says how the learner did: "You answered this question correctly.", "Your answer to this question was incorrect." or "You didn’t answer this question.".
  - It is a player label in both languages, with an icon as well as a colour.
  - Screen readers announce it.
- **Marks.**
  - The learner's choices show ✓ or ✗, even where the question hides marks after Submit.
  - With the course setting "Show the right answers in review" (on by default), a right choice they missed shows ✓ with a dashed outline.
  - A graded slide shows the line only: its right answer is conditions, which have no picture.

**Fix found on the way.** A shown layer covered the base layer and took its clicks, so the result slide's button under its message didn't work. Layers now let clicks through, except on their own objects. A modal layer still blocks the slide by making it inert, as stage Q decided.

### Graded slides

**Format.** Any content slide can become `kind: 'question'` with `question.type` `graded` and `correctWhen: { conditions, match }`. These are a trigger's conditions, on the slide's objects' states and the course's variables, all or any of them. It has no choices.

**The editor.**
- "Grade this slide as a question" is in a content slide's Properties. The slide keeps everything on it, and its first text box is the question the LMS sees.
- The Question tab shows "Graded slide":
  - the right answer, as the trigger builder's condition rows;
  - points;
  - feedback layers;
  - the reporting IDs;
  - "Stop grading this slide".
- A new condition starts as "the slide's first object is Selected", the checkbox case.

**The player.**
- Next grades it before going on: grading puts "submit answer" first on the slide's Next triggers, or adds Submit when it has none.
- It is right when the conditions hold, and it needs at least one.
- Result slides count it like any question.

**Reporting.** A `choice` interaction whose choices are the conditions, by place: `Q05_1`, `Q05_2`… (in SCORM 1.2, `a`, `b`…).
- The learner's response is the conditions that held. It is left unset when none held, because an empty choice response isn't valid.
- The right pattern is all of them. With "any of these", there is one pattern per condition.
- An admin reading the report sees which conditions the learner met. The editor lists each condition's ID beside its sentence.
- Checked in the Moodle harness with the sample's "Three warning signs" graded: Moodle stores `Q02_1` and `a`.

**The pre-publish check:** a graded slide without conditions, or with a condition on a deleted object or variable, is an error.

### Scripts, outlines and the guide

**The script importer.**
- "Correct answers: A, C" (or "A and C"), `[CORRECT] A, C`, or several green Arabic choices make a multiple response question.
- A results slide keeps its Review quiz button only where the script shows "Review Quiz" (or "مراجعة الاختبار"). Our scripts do.
- Several results slides each score the questions since the one before, by the default.
- The writers' guide says both.

**The outline.**
- `graded: { match?, when }` on a content slide, with the same conditions as `next` (a reveal layer opened, a variable's value).
  - The slide remembers that an outline graded it, so an outline without `graded` stops grading it.
  - Graded slides made in Haoua are left alone, as questions are.
- Read only:
  - a question slide's `question.type`;
  - a result slide's `result`: its questions, whether it reports, and whether it has Review quiz.

**The AI guide** has `graded`, and a Quizzes section that says what the read-only parts mean.

### Schema 13

A marker migration. An older app would read multiple response as multiple choice, score every question on one result slide, and drop graded slides' right answers.

## Consequences

- Our courses' review slides, several result slides, multiple response questions and graded checkbox slides need no workarounds.
- **The resume data** grows by each result slide's score and by several choice IDs per multiple response question. The budget test now has every question multiple response, with three choices ticked, and four result slides; it still fits SCORM 1.2.
- **Layers** no longer block clicks on what shows through them, which is Storyline's behaviour. Slides that relied on the old blocking should use a modal layer.
- **Left for later:**
  - partial credit for multiple response;
  - a pass mark per result slide;
  - showing a graded slide's right answer in review;
  - question banks (in the backlog).
- **Manual checks** are in "Before team rollout":
  - review with NVDA in both languages;
  - a graded checkbox slide built by hand;
  - the reports in the real LMS.
