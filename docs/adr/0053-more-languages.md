# 0053. More languages than English and Arabic

Date: 2026-12-15
Status: Accepted for dialects (user, 15 Dec 2026). Full new languages stay Proposed.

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

### Not built

Full new languages, as proposed below.

## Decision (proposed, for full languages)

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

- **Decided rows amended:** 7, 9, 10, 18, 24, 25, 27, 31, 38, 41, 42, 45, 59, 64, 65 and 69, once the user agrees.
- **Six stages,** sized in the proposal: the course file, editing, imports, the player, reporting and AI, and voice variants.
- **No new code library.** New fonts only, each asked first.
- **English and Arabic courses** stay exactly as they are, file and behaviour.
