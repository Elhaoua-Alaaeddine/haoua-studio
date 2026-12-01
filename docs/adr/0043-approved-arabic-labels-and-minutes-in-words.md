# 0043. Approved Arabic labels, and minutes in words

Date: 2026-12-01
Status: Decided (user, 1 Dec 2026, after the native speaker's review)

## Context

A native speaker reviewed every player label in `docs/verification/arabic-labels.html` (30 Nov follow-up). They approved 54 of the 63 rows and changed nine:
- "Accessibility" is الوصول, and "web content" is المحتوى الرقمي;
- the Space key is written Space, like Tab and Escape;
- minutes follow Arabic number rules.

Two questions followed:
- How to keep the next review to what is new or changed, instead of the whole page again.
- How the three labels with a number of minutes (`statementTimed`, `statementNotExtended` and `moreTimeText`) say it. Each read "{minutes} دقيقة", which is wrong for 1, 2 and 3 to 10. The English said "1 minutes".

## Decision

- **The approved text is kept** in `docs/verification/arabic-labels-approved.json`: each row's name, with the English and Arabic approved. `pnpm labels:arabic` still drives the player into every state, but the page and its screenshots now show only rows whose Arabic isn't approved yet: new labels, and labels whose Arabic is no longer the text approved. Once those are approved, their rows go into the file. An approval for a label the player no longer has fails the run.
- **Minutes in words:** a new placeholder, `{duration}`, is the number of minutes in words, chosen by `Intl.PluralRules` (no new dependency), with the number in the course's digits:
  - Arabic: 1 is دقيقة واحدة, 2 is دقيقتان, 3 to 10 is "{n} دقائق", 11 and up is "{n} دقيقة" (CLDR's few and many forms; 103 to 110 count as few, which Arabic grammar agrees with);
  - English: 1 minute, otherwise minutes.
- **`{minutes}` stays** as the bare number, so a course that overrode one of the three labels before this change reads as it did.
- The page shows the timed labels at 1, 2, 5 and 11 minutes, one row each.

## Consequences

- The next native-speaker sitting covers only what changed since the last.
- The plural words are built in, not player labels: a course can override the whole sentence, not the word for "minutes".
- The more-time dialog's minutes are ten times the limit (ADR 0041), so on the page that dialog is opened by hand at each number.
- The editor's hints for the three labels name `{duration}`.
