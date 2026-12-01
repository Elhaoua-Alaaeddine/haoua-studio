# 0041. Phase 5: everyday editing, quizzes and new question types

Date: 2026-11-26
Status: Decided (user, 29 Nov 2026, with the answers to `docs/proposals/phase-5.md`)

## Context

The Storyline comparison (`docs/storyline-comparison.md`, 25 Nov) found that our own courses use nothing Haoua lacks. It also found that what Storyline authors and likely buyers would miss first is everyday editing and the quiz features our courses don't use.

The user asked for Phase 5 in this order:
1. everyday editing;
2. quizzes: banks, attempt limits and time limits, with how each reports;
3. new question types, each answerable from the keyboard, mirrored in Arabic and reported as the right SCORM interaction.

## Decision

**The user's answers (29 Nov):**
1. **Groups** are also shown, hidden and animated as one, as in Storyline.
2. **An animation painter** comes with the format painter.
3. **Find and replace** only finds in the script, never replaces.
4. **Question banks** live in a Question banks tab beside the slide list.
5. **A quiz's clock stops while the course is closed** and resumes with the time left. Closing gives no real advantage, since answers can be looked up in another tab anyway, and a crash or dropped connection must never cost a learner an attempt.
6. **"Let learners ask for more time"** is on by default. If an author turns it off, the accessibility statement says why.
7. **Drag and drop, matching and sequence** are all or nothing, as multiple response.
8. **Matching** is dragged or uses drop-downs, the author's choice per question.
9. **Questions come only from the Word script.** Amended 1 Dec 2026 (user, ADR 0044): a question's words come only from the script; see "Amended 1 Dec 2026" below.
10. **Typed text-entry answers** go to the LMS (SCORM and cmi5), cut to 250 characters (SCORM 2004 and cmi5) or 255 (SCORM 1.2). They never go to an LRS beyond the LMS, which gets right or wrong only. This extends decision 64, and Publish's "never sent" list, the user guide and the Moodle team guide say exactly this.
11. **Tables** are a table object (option A), with no new dependency.
12. **The order:** 5A starts with hyperlinks and find and replace, then the rest of 5A, then 5B, then 5C. Each stage ends with `pnpm verify --fresh`.

What follows is the design, as proposed and now decided.

**5A, everyday editing:**
- **Groups:** one level, a new top-level type (schema 18), with `groupId` on objects.
- **Align and distribute,** in logical directions, applied to the language on the stage (decision 31).
- **A format painter** that keeps colour roles.
- **Find and replace** in both languages:
  - Arabic matched with the verbatim check's normaliser;
  - the translation table included;
  - references, reporting IDs and codes untouched;
  - the script found but not replaced.
- **Hyperlinks in text:**
  - per language, `https`, `mailto` or a company detail;
  - opening in a new window, and announced to screen readers;
  - TipTap's link extension, which comes with the approved starter kit.
- **Tables:** a table object, its structure shared by both languages and its cells' text per language, with columns right to left in Arabic and real table markup. No new dependency.

**5B, quizzes:**
- **Question banks** in their own tab, and draw slides in the slide list. The draw is made once per attempt and kept through resume and a language switch.
- **Attempt limits and time limits** on a result slide.
  - Attempts are kept in the resume data within the LMS's attempt.
  - The time limit can be extended by the learner, as WCAG 2.2.1 asks, on by default. The clock stops while the course is closed.
- **Reporting:** the same in SCORM 1.2, SCORM 2004 and cmi5:
  - interactions for drawn questions only;
  - failed at the last attempt;
  - cmi5 sends a final fail at once.

  Nothing reported is ever lowered (decision 30).

**5C, new question types:** drag and drop, matching, sequence, text entry and numeric.
- **One drag engine of our own** in the player, with a keyboard way to answer (WCAG 2.5.7).
- **Arabic:** the layout mirrors.
- **Reported as** `matching`, `sequencing`, `fill-in` and `numeric` in each standard.
- **Answer matching:**
  - text entry ignores case, diacritics, tatweel and the alef, taa marbuta and yaa variants, with the normaliser moved to `@haoua/course-format`;
  - numeric reads Arabic and Latin digits through `parseNumber` (decision 35).
- **Typed answers** go to the LMS but never to an LRS next to it.

**Questions keep coming from the Word script.** Outlines and the AI guide name the new kinds, banks and limits, read only (decision 41).

## As built

**5A1, hyperlinks (29 Nov):**
- **The link mark:** a `link` mark on text runs, `{ href }`, which is TipTap's own link mark in the document.
- **Company details:** a link to `{PolicyURL}` resolves on export like any detail, but without the direction marks a Latin value gets inside Arabic text, which would break the address.
- **In the player:**
  - links keep the text's own colour, underlined (WCAG 1.4.1);
  - they carry `tabindex="0"`, since WebKit leaves links out of Tab by default but not buttons;
  - in a button or in text the learner clicks, a link shows as plain text, and the check warns.
- **On the stage:** links are drawn without an address, so they never open.
- **The check** resolves company details before judging a link: the editor's course has them unresolved.
- **Excel:** linked words are in Excel's link blue (#0563C1), underlined. A hidden Links column holds each language's addresses in order, and blue words with no address left become plain text on import.
- **Outlines:** they show `[words](address)`. A link in the outline is kept on a part of a segment only when the script has that address; a whole segment keeps the script's own formatting and links.
- **The Word importer** reads `w:hyperlink` relationships and simple HYPERLINK fields; links within the document are left out.

**5A2, find and replace (29 Nov):**
- **Matching:** its own normaliser, `foldText` in `@haoua/course-format`, which 5C's text entry will use too. The verbatim check's finder drops spaces and quote marks, which is right for finding a passage in a script but too loose for find ("the cat" would match "thecat"). `foldText` keeps spaces (collapsed) and punctuation. It folds case, diacritics and tatweel, the alef forms, taa marbuta and haa, yaa and alef maksura, and Arabic-Indic and Persian digits.
- **Matches never cross a variable or a line break.** Rich text is searched as stretches between them, so references are never broken.
- **The panel** stays mounted while another tab shows, so a search survives a look at Properties.

**5A3, groups (29 Nov):**
- **A group is an object of its own kind** (`type: 'group'`), as a scrolling panel is, rather than a separate top-level type. So its timeline, entrance and exit, "hidden at start", show and hide triggers, copy, paste and delete all use what objects already have. Its members carry `groupId`. Schema 18 is a marker, with nothing to migrate.
- **Geometry:** the group's geometry is its members' bounds in each language, kept up to date. Moving the group moves them, and resizing it scales them from its top-left. A member moved alone reshapes its group.
- **Stacking:** grouping puts the members right under the group, where the topmost of them was. Arranging the group takes them along.
- **Deleting:** deleting the group deletes its members. A group left with one member is ungrouped.
- **In the player:** members are drawn inside the group's element, placed from its corner, so hiding or animating it does it to them. A group is never hidden from screen readers.
- **On the stage:** a click on a member picks its group; a double-click opens the group and picks the member.

**5A4, align and distribute (29 Nov):**
- **Logical directions:** "start" and "end" are worked out from the edited language's direction, so one command means the same thing in both languages.
- **One object aligns to the slide;** two or more align to the bounds of the selection. Distribute needs three and keeps the first and last in place.
- **Per language:** it edits the edited language's geometry only, like dragging does.

**5A5, painters (29 Nov):**
- **The format painter** copies the style, the states, and in each language the text's first marks and alignment, applied over the target's whole text. Colour roles are copied as roles. Links are marks of their own words, so they are never copied or removed.
- **The animation painter** copies entrance, exit and emphasis, not triggers.
- **The buttons are always in the bar,** disabled until one object is selected: shown only for a selection, they made the bar wrap and moved the stage under the pointer.
- **Inside a text box,** the text toolbar's painter picks up the marks at the caret and gives them to the next selection.

**5A6, tables (29 Nov):**
- **The model:** a `table` object with row and column orders, column widths, and cells keyed by row and column ID, each with rich text per language. Resizing keeps the cells that remain. Rows 1 to 20, columns 1 to 8.
- **In the player:** a real `<table>` with `<th scope>` for header rows and columns, the column widths as percentages, and `dir` from the language, so Arabic columns run right to left without mirrored geometry.
- **On the stage:** a double-click finds the cell under the pointer from the cells' rectangles (the drawn slide takes no pointer events) and opens the text editor over it.
- **Everywhere text goes:** cells are rows of the translation table (`cell:` keys), find and replace and the publish check see them, and an outline can put a table in the place for points, each cell checked against the script.

**5B1, question banks (29 Nov):**
- **Bank slides stay in `course.slides`,** with a `bankId`, after the course's own slides, bank by bank; `course.banks` holds their titles. Anything that goes through every slide (assets, fonts, the check, the translation table, find) includes them without being told. The editor's slide list and the player leave them out. In the document they are in the `slides` map, never in `slideOrder`, and each bank has its own order.
- **The player plays a course of its own making:** no bank slides, and each draw slide replaced by places for its questions, `<draw ID>-1`, `-2`… These IDs don't depend on what was drawn, so resume, review, "Try again" and a jump to the draw slide all find them. What each place shows is the draw, kept in the quiz state.
- **The draw is made before the first slide shows,** again after "Try again" clears it, and saved in the resume data as each question's place among its banks' questions, two base-36 digits each. A saved draw that no longer fits a republished course is dropped and drawn again.
- **No question is asked twice in an attempt,** even by two draws on the same bank; so no two places share object IDs.
- **The editor's preview** names a drawn question by its place in its bank, and "Preview" from a bank question plays it first.
- **Outlines** list banks and draw slides, read only; an outline leaves draw slides as they are, as it does questions.
- **The Word script:** `[BANK] Name, draw N` on a question. The number can be in either language; Arabic-Indic digits are read.

**5B2, attempt limits (30 Nov):**
- **Tries are counted when results are submitted,** per result slide (`tries` in the quiz state, `t` in the resume data). A learner who closes the course mid-quiz hasn't used a try. "Try again" doesn't reset them.
- **The last failed try:** the retry action does nothing; the player hides every object whose click retries the quiz and puts "You have no attempts left." in its place, one line from its start edge, in the course's font, as a status for screen readers.
- **A final fail:** the result effect says when a fail leaves no try, and the LMS adapter hears it (`setCompletion`'s `final`). SCORM reports a fail as before. cmi5 sends a final fail at once instead of holding it for a retry, also when the course doesn't allow Try again at all: in neither case is there a retry to hold it for (decision 64 holds it only for one).
- **Never lowered** (decision 30): a passed learner stays passed whatever the tries say.
- **The Word script:** `[ATTEMPTS] 2` on the results slide. Outlines show it, read only.

**5B3, time limits (30 Nov):**
- **The clock** is per result slide, in the quiz state (`clocks`: the time used, extended, timed out) and in the resume data to the second. It starts when the learner reaches the first question the result scores, and runs until its results are in or its time is up.
- **Only time with the course open counts.** The player adds the time between ticks, once a second; a gap of more than 90 seconds (a computer asleep with the course open) isn't counted, since browsers tick hidden pages at least once a minute. The clock is saved every 5 seconds and when the page is hidden, so closing the course loses at most a few seconds in the learner's favour.
- **More time** is offered once per try, 20 seconds before the end, in a dialog: the limit becomes ten times as long. Escape turns it down. A dialog still open when the time runs out closes.
- **Time up:** the quiz's unanswered questions count as wrong (not reported as interactions: nothing was answered), and the learner goes to the result slide, whose own triggers submit the results; a line over it says time ran out.
- **Reported:** the score and status as usual. With Detailed reporting, cmi5's passed or failed statement carries `https://<domain>/xapi/extensions/time-ran-out`, and so do an LRS's copies.
- **The accessibility statement** (ADR 0042) gives each timed quiz's extra time, or the author's reason it has none.
- **The Word script:** `[TIME] 10` on the results slide, with more time on.

**5C, new question types (30 Nov):**
- **The model:** the existing question with new parts: `targets` (places or matches, each with a reporting ID `Q01_1`, `Q01_2`…), `pairs` (each item's target), `matchBy`, `answers` per language with `exact`, and `numeric` (from and to). A sequence's right order is its choices' own. Schema 18 still marks it: nothing shipped in between.
- **Drag and drop is text, not objects on the slide.** The proposal had the author pick slide objects as items and places; but questions come only from the Word script (answer 9), which can't pick objects. Items and places are words, drawn by the choice list like other answers, so the script and the outline can carry them.
- **One drag engine of our own** (`render/kinds.ts`): pointer drag with a hit test on the places, and the keyboard (Space or Enter picks up, Tab or the arrows go to a place, arrows following the reading direction, Space or Enter puts down, Escape puts back), each step said in a live region in the learner's language. A widget keeps its own elements as the learner works and tells the player; the player draws it again only for a new slide or language. After Submit, one ✓ or ✗ for the whole answer, with words.
- **Grading,** shared by the player and the check (`@haoua/course-format`): all or nothing (answer 7); a distractor must stay unplaced; text entry with `foldText`; numeric with `parseNumber` (decision 35).
- **Reported:** drag and drop and matching as `matching` (`item[.]target[,]…` in SCORM 2004 and cmi5, `a.1,b.2` in SCORM 1.2), sequence as `sequencing`, text entry as `fill-in` (the words with `{lang=}`, the first right answer as the pattern with `{case_matters=false}`, cut to 250 characters, 255 in SCORM 1.2), numeric as `numeric` (`from[:]to`; SCORM 1.2 has a pattern only for one number). An LRS next to SCORM gets right or wrong for text entry and numeric, never what was typed (decision 64).
- **Resume** keeps what was placed (two characters a pair) and typed (250 characters).
- **The Word script:** `[TYPE]` before `[Q]`, places and matches as `[1]`, `[2]`…, `[CORRECT] A=1, B=2`, and `[ANSWER]` for typed answers and numbers.

**Follow-ups after acceptance (30 Nov):**
- **Resume after republishing.** Each quiz (a result slide's questions, draw slides standing for their banks' questions; questions no result scores make one more) is saved with a fingerprint of its structure: each question's kind, the order of its choices and targets, and its right answer; each draw's banks and their questions. The words aren't in it, so a translation fix doesn't restart anything. A quiz whose fingerprint changed starts again: its answers, draw, result and clock are left out, its tries kept, and nothing the LMS was told changes (decision 30). A learner left on that quiz's result slide goes back to its first question rather than a result of nothing that would use a try. Data saved before fingerprints has none, and is kept.
- **Tested in Moodle and ADL's cmi5 suite** (1 Dec): a build of the sample with every new kind and a bank draw, and one with an attempt and a time limit, both played in Moodle 4.5 and 5.3 in each SCORM version, with what Moodle stores read back and its Interactions report; the first build again through ADL's cmi5 suite. Moodle found one bug: moving a held sequence item more than one place from the keyboard put it down after the first step, because moving the focused row in the page blurs it. Fixed, with a browser test.
- **Pictures on drag and drop** (user, 30 Nov): the script's words stay; the author can add an icon from the library or a picture from the project to each item and place, drawn beside the words. The words are the item's name for screen readers and in the announcements; the picture is hidden from them, so it needs no alt text. A picture's file goes in the package like any other.
- **The 4,096-character budget.** The biggest test course's fullest state is now 2,806 characters (4,071 before answers were saved by their places). Over an LMS's limit, a save leaves out, least missed first: words typed but not submitted, items placed and choices picked but not submitted, objects' states, the slides played through, the words of submitted typed answers (whether they were right is kept), the layers shown and shuffled orders. The place, what was seen, results, tries, draws and clocks are never left out. The worst case tested, the biggest course with a draw and ten full-length Arabic typed answers, is 4,331 characters, and 4,077 once the unsubmitted words are left out. Publish warns, for SCORM 1.2 and 2004, when a learner who has done everything would come within 10% of the limit.

## Amended 1 Dec 2026 (user, ADR 0044)

Answer 9 now reads:

> **A question's words come only from the Word script.** They reach a question in one of three ways:
> - the importer reads them, by markers or by the script's shape;
> - the author marks the slide's script parts in the Script tab;
> - an outline marks them on a content slide.
>
> In an outline, every string of a question must be found in that slide's script by the verbatim rule (decision 41), or the question isn't built. The outline's right answer must agree with the script where the script states one; where it doesn't, the author confirms it in the review. Question slides the script already made, banks, draw slides, attempts and time limits stay read only in outlines.

Our writers don't use markers (`docs/proposals/real-script-workflow.md`), so a question the importer can't read from the script's shape needed another way in that keeps its words the client's.

## Consequences

- **Size:** about 16 to 21 weeks in three stages, each ending with `pnpm verify --fresh`.
- **Schema 18,** for groups. Banks, tables and the question types add top-level types, so older courses need no change.
- **New player labels** for the native speaker to check: "opens in a new window", no attempts left, time left and time ran out, extra time, drag announcements, and "Type a number".
- **Decided rows extended, none changed:** decisions 33, 38, 41, 51 and 64.
- **No new dependency,** unless the user chooses tables inside text boxes, which would need `@tiptap/extension-table` (MIT).
