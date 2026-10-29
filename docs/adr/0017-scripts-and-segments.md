# 0017. Scripts, segments and the script importer

Date: 2026-10-22
Status: Decided (user, 29 Oct 2026, after the value check)

## Context

The team writes every course as a two-column English | Arabic Word script before building it. Stage K imports those scripts and keeps each slide's script in the course as segments: the units that recordings, captions (stage N) and the AI outline (stage O) point at. The proposal described the script as a field of each slide (`slide.script`). ADR 0003 says a migration must never add nested types another device may add too, and a slide field would have to be created on every existing slide.

## Decision

**Storage.**
- Two new top-level types: `segments` (a Y.Map by ID) and `segmentOrder` (one Y.Array of IDs for the whole course). Each segment names its slide; a slide's script is its segments in the course-wide order, after the usual order repair.
- Older courses need no change, and two devices can't collide. Schema 3 changes nothing in the data; the version stops older apps from editing a course that may have scripts.
- A segment holds:
  - `id`;
  - `slideId`;
  - `code`;
  - `kind` (`text`, `point`, `question`, `choice`, `option`, `outcome`);
  - `level` (1 for a point under a heading or a numbered point);
  - `paired`;
  - its text in each language, as rich text (one Y.XmlFragment per language, like a text box).
- Deleting a slide deletes its script in the same step. Duplicating a slide doesn't copy it, because codes name recordings.
- The undo manager tracks both new types.

**Codes.**
- `S04_03` is the slide's position when its first segment was made, then a number. Codes are made once and never renumbered automatically, like reporting IDs.
- A new segment takes the next number under the prefix its slide already uses.
- Codes are unique in the course and safe in file names (letters, digits, `_` and `-`, up to 32 characters).

**Unpaired slides.** When the two languages can't be split the same way, the slide keeps one segment holding its whole script in each language, marked `paired: false`, until the author pairs it. Replacing a slide's script is one step, and segments whose code stays keep their ID.

**Reading Word.** `haoua-docx` (an internal crate on the approved `zip` and `quick-xml`) reads the .docx as paragraphs and tables with their formatting resolved as Word shows it: document defaults, paragraph and character styles, direct formatting, Word's complex-script bold for Arabic runs, list numbering (with overrides and `numId 0`) and headings by style or outline level. Deleted tracked changes are skipped; links, fields and content controls are read. The rules below are TypeScript (`packages/schema/src/script-import`), tested with synthetic scripts.

**Import rules for scripts without markers** (measured on our three scripts, 22 Oct):
- The script is the largest table with two or more columns. The column with the most Arabic letters is Arabic and the other English; with no Arabic yet, English is first.
- A header row starts a slide: "Slide 4: …", "Question 1" or "Q2" in English, or "الشريحة 4: …" (sometimes without a number), "السؤال 1" or "س 2" in Arabic. Rows are paired by order, because slide numbers disagree between the languages and some Arabic headers are empty. Rows before the first header are listed unless they only name the languages.
- Each cell's paragraphs are split at their line breaks: English writers often put a point's heading and its explanation in one paragraph.
- Heading-aware grouping. A heading is a Word heading, a bold line of up to 90 characters, or a plain line of up to 60 that doesn't end a sentence and has something after it; inside a point, a short line only starts a heading when points follow it. Groups come first (a block of paragraphs, a heading with what follows, a point with its paragraphs), then the points under a heading or bullets under a numbered point. Word's bullets and typed "•", "-" or "1." both count. A sentence written as a list item right after a bold point with nothing under it yet is that point's explanation.
- Groups pair when both languages have as many. Points pair when their group's do; otherwise they stay with their group. When the groups don't pair, the slide is one unpaired segment (`paired: false`) and is listed for the pairing view.
- A question has "Correct answer: B" in English or a green choice in Arabic. Its choices are lettered A./B. or أ-/ب-, on their own lines or several to a line. The two languages' answers are cross-checked; when they disagree, no right answer is set and the author is told. Two choices True and False make a true/false question.
- A scenario has "Option A" or "الخيار أ" sections: the situation before the choices, the choices, and what each option leads to. The prompt is the last line before the choices that asks a question.
- The pass mark comes from "Passing score: 50%" or "درجة النجاح: 50%" (Arabic-Indic digits too). When the two disagree, it isn't set and the author is told.
- `{Name}` placeholders become references to the course variable of that name. Unknown names are listed and kept as typed (user, 26 Oct). The pre-publish check blocks publishing while any `{Placeholder}` is left in text, a title, an answer or alt text, so learners never see one. When J2 adds company details, opening a project turns the ones it can into references, with no re-import.

**Scripts with the convention's markers** import strictly (the markers in `docs/guides/script-writing.md`). A script is marked when a line starts with `[SLIDE]`.
- Each column is split into slides at its `[SLIDE]` lines, and slides pair by order. Different numbers of slides are listed.
- Within a slide, both languages must use the same markers in the same order. Otherwise the slide is kept whole as one unpaired segment and listed.
- Each `[VO]` is one segment: writers decide what is recorded together. Each `[SCREEN]` becomes a text box under the title. `[Q]`, `[A]`… and `[CORRECT]` make a question (the letter cross-checked between the columns), `[SCENARIO]`, `[OPTION X]` and `[OUTCOME X]` a scenario, and `[PASS]` the pass mark. Lines before a slide's first marker are imported as narration and listed.

**The Word template and the guide.** Project › Save the Word template for scripts… writes a `.dotx` from code (`haoua-docx`): a first page with the writers' guide in English and Arabic (the markers and a short example, made from `docs/guides/script-writing.md` when Haoua is built, so it never drifts; user, 29 Oct), then a short note above a two-column table with a header row and a sample of every marker in both languages, the Arabic column right to left. The guide page's tables carry the caption "Haoua script guide", which the importer passes over. A test checks that the guide lists exactly the markers the importer reads. Its round trip is tested: the template reads back and imports by its markers. The one-page guide for writers and translators is `docs/guides/script-writing.md`.

**What importing makes.** One undo step, after the chosen slide. Content slides get their title. Questions use the question template, with the prompt, the choices and the right answer. Scenarios use the scenario template, with the situation and a button per option; each outcome layer asks the author to write what happens, because the script's outcome sections hold directions for the builder. Results use the result template, and the pass mark goes in the quiz settings. Every slide gets its script.

**In the editor** (the user's choices, 26 Oct).
- Importing is in two places: New project › Start from: "A Word script", and Project › Import script…, which adds the slides after the current slide.
- The dialog shows what the import adds and what needs attention before anything changes. After importing, the same list is the import report, with a Go to for each item.
- The Script tab sits in the right panel, beside Properties and Triggers. It shows each segment's code, kind and both languages; a segment can be edited (plain text, one paragraph per line), added or deleted.
- "Put on slide" makes a text box of a segment in both languages. With a text box selected, it adds the segment as that box's next point instead, so a bullet list is built segment by segment. Dragging a segment onto the stage does the same where it is dropped, onto a text box or into a new one. Dragging uses pointer events, because the desktop app keeps HTML drag and drop for files from Explorer.
- The pairing view lists each language's paragraphs and points side by side. The author ticks where each part starts; Pair is possible once both languages have as many parts, and applies in one undo step.

## Consequences

- course.json and the player don't change: the script is for authoring, recordings and captions.
- Reading a slide's script filters the course-wide order. That is fine at the size of our courses: hundreds of segments, not thousands.
- Stage N's clips and timings refer to segment IDs. A code is what people and file names see.
