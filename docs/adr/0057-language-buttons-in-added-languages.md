# 0057. Language buttons name their languages in every language

Date: 2026-12-23
Status: Decided (user, 23 Dec 2026). Amends decision 79 and ADR 0053's "never another language's words" for one kind of object. The choice slide's title, left as it was here, shows a line per language since ADR 0059.

## Context

ADR 0053 gives an added language only its own words. On a language choice slide, each button's words are a language's name for learners: "English", "العربية", "اردو". Adding a language added its own button, with its name in every language. But the English and Arabic buttons had no Urdu words, so in the Urdu view:

- **The editor's stage** drew them as empty buttons.
- **The slide list** tagged the slide **UR**, and the stage said "Needs Urdu: Title, English button, Arabic button".
- **Publish's check** listed both buttons as missing Urdu words, which blocks Publish, so the author had to type "English" and "العربية" again as Urdu words.
- **The player** showed them as empty buttons, for example to a learner whom the LMS started in Urdu.

The user (23 Dec 2026): they should show their learner names ("English", "العربية") in every view and never count as missing Urdu text, so adding a language creates no work on that slide.

## Decision

- **A button that chooses a language** shows, in an added language without words of its own there, the words of the language it chooses. This is the language's name for learners, in that language's fonts and tag (ADR 0055). It holds in the player, the preview and the editor's stage.
- **It is never missing** in an added language that can show such a name. This covers Publish's check, the slide list's tags and the stage's marks.
- **In Translations,** an added language's cell for such a button shows that name in grey, as a dialect's cell does, and is not marked **Missing**. Typing words of its own there, or on the stage, replaces the name in that language only.
- **Unchanged:**
  - English and Arabic still ask each other for words on these buttons.
  - Every other object in an added language still shows only its own words.
  - The choice slide's title still asks for Urdu words, since learners read it.
- **How.**
  - `languageView` fills the button's words in the view, not in the course.
  - `translationGaps` gives each object the language it chooses.
  - `translationRows` marks such rows with `chooses`.

## Consequences

- Adding a language asks for no words on the English and Arabic buttons. The choice slide's title is then its only text to translate.
- A package never shows an empty language button.
- The letters check counts these names in the fonts of the language they name, as before (ADR 0055).
