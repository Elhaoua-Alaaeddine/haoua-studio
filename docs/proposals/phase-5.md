# Phase 5 proposal: everyday editing, quizzes and new question types

26 Nov 2026. Proposed from `docs/storyline-comparison.md`, in the order you gave: everyday editing first, then quizzes, then new question types. ADR 0041 (Proposed) and decision 67 record it. Nothing is built until you answer the questions at the end.

## In short

- **5A, everyday editing** (about 6 to 8 weeks):
  - group and ungroup;
  - align and distribute;
  - a format painter;
  - find and replace across both languages, the translation table included;
  - hyperlinks in text;
  - tables whose columns run right to left in Arabic.
- **5B, quizzes** (about 4 to 5 weeks): question banks with a random draw, attempt limits and time limits. Each is reported the same way in SCORM 1.2, SCORM 2004 and cmi5, and checked in Moodle 4.5 and 5.3.
- **5C, new question types** (about 6 to 8 weeks): drag and drop, matching, sequence, text entry and numeric.
  - Each can be answered from the keyboard (WCAG 2.2, 2.5.7 Dragging Movements).
  - Each is laid out for Arabic as a mirror of the English.
  - Each reports as the right SCORM interaction type.
- **No new dependency** if you take my recommendations. One option, tables inside text boxes, would need `@tiptap/extension-table` (MIT); I ask about it below. Hyperlinks use TipTap's link extension, which already comes with `@tiptap/starter-kit` (MIT, approved).
- **Total:** about 16 to 21 weeks of building and testing, at the pace of the stages so far.

Our five Storyline courses use none of this, apart from one text box that could be a table. It is what Storyline authors look for first, and what a buyer's courses need.

Sizes are working days for building and testing:
- **S:** up to 3 days.
- **M:** 1 to 2 weeks.
- **L:** 3 to 5 weeks.

## How questions reach a course today

Questions come from the Word script: the importer reads the question, its choices, the right answer and the pass mark (stage K). An outline shows a question's kind but can't create or change it ("questions and results keep what the script made", decision 41). That keeps the questions' words the client's.

So each new question type needs three things:
- a way to write it in the script, with markers in the script template and its guide;
- the importer reading it;
- the outline and AI guide naming it, read only.

I propose keeping that rule. The other way, letting an AI write questions through the outline, is question 9.

## 5A. Everyday editing

### 1. Group and ungroup (M, 6 to 8 days)

- **Grouping:** Ctrl+G groups the selected objects; Ctrl+Shift+G ungroups.
- **On the stage:** a group selects, moves, resizes, copies, deletes and stacks as one. A double-click selects an object inside it.
- **In the slide's object list:** the group shows as a row that opens.
- **Arabic:** mirroring moves the group as a unit and mirrors what is inside it.
- **One level only**, like scrolling panels (decision 48): a group can't hold another group. That keeps the object list and mirroring simple, and Storyline courses rarely nest.
- **What a group is in the course:** question 1 asks whether it is only for editing, or also shows, hides and animates as one, as in Storyline.
- **Schema 18:**
  - a new top-level type for groups (name, and the order of its objects);
  - `groupId` on objects, as `panelId` works today.

  Older courses need no change.
- **Outline and AI guide:** nothing. Outlines name layouts and never place objects.

### 2. Align and distribute (S, 2 to 3 days)

- **Align:** start, centre, end, top, middle and bottom.
- **Distribute:** across or down.
- **Relative to:** the selection when two or more objects are selected, else the slide.
- **Arabic:** "Start" means the left in English and the right in Arabic, as everywhere else in Haoua. The change goes to the language on the stage, as every geometry edit does (decision 31). On a slide that follows the English layout, Arabic follows by itself.
- **Outline and AI guide:** nothing.

### 3. Format painter (S, 2 to 3 days)

- **Using it:**
  - Click it and then another object, to give that object the first one's look. Double-click it to keep painting until Esc.
  - In text, it copies the selection's text formatting to the words you paint.
- **What it copies:**
  - text formatting: font, size, colour, bold, italic, underline, alignment;
  - an object's fill, border, corners and shadow;
  - a button's state looks.
- **Colour roles stay roles,** so a painted object still follows the client profile (decision 40).
- **An animation painter as well?** Same idea for entrance, exit and emphasis effects. About 2 days more: question 2.
- **Outline and AI guide:** nothing.

### 4. Find and replace (M, 6 to 8 days)

- **Opening it:** Ctrl+F finds and Ctrl+H replaces, in a panel beside the stage.
- **Choices:** this slide or the whole course; English, Arabic or both; match case; whole words.
- **Arabic matching** ignores diacritics and tatweel, and treats the alef forms (أ إ آ ٱ ا), taa marbuta and haa (ة ه), and yaa and alef maksura (ي ى) as the same letter. That is the normaliser the verbatim check already uses (decision 41). "Exact Arabic" turns it off.
- **Where it looks:** slide text, layer text, slide and course titles, alt text, questions, choices, feedback, button labels and captions written in Haoua.
- **Results:** a list of slide, object and language, with the match in context. A click goes there, in that language.
- **Replacing:** Replace and Replace all. Replace all is one undo step.
- **What it never changes:** variable and company-detail references are parts of the text, not text, so they are never matched or broken. Reporting IDs, file names and segment codes are left alone.
- **The script:** found, but never replaced. It is the client's source the verbatim check holds slides to (decision 41). Replacing in it is question 3.
- **The translation table** gets the same search box. It shows only the rows that match, and replacing there changes the same texts. It is part of the same work.
- **Outline and AI guide:** nothing.

### 5. Hyperlinks in text (S to M, 4 to 6 days)

- **Adding one:** Ctrl+K, or a button in the text toolbar, links the selected words.
- **Per language:** the Arabic text has its own link, which can go to an Arabic page.
- **What a link can be:**
  - `https://` (an `http://` address gets a warning);
  - `mailto:`;
  - a company detail such as `{PolicyURL}`, so each client's copy links to its own page.
- **In the player:**
  - a link opens in a new window, never inside the LMS's frame;
  - it is underlined and in the link colour, checked for contrast (decision 54);
  - screen readers hear "opens in a new window" in the learner's language, a new player label for the native speaker to check.
- **Following a link** doesn't count as leaving the course or as a request the course makes: the test that a package makes no network request still passes.
- **The check before publishing:**
  - an empty or malformed link is an error;
  - a link in one language and not the other is a warning;
  - an `http://` address is a warning.
- **The translation table:** in Excel, linked words show underlined, with the address in a hidden column for that row. On import, a changed address is taken, and the link stays on the same words if they are still there. Otherwise the row says the link was dropped, for the author to put back.
- **Outline and AI guide:**
  - the outline's text can carry links, as `[words](address)`;
  - the verbatim check compares the words only;
  - the guide says to keep links from the script and never to invent them.
- **The Word importer** keeps the script's own hyperlinks (about 1 day of the estimate).
- **New dependency:** none. Links use TipTap's link extension, which comes with the approved starter kit.

### 6. Tables (M to L, 8 to 12 days)

In Arabic, the columns run right to left: the first column is on the right.

Two ways to build them:
- **A. A table object (my recommendation):**
  - **Shared between the languages:** rows, columns, column widths, a header row and a header column, as a slide's layout is (decision 24).
  - **Per language:** each cell's text, with bold, italic, colour and links.
  - **Arabic:** the columns run right to left by themselves.
  - **In the translation table:** each cell is a row, as other texts are.
  - **For screen readers:** published as a real table, with its headers marked.
  - **Overflow:** text that doesn't fit a cell is marked per language, like a text box (stage AC).
  - **Look:** borders and fills in colour roles.
- **B. Tables inside text boxes,** with TipTap's table extension:
  - **New dependency:** `@tiptap/extension-table` 3.31.4, MIT.
  - **Quicker to start,** but each language has its own table. The Arabic one could end up with other rows.
  - **In the translation table and in Excel:** a table inside one text has no clean form.

Either way:
- **Outline:** a slide can carry a table, as rows of cells, each from the script's words.
- **AI guide:** how to write one.
- **The Word importer:** reads a table inside a script cell (about 1 day).

## 5B. Quizzes

How each reports, in one place:

| | SCORM 1.2 | SCORM 2004 | cmi5 |
| --- | --- | --- | --- |
| Questions drawn from a bank | An interaction for each drawn question only, by its own reporting ID; the score over the drawn questions | The same | An "answered" statement for each drawn question; the score over the drawn questions |
| What was drawn, for resume | In `suspend_data`, about 2 characters per question. The 4,096-character budget test covers it | In `suspend_data` | In our resume document (State API) |
| Attempts used | In `suspend_data`. The last failed attempt leaves `lesson_status` at `failed` | In `suspend_data`. The last leaves `success_status` at `failed` and `completion_status` at `completed` | In the resume document. The last failed attempt sends "failed" at once: there is nothing left to hold it for (decision 64 holds it only for a retry) |
| Each try | Another interaction, as every retry is today (decision 30) | The same | Another "answered" statement |
| Time limit | No field of its own: the score and status as usual; `session_time` as today | The same. The manifest's own `timeLimitAction` isn't used: it covers the whole course, and Moodle supports SCORM 2004 only partly (decision 36) | Each statement's duration as today. Detailed adds a "time ran out" mark on the result, on our domain |

**Never lowered,** as today (decision 30): a learner who has passed stays passed, whatever the attempts and the clock say afterwards.

### 7. Question banks with a random draw (M, 8 to 10 days)

- **Where banks live:** a **Question banks** tab beside the slide list holds banks of question slides, kept out of the slide flow (question 4).
  - Question slides are built there as anywhere else, and are moved or copied in from the slide list.
  - A bank can be copied to another project with its slides (decision 52).
- **A draw slide** in the slide list stands where the questions go: "Draw 5 from Phishing basics".
  - It draws all, or a number, from one bank, or from several (3 from one, 2 from another).
  - Shuffle the questions it draws, or keep the bank's order.
- **When it draws:**
  - once per attempt;
  - again for "Try again";
  - kept through a resume and a language switch, as shuffled choices are (decision 34).
- **Scoring:** a result slide scores the drawn questions as if they were in its place (decision 51). Review shows the questions this learner was asked.
- **The check before publishing:** a draw asking for more questions than its bank has is an error; an empty bank is a warning.
- **Outline and AI guide:**
  - the outline lists banks and draw slides, read only;
  - the guide says they are kept as they are;
  - the Word script gets a marker for a bank and its draw ("Question bank: Phishing basics, draw 5") (about 1 day).

### 8. Attempt limits (S to M, 3 to 5 days)

- **Setting:** on a result slide, "Attempts allowed": unlimited (today), or 1 to 10.
- **After the last failed attempt:**
  - Try again is hidden;
  - the failed layer says, in both languages, that no attempts are left, a new player label for the native speaker to check;
  - the result is reported as failed (table above).
- **Across visits:** attempts count within the LMS's attempt and are kept in the resume data. Closing and reopening the course doesn't reset them.
- **Moodle's own setting:** a new Moodle attempt (Moodle's "Number of attempts") starts with fresh resume data, so it starts the count again. The user guide says so.
- **Outline and AI guide:** read only, as part of the result slide. The Word script's results row can give it ("Attempts: 2").

### 9. Time limits (M, 5 to 7 days)

- **Setting:** on a result slide, a time limit for its quiz, from 1 to 120 minutes.
- **The clock:**
  - It starts at the first question that result scores.
  - It shows in the player bar ("Time left 4:59"), mirrored in Arabic.
  - Screen readers hear the time left at 5 minutes and at 1 minute, never every second.
- **When time runs out:**
  - questions not yet submitted count as wrong;
  - the learner goes to the result slide, which says time ran out (a new player label).
- **Closing the course mid-quiz:** the time keeps running, or stops while it is closed (question 5).
- **WCAG 2.2, 2.2.1 Timing Adjustable:** a time limit must be adjustable, unless it is essential to the activity. A timed test can count as essential, but not every quiz is a timed test. So each limit gets "Let learners ask for more time": 20 seconds before the end, a dialog offers ten times the limit, as 2.2.1 asks (question 6). `docs/verification/wcag-2.2.md` records the choice.
- **Outline and AI guide:** read only, with the result slide. The Word script's results row can give it ("Time limit: 10 minutes").

## 5C. New question types

All five follow the existing quiz rules:
- **Feedback** layers and Submit as today (decisions 28, 29, 33).
- **Points,** with the result slide's pass mark.
- **Answer marks:** ✓ or ✗ after Submit, never colour alone (decision 28).
- **Reporting IDs** in ASCII (decision 24), each item or choice with its own.
- **Resume** keeps what the learner had placed or typed.
- **Moodle:** checked in 4.5 and 5.3 in both standards, with the Interactions report, as stage V did.

Each type also gets a script marker, the importer reading it, a template slide, the outline naming it (read only), and a line in the AI guide. That is about 1 day per type, included in the sizes below.

### 10. A shared way to drag, with the keyboard alternative (M, 8 to 10 days)

Drag and drop, matching and sequence share one engine in the player, written by us. The player has no React, and the editor's `@dnd-kit` (approved for the editor only) is React-based.

- **Pointer:** drag with a mouse, a finger or a pen. A drop target shows when an item is over it.
- **Keyboard (WCAG 2.5.7, and 2.1.1):**
  - Tab to an item, then Space or Enter picks it up;
  - Tab or the arrow keys move between the places it can go, and Space or Enter puts it down;
  - Esc puts it back.

  Nothing needs a drag.
- **Screen readers:** each item and place has a name in the learner's language. A live region says what happened: "Phishing email placed in Report". The new announcements are player labels for the native speaker to check.
- **Arabic:** the layout mirrors. Items start on the right and places are on the left, and arrows follow reading direction.
- **Reduced motion:** items move to their place without gliding.

### 11. Drag and drop (S, 3 to 4 days on the engine)

- **What the learner does:** drags items onto places, for example emails onto "Report" or "Delete".
- **In the editor:** the author picks which objects are items and which are places, and which item belongs where. Several items may share a place.
- **Reports as** `matching`, with item and place IDs:
  - SCORM 2004: `item[.]place[,]…`;
  - SCORM 1.2: `a.1,b.2`, with single-character IDs, which the reporting IDs become;
  - cmi5: `matching`, with sources and targets named in both languages.
- **Partial credit:** all or nothing, like multiple response (decision 51), unless question 7 says otherwise.

### 12. Matching (S to M, 4 to 5 days)

- **What the learner sees:** two lists. The learner matches each item on the start side to one on the end side.
- **How it is answered:** drag, or, more simply for long lists, a drop-down beside each item (question 8). Both are keyboard friendly.
- **Arabic:** the start side is the right.
- **Reports as** `matching`, as above.

### 13. Sequence (S, 3 to 4 days)

- **What the learner does:** puts items in order, by dragging, or with the keyboard: pick up, then move up and down.
- **Layout:** a vertical list, the same in both languages. A row of items runs right to left in Arabic.
- **Shuffled** at the start of each attempt (decision 34).
- **Reports as** `sequencing`:
  - SCORM 2004: `a[,]b[,]c`;
  - SCORM 1.2: `a,b,c`, single characters;
  - cmi5: `sequencing`, with its choices.

### 14. Text entry (S to M, 4 to 5 days)

- **What the learner does:** types an answer in a box, which takes the direction of what is typed.
- **Right answers:** several per language. Each language's answers are checked against what is typed, whichever language the learner is in.
- **How answers are compared:**
  - case is ignored;
  - spaces at the ends are trimmed, and double spaces count as one;
  - Arabic diacritics and tatweel are ignored;
  - the alef forms (أ إ آ ٱ ا) count as one letter, as do taa marbuta and haa (ة ه), and yaa and alef maksura (ي ى);
  - Arabic-Indic and Persian digits count as Western ones.

  The matching code moves from the editor's verbatim check (`packages/schema/src/outline/verbatim.ts`) into `@haoua/course-format`, so the player and the check share it.
- **"Exact answer"** per question turns all this off but case.
- **Reports as** `fill-in`:
  - **SCORM 2004:**
    - the learner's words, tagged `{lang=ar}` or `{lang=en}`;
    - the first right answer as the pattern, with `{case_matters=false}`;
    - what the learner typed is cut to the 250 characters SCORM allows.
  - **SCORM 1.2:** the same, cut to 255 characters.
  - **cmi5:** `fill-in`.
- **Never sent to an LRS beyond the LMS:** text the learner types, which Phase 4 promised never to send at either level (decision 64). In SCORM and cmi5 the answer goes to the LMS, as every LMS records a fill-in. The LRS next to SCORM gets "right" or "wrong" only, never the words.

  This is the one place where a new question type touches what Phase 4 promised. Question 10 asks you to confirm it.

### 15. Numeric (S, 2 to 3 days)

- **Right answer:** a number, or a range from and to, or a number with a margin (10 ± 0.5).
- **What it accepts:** typed Arabic-Indic, Persian or Western digits, Arabic separators and a minus sign, through `parseNumber` (decision 35). A comma is decimal unless it groups thousands.
- **The box:**
  - it takes the direction of the language;
  - text that isn't a number gets "Type a number" in the learner's language, a new player label;
  - nothing is marked wrong for a typing slip.
- **Reports as** `numeric`:
  - SCORM 2004: the number, and the range as `from[:]to`;
  - SCORM 1.2: the number;
  - cmi5: `numeric`, with `from[:]to`.

## Testing

- **Unit tests:**
  - groups, aligning, the painter, and find and replace in both languages;
  - links, and the translation table round trip with links and table cells;
  - draws, attempts and the clock (fake timers);
  - the answer matching for text entry, with Arabic examples;
  - number parsing;
  - each interaction's report in SCORM 1.2, SCORM 2004 and cmi5, as golden files.
- **Playwright, in three browsers and both languages:**
  - every new question type answered by pointer and by keyboard alone;
  - axe on each;
  - banks through a resume and a retry;
  - the time limit running out;
  - links opening a new window;
  - tables read in order.
- **Moodle 4.5 and 5.3 harness:**
  - a quiz build with a bank, an attempt limit, a time limit and each new type, in both standards;
  - Moodle's Interactions report checked for each type.
- **ADL's cmi5 suite:** a package with the new types and banks, so the new statements keep to cmi5's rules.
- **By hand, in Before team rollout:**
  - dragging on a tablet;
  - NVDA through each type, in both languages;
  - the native speaker's check of the new player labels.

## Stages and their size

| Stage | What | Size |
| --- | --- | --- |
| 5A | Everyday editing (items 1 to 6) | 6 to 8 weeks |
| 5B | Quizzes (items 7 to 9), with the reporting table above | 4 to 5 weeks |
| 5C | New question types (items 10 to 15) | 6 to 8 weeks |

Each stage ends with `pnpm verify --fresh`, and the phase with a usability test script of five tasks. The order within a stage can change if you want something sooner: links and find and replace are the quickest to give authors.

## What this changes in Decided rows

Nothing in a Decided row changes. These Decided rows are extended, and I'd note each as such in its row:
- **Decision 33 (quiz authoring) and decision 51 (result slides):** banks, draw slides, attempts and time limits, and the new types.
- **Decision 38 (translation table):** links and table cells.
- **Decision 41 (outline format):** links, tables, and the new question kinds, banks and limits, all read only for questions.
- **Decision 64 (what is never sent):** text entry, as item 14 and question 10 say.

## What I need from you

1. **Groups:** only for editing (select, move and copy together), or also shown, hidden and animated as one, as in Storyline?

   My recommendation is the second: a group can be the target of "show", "hide" and an entrance or exit, which the timeline shows as one row. It adds about 3 days to item 1.
2. **Animation painter** with the format painter: yes (about 2 days more), or later?
3. **Find and replace in the script:** find only (my recommendation, so the client's words stay as they were), or replace too?
4. **Where banks live:** a **Question banks** tab beside the slide list (my recommendation), or banks as slides hidden at the end of the slide list?
5. **A quiz's clock while the course is closed:** keeps running (no pausing a timed test by closing it, my recommendation), or stops?
6. **Extra time:** "Let learners ask for more time" (WCAG 2.2.1), on by default (my recommendation), or off by default with the accessibility statement saying why?
7. **Partial credit** for drag and drop, matching and sequence: all or nothing (my recommendation, as multiple response), or a share of the points per right item?
8. **Matching:** drag (as drag and drop), drop-downs, or the author's choice per question (my recommendation)?
9. **Questions written by an AI through the outline:** keep questions coming only from the Word script (my recommendation, so the questions' words stay the client's), or let outlines create questions of the new types?
10. **Text entry and Phase 4's promise:** the typed answer goes to the LMS, as SCORM and cmi5 expect, but never to an LRS next to the LMS. Is that right? The alternative is "right" or "wrong" only, everywhere, which loses the answer in Moodle's report.
11. **Tables:** a table object (A, my recommendation, no new dependency), or tables inside text boxes (B), which needs `@tiptap/extension-table` 3.31.4 (MIT)? I won't add it unless you say so.
12. **The order:** 5A, 5B, 5C as you gave, or something sooner, such as links and find and replace first?
