# 0016. The course-outline format

Date: 2026-10-21, built 2026-11-02
Status: Decided (user, 2 Nov 2026, after stage O)

## Context

The team wants AI assistants to draft and revise courses. An AI is good at choosing and structuring content, and bad at pixel layout, Arabic mirroring and keeping to the exact wording of an approved script.

The user's rules (21 Oct, and 2 Nov for stage O):
- describe courses at a high level, never in pixels;
- on-screen text is copied from the script, never written: relaxed matching only to find the passage, then always the script's exact words on screen;
- the format must work with any AI, free plans included;
- the AI authoring guide is generated from the code, never hand-written, fits a free plan's context, and carries the confidentiality note;
- validator messages are written so the author can paste them back to the AI;
- the outline can place points and narration on layers (click to reveal), and use the icons, illustrations, layouts, animation presets and segment timing of stages L to N;
- an MCP server comes later; there is no built-in AI button.

## Decision

**The workflow.**
1. The author imports the Word script (stage K).
2. Project › AI authoring guide… and Export as outline… give the assistant the guide and the course. The outline carries every slide's script, with each segment's code and words in both languages.
3. The assistant designs the content slides and sends the outline back.
4. Project › Import outline… checks it. A reply with problems builds nothing, and the author pastes the messages back.
5. Building is one undo step, followed by the review.

**The format.**
- **The file.** JSON, `format: "haoua-outline"`, `version: 1`. JSON because assistants write it reliably and it needs no parser dependency. It is accepted inside a Markdown code block, as assistants send it.
- **Slides.**
  - Each slide has its `id` from the export. Without one, a slide whose points all name segments of one slide is that slide.
  - Slides are never added, removed or reordered by an outline.
  - Questions and results keep what the script import made of them.
- **A content slide** has:
  - a `layout` (the six named layouts of stage L), or `custom`;
  - `title`, and `subtitle` for `sectionTitle`;
  - `points`, and `secondColumn` for `titleTwoColumns`. Each point has `en`, `ar` and `source`, and optionally `icon` (a Phosphor name) and `colour` (the icon's colour role);
  - `illustration`, by library ID;
  - `animation`, presets for `title`, `points` and `illustration`;
  - `narration: true`;
  - `layers`.
- **Room.** Each layout says how many points fit (`LAYOUT_ROOM`), and whether it has a picture place and a subtitle.
- **Click to reveal.** A layer has:
  - a `name`, for the author;
  - a `button`, its words from the script;
  - up to six `points`.

  There are at most four layers. The button goes in a row along the bottom of the slide and opens the layer: a panel, its points and a Close button. "Close" / "إغلاق" is the kind of label the player itself uses, not content. The layer's segments are heard on it (ADR 0020), so its narration plays when it opens.
- **Narration.** The title and points start with their segments, and a box's points enter as each is heard, in each language from its own recordings (stage N).
- **Custom.** A slide the outline didn't build is exported as `custom`, with its text boxes by `object` ID. Only their words can change, and a box whose words haven't changed is left alone.
- **Never in the format:** positions, sizes, fixed colours, fonts, trigger wiring.
- **References by name only.** A name the guide doesn't list is an error, with the nearest name suggested.

**Validation.** Haoua's own validator. Each message says where (`Slide 3, point 2 (Arabic)`) and what to do, and quotes the text at fault, so it can be pasted straight back. "Copy the messages for the assistant" copies them all under one instruction. Problems block the build. Texts not found in the script are left out, and everything else is built.

**The verbatim rule.**
- **Finding is lenient.** Each string is looked up in its slide's script, in the same language, and in the slide's own title. The lookup ignores:
  - whitespace;
  - tatweel;
  - bidi and other invisible marks;
  - diacritics (including Latin accents);
  - the letter variants أ/إ/آ/ٱ/ا, ى/ي and ة/ه;
  - quote marks of every style (their style, or whether they are there at all).

  Capital letters are not ignored.
- **The search order.** The segment `source` names comes first, then the nearest segments. A correct copy with a wrong `source` is used, with a note.
- **What lands on the slide is always the script's.** It is the exact span that matched, with the quote marks around it. When a whole segment matched, its formatting comes too.
- **A string that matches nothing** is left out, flagged with the closest passage of the script.

**Building.**
- **Layout.** Haoua lays each slide out from its layout's slots, mirrored for Arabic.
- **Points** are one box of bullets, or a row each with its icon at the start side when any point has an icon. Rows enter one by one by time.
- **Rebuilding.** What an earlier outline built is marked, so rebuilding replaces it and keeps what the author added by hand.
- **Undo.** One undo step takes the whole outline back.

**The review.**
- **What it shows.** Each built text with the script passage it came from, the words used marked, in both languages. Texts that were left out show what the assistant typed, struck through, with the closest passage.
- **Actions.** Each text can be accepted (Accept all too) or opened on its slide. Acceptance is a checklist for the session, not stored in the course.

**Export.** The course in the same format: IDs, layouts, the points with their sources and icons, illustrations, presets, narration, layers, and each slide's script. Exporting and importing it again changes nothing.

**The AI authoring guide.**
- **Generated from the same code** the validator uses (`authoringGuide`). It covers:
  - the confidentiality note first;
  - how it works;
  - the rules, verbatim first;
  - the format, with an example;
  - every layout with a text diagram;
  - presets;
  - the colour roles, with the course's current colours (the client profile's, never its name);
  - 87 security-awareness icon names (checked against the library);
  - the illustrations;
  - what to do with Haoua's messages;
  - a prompt to paste.
- **Size.** It must stay under 24,000 characters, about 6,000 tokens, so it fits a free plan with room for the outline. It is about 9,000 now.
- **Kept current.** The copy in `docs/guides/ai-authoring-guide.md` (default colours) is a file snapshot: a test fails when the code changes it, and `pnpm guide` writes it again.

**Saving.** A new command writes only `.json` outlines and `.md` guides, to paths from the save dialog. Opening an outline uses the browser's file picker, so it needs no command.

**Later, the MCP server.** It offers the same steps as tools: read the course as an outline, validate one, apply one. They run through the same validator, builder and review, and the author confirms before changes apply.

## Amended 1 Dec 2026 (user, ADR 0044)

- **Questions on content slides.** An outline may mark a question on a content slide (`question`: type, prompt, choices, places, typed answers or a number, feedback). Every string is found in the slide's script by the verbatim rule, and a question with any string not found is left out whole. Questions the script already made, and results, stay as they are.
- **The right answer.** Where the script states one, the outline's must agree. Where it doesn't, the review lists the question and Build waits for the author to confirm it. A numeric question's number must appear in the script.

## Consequences

- Any assistant that can read a guide and write JSON can draft a course, and nothing it invents reaches the slides.
- Layouts, presets, icon names and illustration IDs are a public vocabulary. Renaming one later needs an alias, so older outlines keep working.
- Arabic is copied from the Arabic script, never translated by the AI, so Arabic quality stays the writers'.
- Scenario slides from the script stay as the script import made them: an outline can change only the words of their boxes (`custom`).
- A reveal button needs words from the script. A script with nothing to put on a button gets the validator's message, and the writer adds the words.
- Testing with real assistants is a manual step (`docs/verification/ai-authoring.md`, in "Before team rollout").

## Amended 11 Dec 2026 (user, ADR 0048)

The rules above are the defaults, not limits. With the author's specific request, an assistant may change a slide's kind between content and question, a question's type, choices, right answers and feedback, a result's pass mark, attempts, time limit and Review quiz button, add, remove and reorder slides, and use words that aren't in the script. Haoua lists each such change in the outline review, in plain words, and builds only once the author has ticked every one. A slide with no "id" is a new slide; "remove": true removes one; a slide left out of the outline stays as it is.
