# 0055. Each language's name in its own font

Date: 2026-12-23
Status: Decided (user, 23 Dec 2026, after 0.8.9). Amends decision 80 and ADR 0054's letters check. Amended by ADR 0056: every slide's text, not only a choice slide's, falls back to the other offered languages' fonts, and `choiceSlideFont` is now `textFonts`.

## Context

ADR 0054 drew all of a slide's text in the fonts of the language shown. On a language choice slide that meant the button for Urdu, اردو, was drawn in Raleway in the English layout, and the system font drew its letters. The letters check skipped the whole slide to avoid warning about that.

The user (23 Dec 2026): instead of skipping the check there, make each language's button show its name in that language's own font (اردو in Nastaliq, العربية in the Arabic font), and do the same in the player bar's language menu. Then turn the check back on for choice slides, so that it passes for the right reason.

## Decision

- **Buttons.** An object that chooses a language when clicked draws its words in that language's fonts, the same list its own text uses (its font, then its layout's course font), and is marked with its language tag. This holds in every language the course is shown in, in the player, the preview and the editor's stage.
- **The rest of the slide** (my call, to make the check pass honestly). On a language choice slide, the other text is drawn in the shown language's fonts, then every other offered language's. The starter title, "Choose your language" with "اختر لغتك" below it in every language, then draws its Arabic line in Tajawal, not the system font. Other slides are unchanged: the shown language's fonts alone.
- **The player bar.** The two-language button names the other language, and the menu (three or more) names each one. Each name is drawn in its own fonts and line height (Nastaliq's 2.4).
- **The letters check** counts language choice slides again:
  - Each button's words, in every language the package offers, are checked against the fonts of the language that button chooses, and any warning is under that language.
  - The slide's other text is checked against the fonts that draw it there.
  - A one-language package skips its choice slide, as the player does, so that slide isn't counted.
- **How.**
  - `languageFonts`, `languageButtons`, `languageButtonFonts` and `choiceSlideFont` are in `course-format`.
  - `languageView` keeps the layouts' published fonts in `settings.layoutFonts`, so every language's fonts are known in any language's view. This is in memory only, never saved or published.

## Consequences

- The starter course's choice slide passes the letters check in every package, because each line is drawn in a font Haoua ships.
- A letter that a button's language's fonts lack is now caught. For example, an Urdu letter typed on the English button is listed under English.
- A package's choice slide can use more of its fonts at once. They are already in it, so it doesn't grow.
