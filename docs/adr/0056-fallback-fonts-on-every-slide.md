# 0056. Fallback fonts on every slide, from the fonts a package carries

Date: 2026-12-23
Status: Decided (user, 23 Dec 2026). Amends decisions 80 and 81, ADR 0054 and ADR 0055.

## Context

ADR 0055 drew the text of a language choice slide in the shown language's fonts, then every other offered language's, so that the starter title's Arabic line was drawn in Tajawal in English too. Every other slide kept the shown language's fonts alone (its own font, then its layout's course font). An Arabic word on an English content slide was therefore drawn in Raleway, which has no Arabic letters, so the computer's own font drew it, and the letters check warned about it even in a package that carries Tajawal.

Packages carried every course font (`settings.fonts`), whatever languages they offered, so an English-only copy carried Tajawal too.

The user (23 Dec 2026): fallback fonts, yes, but everywhere, not only on choice slides. On any slide, letters a language's font lacks come from the course font, then from the course's other language fonts. The letters check warns only when none of them has the letter. Run the check against the fonts each package actually carries, so an English-only client copy with an Arabic word on a slide still gets a warning.

## Decision

- **Every text** is drawn in:
  1. the shown language's own font;
  2. then its layout's course font;
  3. then the fonts of every other language the package offers (their own, then their layout's);
  4. then the system fonts.

  This covers the player, the preview, the stage and its text editors, and captions. A button that chooses a language still starts with that language's fonts (ADR 0055).
- **A package carries the fonts of the languages it offers and no others:**
  - each offered language's own font and its layout's course font;
  - without added languages, the course font of each of its base languages;
  - plus any font a run of text names.

  An English-only copy no longer carries Tajawal.
- **The letters check** uses the same list. A letter is listed only when none of the fonts the package carries has it. An Arabic word on an English slide therefore passes in a package with Arabic (or with Urdu, whose layout font is Tajawal), and is listed in an English-only copy.
- **The warning** says so: "These letters in the English text aren't in Raleway or any other font this package carries: … Publish with the language they come from, or choose a font file for English in Course settings › Languages and dialects."
- **How.** `textFonts(course, font)` in `course-format` (it was `choiceSlideFont`) builds the list from `settings.packageLanguages`, or else the course's languages and added languages. The packager's `used_families` follows the same rule.

## Consequences

- Text in a package with English and Arabic names both fonts. Browsers use the second only for letters the first lacks, so English text looks the same.
- The player's "course has expired" message still shows its Arabic line in an English-only package, now in the system font, since the package has no Arabic font.
- English-only and Arabic-only packages are one font family smaller.
- Tests that expected one font per text now expect the package's list. The order still checks that the shown language's font comes first.
