# More languages than English and Arabic

Proposed 15 December 2026, for the user's answers. Built in two steps: dialects in stage AM (0.8.8) and full languages in stage AO (0.8.9), with some differences from this proposal, listed in [ADR 0053](../adr/0053-more-languages.md) (Accepted).

## Why

Some courses need more than English and Arabic: Urdu, Hindi, French or Tagalog, for example, and sometimes a dialect, such as Emirati Arabic narration. Today every part of Haoua assumes exactly two languages, English and Arabic:

- **The course file:** each text holds an English and an Arabic version.
- **The editor:** the EN | ع switch, F8, Compare and the translation table are built for two.
- **Imports:** a Word script has two columns, and audio names say ENG or ARB.
- **The player:** labels, digits and fonts exist for English and Arabic only.
- **Reporting:** SCORM, cmi5 and the LRS get `en` and `ar`.

In the code, 55 source files use the language list, 36 a value per language and 23 the two-language text type. Several Decided rows assume two languages (section 10), so this needs your answers before anything is built.

## 1. The course file

### A list of course languages

Course settings get a list of languages in place of today's choice of "English and Arabic, English only, Arabic only". Each language has:

| Field | Example | What it is for |
| --- | --- | --- |
| **id** | `en`, `ar`, `ur`, `ar-ae` | The key the course stores text under. It never changes, even if the tag does |
| **tag** | `ur-PK`, `ar-AE`, `fr` | A standard language tag (BCP 47), regional ones included. It goes to the LMS, to `lang` attributes and to caption files |
| **name** | "Urdu" and "اردو" | Shown to authors in English, and to learners in the language itself |
| **direction** | right to left | Urdu, Persian and Pashto are right to left like Arabic; Hindi, French and Tagalog left to right |
| **fonts** | Noto Nastaliq Urdu | The fonts its text uses, and its headings' fonts (section 7) |
| **digits** | Western, Arabic-Indic, Persian (Urdu), Devanagari | For numbers the player writes: scores, counters, timers |
| **role** | base, translation, voice variant | See below and section 2 |

**One base language.** One language is the course's **base**: the language it is written in. A text missing in another language shows in the base language. This replaces "falls back to the other language", which only works with two. A course made today keeps English as its base.

**Layout.** Today Arabic can have its own positions ("mirror for Arabic"). With more languages, every right-to-left language shares the Arabic layout and every left-to-right one the English layout. A language can get positions of its own only when it needs them, such as Hindi's taller lines. Making that per-language from the start would double the layout work on every slide, for little gain.

### Existing courses keep working

- **Their file stays as it is.** Today's `en` and `ar` keys become the ids of two languages, English (base) and Arabic. Text, media variants, layouts and recordings stay under the same keys.
- **A small migration** writes the language list from today's setting (both, English only or Arabic only) and nothing else. It takes one step, and two devices doing it at once agree.
- **course.json adds the list** and keeps `en` and `ar` where they are. A package published today plays as before.
- **The schema version goes up.** Older apps can't open a course once it has a third language, which they would otherwise drop. A course with only English and Arabic stays openable in older apps, as long as nothing else in the release changes the schema.
- **Tests:** every saved test course and the golden sample must open, publish and play unchanged.

## 2. Dialects: two ways

### A. Voice variant

For example, Emirati Arabic narration over standard Arabic text. The variant has its own id (`ar-ae`), tag, name and recordings. For everything else it uses its parent language: text, captions, alt text, layout and labels.

Learners choose it like any other language ("العربية (صوت إماراتي)"), or the course offers only one Arabic and the author picks which voice it uses. Its captions follow the parent's text, as captions show what is written, not a transcript of the dialect. Optionally, the author can write captions of its own for it.

- **Cost:** small. It is a second set of recordings, chosen per learner.
- **Translators:** nothing to translate.
- **Imports:** Import audio… needs a language word for it (EMI, Emirati, إماراتي…), set in `recording-names.json`.

### B. Full language

For example, a written Gulf dialect with its own text. It is a language like any other, with its own column in the translation table and script, falling back to the base language where a text is missing.

- **Cost:** the same as adding any language.
- **Translators:** every text needs a translation.

### Recommendation

**Both, voice variants first.** Narration in a dialect over standard written Arabic is the common case for our clients. It is small, needs no translator, and keeps the written course formal. A dialect written as text is then just another language, so it costs nothing beyond the general work.

## 3. Every place that assumes English and Arabic

### The translation table

- **On screen:** one column per course language, base first. Columns can be hidden, so translating one language is still two columns: base and target.
- **Excel export:** asks which languages to include, by default the base and the languages missing text.
- **Import:** reads any language columns it finds by their header (the language's name or tag). It still refuses rows changed since the export, and still checks variables against the base language.

### Word scripts

- **Columns:** the import reads one column per language, matching each column to a course language by its header ("English", "Urdu", "اردو", "Français") or by its script. Today's two-column scripts import as before.
- **Unmatched columns:** a column it can't name is listed, with a choice of language, before anything is imported.
- **Parts and codes:** pairing splits every language into the same parts, as with two; a language that can't be split the same way stays one unpaired part. Segment codes don't change: one code per part, all languages.

### Audio file names

- **The language word** in a name gets a table per language in `recording-names.json`: ENG/EN/English, ARB/AR/Arabic, URD/UR/Urdu/اردو, HIN/HI/Hindi/हिंदी, FRA/FR/French/Français, TGL/TL/Tagalog/Filipino, EMI/Emirati.
- **Matching:** a name whose language word matches two course languages is left for the author.
- **The recording list** gets a column per language that has recordings.

### Switching the language being edited

- **EN | ع becomes a language menu** at the same place in the top bar, showing the current language's short name (EN, ع, UR, HI…). With two languages it looks as it does today.
- **F8** cycles through the course's languages in order. Shift+F8 goes back.
- **Ctrl+Alt+1, 2, 3…** jump straight to a language, if you want them.

### Compare

Compare shows any second language beside the stage, chosen from a menu next to its toggle. It defaults to the base language, or to Arabic when editing the base. It stays read-only.

### In the player

- **The language choice slide** offers every course language, each name written in its own language and script. Learners pick from buttons; with more than four languages, a list.
- **The bar's language switch** becomes a menu listing the course's languages, with the same rule as today: switch any time, progress kept.
- **Starting language:** the LMS's preference, matched by tag, picks the starting language as today ("ur-PK" matches Urdu, "ar-AE" the Emirati variant, else Arabic). The page around the course is the next clue, then the base language.

### Player labels for new languages

- **Today:** labels are built in for English and Arabic, editable per course, and their Arabic has been reviewed by a native speaker (decision 69).
- **New languages:** built in only after review. For each one:
  - Claude drafts the labels;
  - a native speaker you choose reviews them, on a page like the Arabic one (`docs/verification/arabic-labels.html`);
  - they are kept as approved, as the Arabic is.
- **Until then,** the language shows the base language's labels, and the check before publishing says so. An author can type a course's own labels at any time, as today.
- **Plural rules** (two minutes, three minutes) come from the browser's built-in rules, which cover all these languages.

### The check before publishing, and missing translations

- **Errors:** a text missing in any course language is an error at Publish, per language, as it is for Arabic today (decision 59). Each item says which language and opens the translation table at that row and column.
- **Voice variants:** need recordings only. A slide whose parent has a recording and the variant hasn't gets a warning, never an error.
- **Missing per slide:** the slide list and object badges show what is missing per language, in a short list ("UR, HI").

### SCORM, cmi5 and the LRS

- **SCORM manifest:** the title and descriptions get one `langstring` per language, with each language's tag.
- **cmi5 and the LRS:** language maps get every language, keyed by tag (`ur-PK`, `ar-AE`, not just `ur` or `ar`).
- **Answers:** go in the learner's language, as today.
- **Moodle:** checked in 4.5 and 5.3 with a third language, since Moodle's report pages may not show every script well.

### Outlines and the AI guide

- **Outline text:** a text in an outline holds every course language, by id (`{"en": …, "ar": …, "ur": …}`). The outline lists the course's languages, and the checker requires each one.
- **The verbatim rule:** works per language against that language's script column. A language with no script column has nothing to match and is listed as such.
- **The AI guide:** says which languages the course has, and that an assistant must not translate unless the author asks.
- **The MCP server:** the same, through the same checker.

## 4. Right to left beyond Arabic

- **What already works.** Direction is a property of each language, not of Arabic, so Urdu, Persian and Pashto get everything Arabic gets: mirrored player chrome, start-side animations, right-to-left lists, table columns and scroll bars.
- **Text.** Urdu is usually written in Nastaliq, which is much taller than Naskh. Its line height needs room, and points and buttons need checking for fit, as the overflow checks already do for Arabic. Urdu also uses letters Arabic doesn't (ٹ ڈ ڑ ں ے), and its own digits (۰۱۲…, the Persian forms).
- **Mixed text.** Mixed Urdu and English text uses the same bidirectional handling as Arabic.
- **Typing.** Right and Left Ctrl+Shift already set a paragraph's direction.
- **To test,** as today for Arabic, in Chromium, Firefox and WebKit: an Urdu course at 100% and 150% scaling, with the overflow and accessibility checks.

## 5. Fonts

No new font is added without your approval. These are candidates, all SIL Open Font Licence 1.1, which the player allows (decision 10):

| Script | Languages | Candidate | Licence | Note |
| --- | --- | --- | --- | --- |
| Latin with accents | French, Tagalog, most European languages | Raleway and Montserrat, which we already ship with their Latin Extended parts | OFL | Likely nothing new. To check: Tagalog's ñ and French's œ, ç and accents in both |
| Arabic script, Naskh | Urdu written in Naskh, Persian, Pashto | Tajawal, already shipped | OFL | To check: whether Tajawal has Urdu's letters (ٹ ڈ ڑ ں ے ۓ). If not, Noto Naskh Arabic (Google, OFL) |
| Arabic script, Nastaliq | Urdu as readers expect it | Noto Nastaliq Urdu (Google, OFL) | OFL | About 1 MB: only in courses with Urdu, never in others |
| Devanagari | Hindi | Noto Sans Devanagari (Google, OFL) | OFL | About 200 KB in the weights we use |
| Others later | Bengali, Tamil, Chinese… | the matching Noto font | OFL | Each when a client needs it. Chinese, Japanese and Korean fonts are several MB |

- **Only what a course uses.** A package carries only the fonts its languages use, so English and Arabic courses stay the size they are.
- **The editor's own interface** stays in English (decision 12). It only needs to show these scripts on the stage and in fields, with the same fonts.

## 6. A client copy with an extra language

"Make a copy for a client" already copies a course and applies a client profile. With languages:

- **Add or remove languages.** The copy can add a language, such as Urdu, or leave one out, such as English for an Arabic-only client. The original is unchanged.
- **A client profile can list the client's languages,** so copies for that client start with them, and new projects for that client too.
- **After adding a language,** the copy's translation table opens with the base and the new language. Publish stops until it is translated, as today with missing Arabic.
- **Recordings and labels.** Import audio… takes the new language's recordings by their language word. The player labels come from the approved set when there is one; otherwise Publish asks for them, or uses the base language's and says so.

## 7. Building it: stages and rough size

The sizes compare with stages already built, in a mix of code, tests and documents:

| Stage | What | Rough size | Dependencies |
| --- | --- | --- | --- |
| 1. The course file | The language list and base; text, media, layout and recordings keyed by language id; the migration; course.json; the player resolving any language with fallback; tests that every existing course is unchanged | Large, like stage N (voiceovers) and AC together | none |
| 2. Editing | Language menu and F8 cycling; Compare with any language; Properties and the translation table with N columns; per-language gaps and badges; the check before publishing per language | Large, like stage AG and AH together | none |
| 3. Imports | Word scripts with N columns; audio language words; the recording list per language; Excel import and export of N columns | Medium, like stage AF | none |
| 4. The player | The language choice slide and bar menu with N languages; labels with a review page and approved sets; digits per language; fonts per language, packed only when used | Medium | fonts, after your approval |
| 5. Reporting, AI and client copies | SCORM, cmi5 and LRS language tags; Moodle 4.5 and 5.3 with a third language; outlines and the AI guide with N languages; MCP; client copies and profile languages | Medium | none |
| 6. Voice variants | The voice-variant role, its recordings, the learner's or author's choice, captions from the parent | Small | none |
| Verification | An English, Arabic and Urdu course; a French one; an Emirati voice variant; all browsers, at 100% and 150%, overflow and accessibility checks, Moodle | Part of each stage | none |

**Order.** Stages 1 and 2 first, since everything else depends on them. Stage 6 can come right after stage 1, if Emirati narration is needed before more written languages are.

## 8. Libraries and licences

- **No new code library is needed.** Plural rules, number formatting and language matching use what browsers and the Rust standard library already have.
- **Fonts only,** from section 5, each with its OFL notice added to the notices file. I'll ask before adding any of them.

## 9. What stays the same

- **The editor's own interface** stays in English (decision 12).
- **One score and one completion per learner,** whatever the language (decision 8).
- **Haoua never generates audio** (decision 66). A dialect's voice is always a recording.
- **English and Arabic courses** look and work exactly as today.

## 10. Decided rows this changes

These Decided rows assume two languages and would be amended, with your approval:

- **7:** the starting language.
- **9:** digits, today an option for Arabic only.
- **10:** fonts.
- **18:** Arabic player labels.
- **24:** the course document's per-language text.
- **25:** course.json.
- **27:** the bar's language switch.
- **31:** editing both languages: F8, EN | ع and Compare.
- **38:** the translation table.
- **41:** outlines.
- **42:** scripts and segments.
- **45:** recording names.
- **59:** missing translations and one-language courses.
- **64 and 65:** cmi5 and the LRS.
- **69:** approved labels.

## Questions for you

1. **Which languages first?** Urdu, Hindi, French, Tagalog, an Emirati voice variant? The first one decides which fonts and right-to-left checks come first.
2. **Dialects:** both ways, voice variants first, as recommended? Or only one of them?
3. **Base language:** one per course, English for existing courses, and missing text shown in the base language? Or should a missing text fall back by a chain instead, such as the Emirati variant → Arabic → English?
4. **Layout:** right-to-left languages share the Arabic layout and left-to-right ones the English layout, with a language's own positions only when needed. Agreed?
5. **Learners choosing:** every course language on the language choice slide and in the bar's menu? Or can the author hide some, such as offering only one Arabic voice?
6. **Labels:** who will review the labels for each new language? Until a language is reviewed, should Publish stop, or warn and use the base language's labels?
7. **Fonts:** may I add Noto Nastaliq Urdu and Noto Sans Devanagari (OFL), and Noto Naskh Arabic if Tajawal lacks Urdu's letters? Do you want Urdu in Nastaliq or in Naskh?
8. **Word scripts:** do your writers put a third language in a third column, or in a separate document per language? Haoua can read either, but one table is simpler.
9. **Order:** stages 1 and 2 first, then voice variants, then the rest? And does this come before or after the rest of Session 3?
