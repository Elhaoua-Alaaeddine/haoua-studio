# What's new in the next version of Haoua Studio

Not released yet. At release, this file is renamed to the version's number (such as `0.8.10.md`), and its first lines say when it was released and which version it replaces.

## Custom fonts, like Storyline

- **Use any font.** A font menu in the text toolbar, in Course settings and next to each added language lists the course's fonts, then every font on your computer, then **Add a font file…** (.ttf, .otf, .ttc, .woff, .woff2). In the Arabic view, fonts without Arabic letters are listed apart, under "Missing Arabic letters", and the same for English and added languages.
- **For one piece of text, in one language.** Select words and pick a font in the text toolbar: only the language you are editing changes.
- **The course keeps its own copy.** Picking a font copies it into the course, every weight and style, so the course looks the same on a computer without it, in packages and in client copies.
- **Real bold and italic.** Bold and italic text use the font's own bold and italic; Haoua makes them only for a font without them. Variable fonts keep all their weights.
- **A client's brand font.** A client profile's font can come from your computer or a file, and goes into every client copy made with it.
- **Small packages.** A package carries only the fonts its slides use, and only the weights and styles its text needs: plain and bold text brings a font's regular and bold, not its italics. They go in as WOFF2 with their letters unchanged. Publish lists any letters a font can't show, as before.
- **Large fonts are named.** When the fonts you added make a package more than 5 MB larger, Publish says so, with each font's size. It doesn't stop you publishing.
- **Only pictures are called large pictures.** Before, Publish could call any file over 2 MB "a large picture", a recording or a video included.
- **Licences are yours to check.** Haoua doesn't check a font's licence.
- **Added languages:** the separate **Choose a font file…** button is now **Add a font file…** in the language's font menu. A font file chosen before stays until you remove it or pick another font.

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
- **Six languages fit on the language choice slide.** With English, Arabic, Urdu, Hindi, French and Chinese, the title's six lines don't fit above the buttons at their size, so they all get smaller by the same amount (down to 24 px). Nothing goes off the slide, and the title never overlaps the buttons, whichever language the learner starts in. If a title still doesn't fit, Publish says so.

## Good to know

- **Courses open, play and publish as before.** Packages with English and Arabic look the same.
- **Opened in 0.8.9,** a course whose choice slide title was split into lines shows only the shown language's line there.
- **Opened in 0.8.9,** a course with fonts of its own shows that text in the course fonts instead.
