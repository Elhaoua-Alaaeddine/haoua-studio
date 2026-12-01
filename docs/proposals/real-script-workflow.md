# Proposal: building from our real scripts

1 Dec 2026. **Decided 1 Dec 2026** with the user's answers, recorded in ADR 0044 and decision 70:
1. Unmarked scripts are the main path; the template moves to Help as "Script markers (optional)…", and the marker guide is the source of the AI guide's quiz rules.
2. Answer 9 of Phase 5 and decision 41 change as worded below.
3. The role menu and Make a question, with a preview of the question before it is built, and one undo step.
4. Option A, on one condition: recording codes are fixed once the recording list is exported. They come from the script's own slide numbers ("Slide 4" is S04) where the script has them, and are never renumbered when slides are added, moved or deleted. Option B stays the fallback once we know the studio's naming. No option C.
5. Yes to both.

Also: nothing in a script is dropped silently. Lines after a question's choices are listed in the import summary, and the author can mark them as feedback with the role menu.

Our real workflow:
1. Writers write the script in Word, in our usual two-column format with no markers, and it goes through reviews.
2. The voice studio records from the reviewed script, before Haoua sees it.
3. Only then is the course built in Haoua, with only some of the script's text on screen.

Haoua's guides and app present the marker template as the way to write a script. Writers won't use it. This proposal makes the unmarked script the main path and covers the three gaps it leaves: wording, quizzes, and recordings made before Haoua.

## In short

- **Most of it works already.** The dry run (`docs/verification/dry-run.md`) built three courses from our real unmarked scripts, and 72 learner runs passed in Moodle.
- **Wording (S, 2 to 3 days):** the unmarked script becomes the main path in the app and the user guide. The marker template becomes optional, and its guide becomes the source for the AI guide's quiz rules.
- **Quizzes (M, about 2 weeks):** the author marks a question in the Script tab, and an outline can mark one too, as long as every word is found in the script. This changes answer 9 of Phase 5 and decision 41 (both Decided), so it needs your yes.
- **Recordings (S, 2 to 3 days):** I recommend importing the script right after review and sending the studio Haoua's recording list with it.
- **final-checks.md:** "check the template's first page" becomes "import one of our normal scripts and check the result".
- **No new dependency.**

## What already works

From the dry run on 19 and 21 Nov, using the three real scripts without markers (courses A, B and C):

- **Reading the script by its shape:**
  - slides and titles;
  - points written as a heading over an explanation, with the heading in bold;
  - lists that end where they end;
  - the builder's directions left out, and listed.
- **Questions:**
  - multiple choice, multiple response and true/false;
  - the right answer from a "Correct answer" line in English, or from the green choices in Arabic, with a warning when the two disagree;
  - the pass mark, and a Review quiz button when the script asks for one;
  - question slides named after their question.
- **Scenarios:** options and outcomes, each outcome on its own layer and heard there.
- **Pairing:** English and Arabic split into the same parts, down to line breaks. Pair fixes the rest by hand.
- **Step 3, only some text on screen:** this is already Haoua's model.
  - Every part of the script is narration and captions.
  - The author puts on screen only what the slide needs, with Put on slide, Make a reveal (4 actions per reveal slide) or an outline.
  - An outline's on-screen text is held to the script by the verbatim rule: all 39 texts in course C were accepted.
- **Recordings:** 348 files matched by name, whatever their format, and text followed the narration. But the test clips had been renamed to Haoua's recording list. Recordings made before Haoua wouldn't be, which is gap 3.
- **The result:** each course was published as SCORM 2004 and 1.2, and every learner run in Moodle 4.5 and 5.3 completed and passed with 100.

## 1. Wording: the unmarked script first

**In the app:**
- New project and Import script keep their text ("a two-column English | Arabic script"). That already fits.
- After an import, the dialog says what it read: slides, questions with their right answers, scenarios, the pass mark. It then lists what to check, as it does today, so the author knows the shape was understood.
- "Save the Word template for scripts…" moves from the Project menu to Help, as "Script markers (optional)…".
- The message for a marked script stays.

**In the user guide (§7):**
- It starts with our normal script.
- It explains what the import reads from the script's shape.
- It explains what to check afterwards.
- Markers come last, as an option for writers who want certainty.

**`docs/guides/script-writing.md`:**
- It becomes "Script markers (optional)".
- Its "Scripts without markers" section, which calls them "older scripts", is removed.
- The release's page list renames it to match.

**The AI guide:** the marker guide's question rules (each type, how its right answer, places, matches and typed answers are written) become the source of the AI guide's new section on marking questions (section 2). The Word template is already generated from this guide, and the AI guide's section would be generated from it the same way, so the rules can't drift apart.

## 2. Quizzes from an unmarked script

**Today:**
- Multiple choice, multiple response and true/false import when the script states the right answer.
- If it doesn't, the slide comes in as a content slide, and the author rebuilds the question from the template by retyping it. That loses the script links.
- Feedback: any line after a question's choices goes nowhere, and nothing says so. The real scripts I checked have no feedback lines, so the template's "Correct." and "Incorrect." were used.
- The Phase 5 types (drag and drop, matching, sequence, text entry, numeric), banks, attempts and time limits are read from markers only.

**Proposed:**
- **The importer keeps lines after the choices** as a part of the script, and lists them, instead of dropping them.
- **Marking in the Script tab:**
  - The author picks a part's role from a menu: Question, Answer, Right answer, Place or match, Typed answer, Feedback if right, or Feedback if wrong.
  - Make a question from this script then turns the slide into a question of the chosen type. It works like Make a reveal: one undo step, with script links and recordings kept.
  - Feedback goes on the Correct and Incorrect layers and is heard there, as scenario outcomes are.
  - Pair splits a part first when a question and its choices came in as one part.
- **Marking in an outline:**
  - A content slide can carry a `question` with its type, prompt, choices (or items, places and typed answers), its right answer, and feedback if right and if wrong.
  - **The verbatim rule applies to every string.** Each must be found in that slide's script or title, and what lands on the slide is the script's own span.
  - A question with any string not found isn't built at all. A question with a missing choice would be wrong, so it is left out whole. The review lists it with the closest passage.
  - **The right answer can't be checked word for word**, so:
    - where the script states one (a "Correct answer" line, or green Arabic choices), the outline must agree with it;
    - where it doesn't, the review shows the outline's right answer, and the author confirms it before building.
  - A number for a numeric question must also appear in the script.
  - Question slides the importer already made, banks, draw slides, attempts and time limits stay read only in outlines, as today.

**How answer 9 of Phase 5 changes** (ADR 0041, decision 67):

> 9. ~~Questions come only from the Word script.~~
> **A question's words come only from the Word script.** They reach a question in one of three ways:
> - the importer reads them, by markers or by the script's shape;
> - the author marks the slide's script parts in the Script tab;
> - an outline marks them on a content slide.
>
> In an outline, every string of a question must be found in that slide's script by the verbatim rule (decision 41), or the question isn't built. The outline's right answer must agree with the script where the script states one; where it doesn't, the author confirms it in the review. Question slides the script already made, banks, draw slides, attempts and time limits stay read only in outlines.

**The rows that change with it:**
- **Decision 67:** "Questions still come from the Word script" becomes "A question's words still come only from the Word script (by import, the Script tab or an outline; answer 9 as amended)".
- **Decision 41:** "questions and results kept as the script made them" becomes "questions the script made, and results, kept as they are; an outline may mark a question on a content slide, every string verbatim".
- **ADR 0016's verbatim rule:** it gains the right-answer check.
- **The AI guide:** rule 4 and its Quizzes section change to match.
- **`docs/verification/ai-authoring.md`:** gains a step where an outline marks a question.

## 3. Recordings made before Haoua

Haoua matches a recording to the script by its file name: `S04_03_en` is slide S04, part 03, English. The codes come from Haoua when the script is imported, and S04 is the slide's place in the Haoua course, not necessarily the script's "Slide 4". A language-choice slide added at the start, or a bank's draw slide, shifts it. Files recorded before Haoua can't carry these codes.

| | A. Import right after review, then send the recording list | B. Match the studio's own naming | C. Match by order within a slide |
| --- | --- | --- | --- |
| How | Once the script is reviewed, it is imported into the course's project. The project then has slides with titles and the script's parts, nothing designed yet. Project › Export recording list… goes to the studio with the script. The studio names each file as listed: one per part, or one per slide and language if it prefers. | The studio's pattern goes into `recording-names.json`, as stage N allows. Haoua would also have to keep each slide's number from the script, so the studio's "Slide 4" finds the right slide. | Each slide's files, sorted by name, are matched to the slide's parts in order. The slide still has to come from the name (as B). |
| What the studio changes | Its file names, taken from a list that also sets out both languages part by part | Nothing | Nothing |
| Timing on screen | Exact per part: each part has its own file | Exact if the studio's files are per part. If they are per slide, part starts are estimated by text length and the author moves them | Exact when the studio split the narration exactly as Haoua paired it |
| When it goes wrong | A file named outside the list is listed as not matched, as today | Names that vary (takes, "final", "v2") don't match. We still don't know the studio's naming (an open item in final-checks.md) | When the two splits differ, a file lands on the wrong part without a word. The wrong voice plays under the wrong text and captions |
| New work | The list gains the script's own slide heading, so the studio can find each row; wording and the guide | A slide number from the script, the pattern, and tests with their real names | Order matching, with a check that the counts agree |

**My recommendation: A.**
- It is the only option where every file is certain to land on the right part.
- It uses what the dry run proved: 348 files matched by name.
- The only change to step 2 is that the builder imports the script into the project as soon as review ends, a few minutes' work, and sends one Excel file with the script. The design still happens later, in step 3, in the same project.
- If the script changes after recording, the change is made in the Script tab. A part keeps its code, and so its recording, when its words are edited. A new part gets a new code, for a pickup session.

If the studio can't take our names, B's whole-slide pattern is the fallback, with timings estimated. C risks wrong audio that looks right, so I don't propose it.

## 4. final-checks.md

- **Part 1, item 8:** remove "the script template's first page (what each marker means, and the example)" from the native speaker's list.
- **Sitting 2:** a new first step:
  > **Import one of our normal scripts** (two columns, no markers) into a new project, and check the result.
  > - Look for:
  >   - every slide with its title;
  >   - points with bold headings;
  >   - questions with their right answers and the pass mark;
  >   - scenarios with each outcome on its layer.
  > - Read the import's list: directions left out, and anything to pair or check.
- **Part 1, item 6 (the voice studio)** follows answer 3. With A, it becomes: send the studio the recording list with the reviewed script, and ask them to name files as listed. The question about their naming goes.
- **CHECKLIST.md:** "A native speaker reviews the Arabic on the script template's first page" is replaced by the same import check.

## Questions for you

1. **Wording:** the unmarked script first, and the template moved to Help as "Script markers (optional)…"? Or keep the template where it is, labelled optional?
2. **Quizzes:** change answer 9 of Phase 5 and decision 41 as written above, so the Script tab and outlines can mark questions with every word verbatim and a right answer the script states or the author confirms?
3. **Marking in the Script tab:**
   - a role menu on each part, then Make a question (my recommendation: it is quick when the script is clean);
   - or a Make a question dialog that shows the slide's script and asks for the question, then its answers, then the right one, step by step (slower, but harder to get wrong).
4. **Recordings:** A, importing right after review and sending the studio our recording list (my recommendation)? Or B, matching their own naming, which needs their file names first?
5. **final-checks.md and CHECKLIST.md:** change as in section 4?
