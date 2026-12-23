# What's new in the next version of Haoua Studio

Not released yet. At release, this file is renamed to the version's number (such as `0.8.10.md`), and its first lines say when it was released and which version it replaces.

## Fonts

- **On any slide, letters a language's font lacks come from the package's other fonts.** First the course font for that language's layout, then the fonts of the package's other languages. An Arabic word on an English slide is drawn in the Arabic course font, not the computer's own font. Until now this held only on the language choice slide.
- **A package carries only the fonts of its languages.** An English-only client copy no longer carries the Arabic font, and an Arabic-only copy no longer carries the English one, so both are a little smaller.
- **The letters check follows the package.** Before publishing, Haoua lists only letters that no font in the package can show: "These letters in the English text aren't in Raleway or any other font this package carries…". An Arabic word on an English slide is fine in a package with Arabic. In an English-only copy, it is listed, so you can remove it or publish with Arabic.

## Added languages

- **The language choice buttons need no new words when you add a language.** The English and Arabic buttons show "English" and "العربية" in every language, the added one included, in the editor and the player. They no longer count as missing words for the added language. Its own button names it in every language, as before, so the slide's title is the only text left to translate.

## Good to know

- **Courses open, play and publish as before.** Packages with English and Arabic look the same.
- **An English-only package** shows its "This course has expired" message's Arabic line in the computer's own font, since the package has no Arabic font.
