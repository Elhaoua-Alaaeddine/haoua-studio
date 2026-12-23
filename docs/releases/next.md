# What's new in the next version of Haoua Studio

Not released yet. At release, this file is renamed to the version's number (such as `0.8.10.md`), and its first lines say when it was released and which version it replaces.

## Fonts

- **On any slide, letters a language's font lacks come from the package's other fonts.** First the course font for that language's layout, then the fonts of the package's other languages. An Arabic word on an English slide is drawn in the Arabic course font, not the computer's own font. Until now this held only on the language choice slide.
- **A package carries only the fonts of its languages.** An English-only client copy no longer carries the Arabic font, and an Arabic-only copy no longer carries the English one, so both are a little smaller.
- **The letters check follows the package.** Before publishing, Haoua lists only letters that no font in the package can show: "These letters in the English text aren't in Raleway or any other font this package carries…". An Arabic word on an English slide is fine in a package with Arabic. In an English-only copy, it is listed, so you can remove it or publish with Arabic.

## Player messages

- **Messages come in the languages of the package's labels.** An English-only copy says the course has expired, or can't start, in English only. A package with Urdu in Arabic labels says it in Arabic. Packages in English and Arabic show both lines, as before.
- **A package carries the fonts its labels need.** A Hindi or French package with Arabic labels carries the Arabic course font, so its labels are never drawn in the computer's own font.

## Added languages

- **The language choice buttons need no new words when you add a language.** The English and Arabic buttons show "English" and "العربية" in every language, the added one included, in the editor and the player. They no longer count as missing words for the added language. Its own button names it in every language, as before.
- **The language choice slide's title shows a line in every language.** Learners read it before they choose, so it shows "Choose your language", "اختر لغتك" and the added language's line, one under another, each in its own font, whichever language the learner starts in. The added language's line is the slide's only missing text, listed once before publishing, and the other lines show until you type it. A client copy shows only its languages' lines. A title made before is split into a line per language when you add a language, and grows upward to fit; courses in English and Arabic look as before.

## Good to know

- **Courses open, play and publish as before.** Packages with English and Arabic look the same.
- **Opened in 0.8.9,** a course whose choice slide title was split into lines shows only the shown language's line there.
