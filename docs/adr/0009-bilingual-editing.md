# 0009. Editing both languages

Date: 2026-10-16
Status: Decided

## Context

Every current Storyline course builds each slide twice, once per language. Haoua keeps one course with both languages (decisions 5 and 24), so the editor must make it easy to author English and Arabic, see each layout, and spot what is not translated yet. F9 was a hard stop; on 16 Oct the user chose option A with a Compare preview.

## Decision

**One language on the stage (option A).** The stage always shows one language at full size, and all editing happens there. F8, or the EN | ع toggle in the toolbar (its tooltip names F8), switches the language being edited. F8 works while typing: the open text box stays open and shows the same box in the other language, which suits translating.

**Compare.** A toggle shows the current slide in the other language beside the stage, smaller and read-only, with the same layers, to check the Arabic layout while editing English or the other way round.

**Text direction.** Windows' Right Ctrl+Shift makes the paragraph right to left and Left Ctrl+Shift left to right, as in every Windows text box. The text toolbar also sets the paragraph's direction (box, auto, LTR, RTL) and the box's own direction; course settings hold the default per language.

**Layout per language.** Position and size are shared unless a language overrides a field (decision 5). An edit made while editing one language changes the fields that language already overrides in its override, and every other field for both languages. So after "Mirror layout for Arabic" (which overrides `x`), moving a box sideways in Arabic moves only the Arabic layout, while moving it down moves both.

**Missing translations.** Content one language has and the other doesn't is a gap: text, alt text, slide and course titles, answer choices, and pictures made for one language only. Empty in both is not a gap. The slide list tags each slide with the languages it still needs (EN, AR), also in its accessible name. On the stage, objects that lack the language being edited carry a marker naming what is missing, and the bar under the stage lists them. An empty text box says which language to type. The same check (`translationGaps` in `@haoua/schema`) will feed the pre-publish check in stage H.

## Consequences

- Translators work on the full-size stage. Compare is for checking, not for typing, so there is one place where edits happen.
- The geometry rule means an author never has to choose "shared or Arabic-only" before moving something; the Properties panel (F11) shows which fields are per language and can make or clear an override.
- Switching language re-renders the stage and thumbnails, so a very large course pays that cost on each F8; the performance budget (stage I) covers it.
