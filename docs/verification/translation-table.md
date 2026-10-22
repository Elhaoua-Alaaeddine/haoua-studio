# Translation table through real Excel

The manual half of the checklist item "Translation table: … export and import as Excel for translators". The automated half covers the rules with workbooks written by `rust_xlsxwriter` and written by hand in the forms Excel, LibreOffice and Google Sheets use (`crates/sheet/tests/sheet.rs`, `packages/schema/src/translation-table.test.ts`, `e2e/editor/translations.spec.ts`, and `e2e/app/translation-table.spec.ts` in the real app). This checks a file that Excel itself saved.

**When:** after stage I1.

## You need

- Haoua Studio on Windows 11, and Microsoft Excel (desktop, or Excel for the web through OneDrive).
- A copy of the sample course, or any synthetic course. Not real course content.
- About 15 minutes.

## Steps

| # | Do | Expect |
| --- | --- | --- |
| 1 | In Haoua, open the course, choose **Translations**, then **Export to Excel…**, and save it | A message says where the table was saved |
| 2 | Open the file in Excel | Columns Where, English and Arabic. Arabic reads right to left. Bold and colour show as in the course. Variables such as `{Score}` are purple |
| 3 | In the Arabic column, change one sentence and make one word bold and red. In another row, select the whole cell and press Ctrl+B. In a third row, add a new paragraph: click at the end of the text, press **Alt+Enter twice**, type a sentence. (Alt+Enter once starts a new line in the same paragraph.) Save and close Excel | Excel saves without asking about the format. Paragraphs in a cell are separated by a blank line |
| 4 | In one row, change `{Score}` to `{Scor}`. Save | |
| 5 | In Haoua, choose **Import from Excel…** and pick the file | "Check before importing" lists the three changed rows, with the text now and after. The `{Scor}` row is under "Not imported: the variables differ" |
| 6 | Choose **Import** | The message says how many changes came in. On the slides, the bold red word and the bold cell show, and the new sentence is its own paragraph |
| 7 | Press Ctrl+Z once | All imported changes are undone together |
| 8 | Optional: open the exported file in LibreOffice or Google Sheets, change a cell, save as .xlsx, import it | The change is listed and imported the same way |

## Send back

- For each step: OK, or what happened, with a screenshot.
- If a step fails, the .xlsx as Excel saved it (synthetic course only).
