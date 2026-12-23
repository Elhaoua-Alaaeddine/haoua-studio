# 0053. More languages than English and Arabic

Date: 2026-12-15
Status: Accepted for dialects (user, 15 Dec 2026) and for full languages (user, 22 Dec 2026, stage AO, 0.8.9).

## Context

Some courses need languages beyond English and Arabic, such as Urdu, Hindi, French or Tagalog, and sometimes a dialect, such as Emirati Arabic narration. Today every layer assumes exactly English and Arabic:

- **The course file:** `LANGUAGES = ['en', 'ar']`, and per-language values for text, media, layouts and recordings.
- **The editor:** EN | ع, F8, Compare and the translation table.
- **Imports:** two-column Word scripts, and audio language words.
- **The player:** labels, digits and fonts.
- **Reporting:** SCORM, cmi5 and LRS language tags.

## The user's answers (15 Dec 2026)

- **Dialects only for now.** Full new languages (Urdu, Hindi…) stay in the proposal for later. The course file stays general enough for them, but only what dialects need is built. No new fonts.
- **One kind of dialect.** A dialect is a variant of an existing course language, such as Emirati Arabic under Arabic. It always has its own recordings. Each text can be left empty, to use its language's text, or given its own. There is no separate voice-only kind.
- **Fallback** is only from the dialect to its language, never a chain.
- **The player** gives a dialect its language's labels, fonts, direction and digits. Nothing in the player is translated.
- **Per package.** The author picks which languages go into each export and client copy, for example English with Emirati for client A, and English with Arabic for client B. The player's language choice lists only those, under names the author can edit.
- **Word scripts:** a dialect column in the course's own table, or a separate script for one language, matched to the slides by slide number. Codes never change, and anything unmatched is listed.
- **Audio:** each language has an editable file word (ENG, ARB, and the dialect's, such as EMI). A dialect's timing uses its own words where it has them, otherwise its language's, then snaps to pauses.
- **Editing:** EN \| ع becomes a language menu. F8 cycles through the languages, and Compare works with any two.
- **The translation table** gets a column per dialect, showing its language's words in grey until the author types its own.
- **The check before publishing** lists slides that have their language's recording but no dialect recording. It notes, without stopping, a dialect's recordings captioned with its language's words.
- **SCORM, cmi5 and the player page** use the dialect's code (ar-AE).
- **Outlines:** a dialect's words are optional per item, and the verbatim check uses each language's own script.
- **Existing courses** open and export exactly as before.

## Decision for dialects, as built

### The course file

- **Its own words, under its code.** A dialect's own words sit beside English and Arabic, under its code (`ar-ae`), in the same per-language maps. They are there only where the author gave them; emptied, they go.
- **Its own recordings** are clips in its code.
- **Course settings** list the dialects (code, tag, name, file word), the names learners see, the file words and the languages last chosen to publish. Each is written only when it is used, so a course without dialects is unchanged. A test holds it against a course.json written by 0.8.7's code.

### Publishing

- **One flavour of each language.** A package offers one flavour of each language. `forLanguages` puts the chosen dialect's words and recordings in its language's place:
  - the language's recording stays on a layer where the dialect has none;
  - `languageTags` gives the dialect's tag;
  - the name learners see goes on the language switch and the language choice slide.
- **The player still plays English and Arabic,** so it needs no other change.

### Editing

- **The stage and Preview** show a dialect the way a package plays it.
- **Typing a dialect's words on the stage** starts the dialect's own copy of that text box's words. Left unchanged, the copy goes again.
- **Table cells** in a dialect show their language's words.
- **The translation table's Excel file** (before 0.8.8, asked 18 Dec): a column for each dialect after Arabic, right to left for an Arabic dialect, with only its own words. An empty cell follows its language, as in the table, and so does a cell with its language's very words. Its fingerprint is named (`ar-ae=…`), after the languages', so 0.8.7 still reads the file and ignores the column. Words typed for a table cell in a dialect's column are listed and left out.

### Not built for dialects

Nothing more: full languages followed in stage AO, below.

## Decision for full languages, as built (stage AO, 0.8.9)

Asked 22 Dec 2026: "Languages, not just dialects". The user's answers: a language menu in the bar with three or more languages, a toggle with two; Haoua adds a button for each added language to the language choice slide, in the author's style, wrapping onto a new row; a package with one language skips the choice slide and hides the language button.

### The course file

- **An added language** sits in `settings.addedLanguages`: a stable id (the key its words sit under, `ur`, `zh-hans`), its tag (`zh-Hans`), its name for authors, its direction, digits, file word and whether the player's labels are English or Arabic (English by default). Its name for learners, in itself, is in `languageNames`.
- **Its own words and recordings** sit under its id in the same per-language maps as a dialect's. It never falls back to another language's words: where it has none, there are none, and the check says so.
- **Layout.** A right-to-left language uses the Arabic layout, a left-to-right one the English layout: its positions are that layout's. Pictures and videos are the layout's or the shared one; the course file can hold a language's own version, which the editor doesn't set yet.
- **A text size of its own** per box (`style.text.sizes`), where its script needs more height.
- **A font file of its own** per language (`settings.fontFiles`), an asset loaded with `@font-face` in the editor and the player; TTF, OTF, WOFF or WOFF2.
- **Dialects** may belong to an added language too.
- **Existing courses** are unchanged: each new setting is written only when used, and a course without added languages is exactly as before (`unchanged.test.ts`). No schema version change; `pnpm test:older` checks that the last release keeps an added language's settings, words, recordings and font file when it edits such a course.

### Publishing

- **Any number of languages**, one flavour of each. A package with an added language keeps each chosen language under its own id and lists them, with tag, name, layout, direction, digits, labels and font, in `settings.packageLanguages`. A package without one is built exactly as before.
- **The player** plays a language through `languageView`: its values in the place of its layout, its labels, digits and font. Three or more languages: a menu in the bar; two: the toggle; one: no button, and the language choice slide is skipped.
- **Reporting:** SCORM's title and cmi5's `langstring`s in every package language, by tag; the LMS's preferred language matched by tag; resume, the LRS and the player page's `lang` use the language's tag.
- **Client copies** choose their languages the same way.

### Editing

- **Course settings › Languages and dialects** (was "Names and dialects"): add a language from a searchable list of common languages, named by the browser (`Intl.DisplayNames`, no new library), which fills in code, direction, digits, file word and the name learners see, all editable; or Other, typed in.
- **The language menu, F8, Compare, the stage, Preview and the timeline** work in an added language as in a dialect. Typing on the stage starts from nothing. A table cell typed in an added language starts empty.
- **Translations and its Excel file:** a column per added language after Arabic's dialects, with only its own words, empty and marked missing until it has some.
- **Word scripts:** Project › Import a language's script… (was "a dialect's") reads its column, headed with its name, code, file word or name for learners, or a script of its own, with the same matching rules as dialects. Put on slide copies its words into the box.
- **Audio:** Import audio reads its file word (URD) or code; the recording list has a text and a file column for it (`S04_03_ur.mp3`).
- **Outlines, the AI guide and the MCP check** carry its words under its id, never another language's.

### The check before publishing

- Its missing words (an error, as for Arabic) and the slides where another language has a recording and it has none (a warning).
- **Letters the fonts can't show:** each package language's text against the letters its font has, read from the font's character map (the course fonts' are listed in `font-coverage.json`; an author's font file is read when the check runs). A warning names them: "These letters can't be shown…".
- Text that doesn't fit is measured in each language on its own, in its layout and font; Shrink to fit gives an added language its own size.

### Fonts

No font was added in stage AO; the report for it listed the free fonts we could ship per script. Stage AP (23 Dec, before 0.8.9 was released) added the Noto fonts the user chose: see [ADR 0054](0054-noto-fonts-for-added-languages.md).

### Not built

- Company details stay in English and Arabic.
- Built since, in stage AP (23 Dec, before 0.8.9 was released): each language and dialect has its own video and captions, the captions editor covers every language, and the check lists what is missing. The slide list's missing-translation tags count every language, as the check does.
- Text that doesn't fit in an added language offers Shrink to fit only, not a reveal or a new slide, which would change the other languages' slides too.

## The proposal for full languages (15 Dec), for the record

What was built differs: an added language never falls back to a base language; labels are English or Arabic, not translated; there is no separate voice-only kind.

### Course languages

- **A list.** A course has a list of languages, each with:
  - a stable **id**, the key text is stored under;
  - a **BCP 47 tag**, regional ones included (`ar-AE`), for the LMS, `lang` attributes and caption files;
  - its **name** in English and in itself;
  - its **direction**, **fonts** and **digits**;
  - its **role**: base, translation or voice variant.
- **One base language.** Missing text falls back to it.
- **Layout.** Right-to-left languages share the Arabic layout and left-to-right ones the English layout. A language gets positions of its own only when it needs them.

### Existing courses

- **Unchanged.** `en` and `ar` remain the ids of English (base) and Arabic. A one-step migration writes the language list from today's setting, and course.json adds the list beside the same keys.
- **The schema version goes up** so that older apps can't drop a third language.

### Dialects

Both, voice variants first:

- **A voice variant** has its own recordings and uses its parent language for everything else, including captions.
- **A written dialect** is a full language.

### Everywhere else

- **Translation table:** a column per language.
- **Word scripts:** a column per language, matched by its header or its script.
- **Audio file names:** language words per language in `recording-names.json`.
- **Editing:** a language menu in place of EN | ع, F8 cycling (Shift+F8 back), and Compare with any language.
- **Player:** a language choice slide and a bar menu with every language.
- **Labels:** per language, built in only after a native speaker's review, the base language's until then.
- **The check before publishing:** missing text per language.
- **Reporting:** SCORM `langstring`s, and cmi5 and LRS language maps, keyed by tag.
- **Outlines, the AI guide and MCP:** every language, the verbatim rule per language.

### Fonts

Per script, OFL only, packed only into courses that use them. Candidates are Noto Nastaliq Urdu, Noto Sans Devanagari, and Noto Naskh Arabic if Tajawal lacks Urdu's letters. None is added without the user's approval.

## Consequences

- **Decided rows amended:** for dialects, 7, 24, 25, 27, 31, 38, 41, 42, 59, 65 and 72 (15 Dec); for full languages, 7, 9, 10, 18, 24, 25, 27, 31, 38, 41, 42, 45, 59, 64, 65, 69, 72 and 79 (23 Dec).
- **Six stages,** sized in the proposal: the course file, editing, imports, the player, reporting and AI, and voice variants.
- **No new code library.** The browser names languages and gives their direction and digits; fonts' letters are read from their character maps. New fonts only, each asked first.
- **English and Arabic courses** stay exactly as they are, file and behaviour.
