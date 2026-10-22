# 0013. Translation table and Excel round trip

Date: 2026-10-20
Status: Decided (22 Oct 2026: the user's round trip through real Excel passed once the summary showed formatting)

## Context

Translators work in Excel or Word, not in Haoua. Storyline's translation export is a Word table with the formatting kept. The checklist asks for all course text in English and Arabic columns, exported to Excel and imported back. The user set the rules on 20 Oct: real Excel formatting, variables as `{Name}`, a check on variables, and a summary to confirm before anything changes.

## Decision

**What's in the table.** Every text a learner sees, in course order, one row each:
- the course title;
- each slide's title (the menu shows it);
- the text of each text box, shape and button, on every layer;
- the alt text of each object that isn't decorative;
- the answer choices.

Player labels (Next, Submit, …) aren't in it. They ship in both languages and are changed in Course settings.

**In the editor.** "Translations" opens the table: where each text is, then English and Arabic side by side, as the player draws them. A filter shows only rows missing one language. Choosing a row's text opens it on the stage in that language. Plain fields (titles, alt text, choices) are edited in the table itself.

**The Excel file.** One sheet, Translations:
- Columns: Where (slide and object), English, Arabic, then two hidden columns the import needs: the row's key, and the sheet format with a fingerprint of both texts as exported (`v2 1a2b3c4d 5e6f7a8b`).
- The Arabic column reads right to left.
- Cells use real formatting:
  - Bold, italic, underline and colour are runs, as in Word.
  - Each run carries its font and size (in points), so the cell looks like the slide.
  - Variables are `{Name}`, in purple so they stand out.
  - A blank line separates paragraphs, and a list from the text around it; a single line break stays inside its paragraph, so a heading and its text in one paragraph stay together (format 2, approved 22 Oct). List items are one per line and start with `• ` or `1. `, two spaces deeper per level. In Excel, Alt+Enter twice starts a new paragraph and once a new line.

**Reading it back.** The import reads the workbook XML itself (`zip` and `quick-xml`), because calamine drops formatting. That covers shared strings and inline strings, the runs in them, and each cell's own font from styles.xml, so a whole cell made bold counts. It resolves theme and indexed colours to RGB.

**Import rules.**
- A cell counts as changed when it differs from its fingerprint, ignoring font and size. Changes in the course since the export are found the same way.
- Changed in the file only: imported.
- Changed in both the file and the course: not imported, listed as "changed in the course since the export".
- A changed row whose variables differ from the other language's: not imported, listed.
- A row whose object no longer exists: listed.
- Bold, italic, underline and colour come in. A colour equal to the object's own text colour, or black, or automatic, means no colour.
- Font and size are ignored: changed text takes the object's own font and size for that language. Rows whose old text had a font or size on part of it are listed after the import, so the author can reapply them.
- Lines are read in the format the file was exported in. Format 2: a blank line starts a new paragraph, each extra blank line pair is an empty paragraph, and a single line break stays inside its paragraph. A line starting with `• ` or `1. ` is a list item. Files exported before format 2 (fingerprints without `v2`) use the old rule, every line a paragraph, so they aren't reported as changed. Paragraphs keep the alignment and direction of the paragraphs they replace, in order.
- Before anything changes, a summary lists every changed row and every row left out, with Import and Cancel. The import is one undo step.
- The summary draws the text now and after the import as the stage draws it (the player's own renderer), with bold, italic, underline and colour. A row whose words are the same says "Formatting changed: bold added" (or italic, underline, colour), and a row with new words and new formatting says "Text and formatting changed: …", so a formatting-only change is never missed (user, 22 Oct, after the round trip in Excel).

**Code.** The rows, the cells and the import rules are in `@haoua/schema` (TypeScript, Vitest). The Rust crate `haoua-sheet` only writes and reads a workbook of formatted cells (`rust_xlsxwriter`, `quick-xml`). Two Tauri commands connect them.

## Consequences

- Translators keep formatting as they would in Word, and nothing they did by mistake reaches the course without the author seeing it first.
- A translator who presses Alt+Enter once where a new paragraph was meant gets a line break instead. The verification steps and the writers' guide say "Alt+Enter twice for a new paragraph".
- New dependencies: `rust_xlsxwriter` 0.99.1 (MIT or Apache-2.0) and `quick-xml` 0.42 (MIT); calamine isn't used. rust_xlsxwriter 0.99 still uses `zip` 8, so the editor has two versions of `zip` until rust_xlsxwriter 0.100, which uses `zip` 9, has been out two weeks.
