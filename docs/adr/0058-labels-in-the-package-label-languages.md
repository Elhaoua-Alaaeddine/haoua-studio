# 0058. Player labels and messages in the package's label languages

Date: 2026-12-23
Status: Decided (user, 23 Dec 2026). Amends decision 82 (ADR 0056) on the fonts a package carries.

## Context

Since ADR 0056 a package carries only the fonts of its languages. Two things didn't follow that:

- **Messages in two languages.** These messages were always in English and Arabic, whichever languages the package offered:
  - the "course has expired" message;
  - the three messages shown when a course can't start (the course can't be read, the player is too old, a cmi5 session was used already).
  
  An English-only copy showed an Arabic line, and in the expired message that line was in the computer's own font, since the package had no Arabic font.
- **Label fonts.** An added language shows English or Arabic labels, but its package carried that label language's course font only when the added language used its layout. A Hindi package with Arabic labels carried Raleway and Noto Sans Devanagari, so its Arabic labels were drawn in the computer's own font.

The user (23 Dec 2026): player labels and messages show only the languages the package uses for labels, with the English line alone in an English-only package, and a package carries the fonts its labels need. Every player message in two languages is checked, not just one.

## Decision

- **A package's label languages** are those of the languages it offers, in their order:
  - English for English;
  - Arabic for Arabic;
  - an added language's labels, as the author chose.

  An English-only copy has English, an Urdu package with Arabic labels Arabic, and English with Urdu in Arabic labels both. While authoring, the course's languages and its added ones (`labelLanguages`).
- **The expired message** has one line per label language, the learner's first.
  - The learner's line is in their language's fonts, as the bar draws its labels.
  - Each other line is in its own course font, then the package's other fonts.
- **The messages shown when a course can't start** come in the label languages, named on the launch page as `data-labels`, since the course itself may not be readable. The attribute is left out for English and Arabic, so those packages' launch pages are unchanged. These messages stay in the system's fonts: they must work when nothing of the course could be read.
- **A package carries each label language's course font**, and text falls back to it after the fonts of its languages (`textFonts`).
- **The bar, the menu and the player's dialogs** draw their labels in those fonts too.
- **Checked and unchanged:** the language button and menu name every offered language, each in its own fonts (ADR 0055). These are the only other places that show several languages. Everything else in the player shows the learner's language only. Statements for an LRS name activities in each language, but learners don't see them.

## Consequences

- An English-only copy shows every message in English only.
- A Hindi or French package with Arabic labels carries Tajawal, so its labels are never in the computer's font.
- Packages in English and Arabic look and launch as before.
