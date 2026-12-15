# 0053. More languages than English and Arabic

Date: 2026-12-15
Status: Proposed (waiting for the user's answers to `docs/proposals/more-languages.md`)

## Context

Some courses need languages beyond English and Arabic, such as Urdu, Hindi, French or Tagalog, and sometimes a dialect, such as Emirati Arabic narration. Today every layer assumes exactly English and Arabic:

- **The course file:** `LANGUAGES = ['en', 'ar']`, and per-language values for text, media, layouts and recordings.
- **The editor:** EN | ع, F8, Compare and the translation table.
- **Imports:** two-column Word scripts, and audio language words.
- **The player:** labels, digits and fonts.
- **Reporting:** SCORM, cmi5 and LRS language tags.

## Decision (proposed)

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
