# 0060. Custom fonts, like Storyline

Date: 2026-12-24
Status: Decided (user, 24 Dec 2026). Amends decision 10 (fonts) and ADR 0053's font files.

## Context

Until now a course could use only the fonts Haoua ships:
- nine course fonts;
- Noto fonts for added languages.

An added language could also have a font file of its own. Authors coming from Storyline expect to pick any font on their computer, or a brand font a client sends, for the whole course or for one piece of text.

The user asked (24 Dec 2026):
- **A font menu** in the text toolbar and in Course settings. It lists the course's fonts, then every font installed on this computer, then "Add a font file…". In each language's view, fonts that lack that language's letters are listed apart.
- **Where fonts apply:** per language, per client profile (a brand font for its client copies), and per text for the language being edited.
- **Bold and italic** use the family's own files, and are faked only when the family has none. Collections (.ttc) and variable fonts work, or get a plain "not supported" message.
- **The course keeps its own copy,** so it looks the same on a computer without the font, and in exports and client copies.
- **Packages carry only the fonts their slides use,** converted to WOFF2 without changing the letters.
- **The letters check covers custom fonts.**
- **A library needs approval first.** The user approved `brotli` (24 Dec).
- **Licences:** the user chose to allow any font, with no licence checks or reminders. The author answers for a font's licence.

## Decision

- **Fonts are read with our own code.** `crates/packager/src/font_file.rs` reads TrueType and OpenType files (.ttf, .otf), collections (.ttc, .otc) and WOFF2 files. For each face it reads:
  - its family and style (the `name` table, typographic names first; a narrow or wide face, such as Arial Narrow, keeps its older family name and is a family of its own, since text has no width to choose);
  - its weight, and whether it is italic (`OS/2`, else `head`);
  - a variable font's weight range (`fvar`);
  - its letters (`cmap` format 12, else 4).

  To list a computer's fonts, it reads only those tables, not the whole file.
- **Each face is kept as WOFF2, letters unchanged.** Every table is written as it is (the WOFF2 null transform), compressed with Brotli at quality 11 (9 for fonts over 2 MB). This is about 1.5 seconds a megabyte. A family's faces are written in parallel.
  - A WOFF2 file is kept as it is.
  - A WOFF file is unpacked in the editor's window, which has zlib, then read as the font it packs.
  - A WOFF2 collection is refused with "Haoua doesn't support WOFF2 font collections."
- **`brotli` 9.0 is the only new dependency.** It is BSD-3-Clause AND MIT. It was already in the tree through Tauri and is used only by the packager, never by the player. There is no zlib or font library.
- **This computer's fonts** come from Windows' font folder and the user's (`%LOCALAPPDATA%\Microsoft\Windows\Fonts`). They are read once and read again only when a file changes. They are grouped by family, each with the languages whose letters its regular face lacks.
- **The course keeps `settings.customFonts`:** each family with its faces. Each face has:
  - a WOFF2 asset;
  - a weight, or a variable font's range;
  - whether it is italic.

  It is an optional field: no schema change, and courses without one export as before.
  - Picking an installed font or a font file copies every face of the family into the project and adds the family.
  - Picking the same family again replaces its faces.
  - A family that has the name of a font Haoua ships is renamed "Lato (own copy)", so it is never confused with Haoua's.
- **Real bold and italic.** The player, preview and stage load an `@font-face` rule for each face, with its weight (a variable font's range) and style. The browser picks the family's own bold or italic, and fakes one only where the family has none.
- **Where a font applies:**
  - **Per language,** in Course settings (Text) and in Languages and dialects. Picking a font there replaces an older course's font file for that language.
  - **Per text,** in the text toolbar. It is a mark on the selected words in the language being edited, so the other languages keep their font. Letters a text's own font lacks come from the fonts of the text around it.
  - **Per client profile.** The brand font's faces are saved in the `.haouakit` under `fonts/`, the way logos are. Applying the profile, and so making a client copy, copies them into the course.
- **The font menu** is a native list, so typing a font's first letters finds it. It has these groups, in order:
  1. The course's fonts: an added language's Noto fonts first, then the fonts Haoua ships, then the course's own.
  2. This computer's fonts that aren't the course's yet.
  3. "Missing {language} letters": the course's and the computer's fonts that lack some of that language's letters. These are English's or Arabic's alphabet, or every letter an added language's text and name use.
  4. "Add a font file…".

  The menu shows each font in itself.
- **Packages carry only the custom fonts their text uses:**
  - the fonts of the languages offered and of their labels;
  - every text's own font.

  This is the packager's rule for the fonts Haoua ships. Other fonts' files stay out of the package.
- **And only the faces it is drawn in** (user, 24 Dec 2026), not every face of the family. For each style the text uses, the package keeps the face a browser would choose by CSS Fonts' matching rules (`matchFace`), so the browser never needs a face that was left out:
  - A font that draws a whole language is drawn at 400, 600 and 700: its text, and the player's bar, menu, dialogs and table headers. Italic faces go in only when some text is italic.
  - A font set on some words is drawn in those words' styles, and bold too in a table, whose header cells are bold.

  A family with Regular, Bold, Italic and Bold Italic used for plain and bold text ships two faces, not four.
- **Large fonts are named before publishing** (user, 24 Dec 2026). When the author's fonts (custom fonts and font files) add more than 5 MB to a package, a Chinese system font say, the check before publishing lists each with its size, largest first. It is a warning: Publish still works. Haoua's own fonts are small and not counted. The large-picture warning now covers pictures only, so a font, a recording or a video is never called a large picture.
- **The letters check reads custom fonts** from their files, through the regular face. Letters a language's custom font lacks are listed, as for any font.
- **No licence checks.** Any font may be used; the author answers for its licence (user, 24 Dec 2026).

## Consequences

- A course looks the same on any computer and in every package, whatever fonts it uses.
- Fonts make projects bigger (a Latin family of four faces is about 2 MB). Packages carry only the fonts and faces their text uses, and say when fonts make them large.
- An older Haoua ignores `customFonts` (corrected 24 Dec 2026, after `pnpm test:older` with 0.8.9):
  - It opens, edits and saves such a course, and keeps its fonts and font choices.
  - It draws that text in the computer's font (Segoe UI), not the course fonts, and words in a font the computer has (Arial) in that font.
  - It saves a client profile without its brand font: the name stays, the faces and files are lost.
- Older courses' font files for added languages keep working, shown with a Remove button until another font is picked.
- Fonts installed while Haoua is open appear the next time a font menu opens.
- Picking a large font takes a few seconds, while its faces are written as WOFF2. The menu shows "Copying … into the course…".
