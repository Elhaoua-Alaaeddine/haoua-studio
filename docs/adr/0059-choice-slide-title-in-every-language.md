# 0059. The language choice slide's title in every language

Date: 2026-12-23
Status: Decided (user, 23 Dec 2026). Amends decision 79 and ADR 0053's "never another language's words", and ADR 0057, which left the title as it was.

## Context

The language choice slide's title held both lines, "Choose your language" and "اختر لغتك", as English's words and again as Arabic's. After ADR 0057, the title was the only text an added language still asked for, and two gaps remained:

- **Hidden lines.** An Urdu line, once typed, showed only in the Urdu view. An Urdu speaker whom the LMS starts in English saw no Urdu line on the slide where they choose.
- **Listed twice.** Publish asked twice: for the Title box's Urdu words and for the slide's own Urdu title.

Two options were offered:

- **A.** Keep the title as translation work.
- **B.** Count it as filled.

The user (23 Dec 2026) chose neither. Learners see this slide before they've chosen, so it works like the buttons:

- one line per language in the package, each in its own font, the same in every view;
- each language supplies its own line;
- an added language's line counts as missing until it's typed: the slide is tagged UR, and Publish lists it once;
- until then the other lines still show;
- a client copy shows only its languages' lines;
- existing English and Arabic courses look the same as before.

## Decision

- **Text shown in every language.** A text box can be marked `everyLanguage`. It then shows, in every language, the lines of each language the package offers that has words there:
  - English and Arabic first, then the others in the package's order;
  - each line under its own language tag and direction, in its fonts and the line height they need (Nastaliq's taller lines), then the package's other fonts;
  - each language's lines are its own words in the box. Typing on the stage or in Translations changes the shown language's lines only.
- **The starter choice slide's title** is such a box: English's line and Arabic's line.
- **A title made before this.** When a language is added, any text box on a language choice slide (not a button) whose English and Arabic words both hold a Latin line and an Arabic line becomes such a box: English keeps its line and Arabic its own. Its looks are kept, so English and Arabic show the same two lines as before. Without an added language nothing changes, so existing English and Arabic courses are untouched.
- **Missing words.** An added language's line is missing until it's typed: the slide list tags the slide, the stage names the box, and Publish lists it once.
  - The slide's own title isn't asked for separately in an added language. Where the language has no slide title of its own, its line names the slide, in the player's menu too.
  - In Translations, the slide title's cell shows that line in grey and isn't marked missing.
- **The letters check** counts each line in its own language's fonts.
- **Room for the lines.** Adding a language, or changing its font, grows such a title upward to hold a line per language at the line height each needs, so the buttons below stay clear. It never shrinks.
- **Lines shrink when they can't fit** (user, 24 Dec 2026). When the lines don't fit even with the title grown to the slide's top (six languages in the starter's title: English, Arabic, Urdu, Hindi, French and Chinese need about 390 px of the 340 above its bottom edge), every line shrinks by the same factor, as layouts shrink text, but not below 24 px, a title's least size (decision 75). A size set for one language, or on some words, shrinks by the same factor. The bottom edge never moves, so the lines never reach the buttons. If they still don't fit at 24 px, Publish's check says the title doesn't fit, measured as the player draws it in each language. Tested with six languages, viewed in English and in Arabic, in the editor and in the player in Chromium, Firefox and WebKit: nothing goes off the slide, the lines fit the title's box and end above the buttons.
- **The course file.** The flag is a new optional field, with no schema version change. A course without it opens and plays as before. Release 0.8.9 ignores the field, so in that release a converted title shows only the shown language's line.

## Consequences

- Every learner sees a line in their language on the choice slide, whichever language the LMS starts them in.
- After adding a language, the choice slide asks for exactly one thing: the title's line in it.
- A package with three languages shows three lines, so its title box is taller than before.
- Courses with only English and Arabic look and publish as before.
