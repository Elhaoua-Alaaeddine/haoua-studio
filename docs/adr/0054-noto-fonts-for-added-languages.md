# 0054. Noto fonts for added languages

Date: 2026-12-23
Status: Decided (user, 23 Dec 2026, stage AP, 0.8.9). Amends decision 10 and ADR 0053's "no fonts added". Amended by ADR 0056: text falls back to every offered language's fonts, and a package carries only its languages' fonts.

## Context

Stage AO (ADR 0053) let a course add full languages, such as Urdu or Hindi, but added no fonts. Each added language was drawn in its layout's course font (Tajawal or Raleway) unless the author set a font file. Tajawal lacks Urdu letters such as ٹ and ڈ. Raleway has no Devanagari, Bengali, Thai or other scripts, so learners saw whatever their system font drew, or empty boxes.

The user's answer (23 Dec 2026):

- Add the regular and bold weights of every font in the stage AO list except Korean, Japanese and Chinese. An author can still set a font file for those.
- Take them from the official Noto releases, pinned by checksum like FFmpeg.
- Include the OFL text with them, in the app and in every package that carries one.
- Urdu uses Noto Nastaliq Urdu by default, with Noto Sans Arabic as the plain choice.
- Give Nastaliq text enough line height.

## Decision

- **Which fonts.** There are 16 families, 400 and 700 each: Noto Nastaliq Urdu, Noto Sans Arabic, Devanagari, Bengali, Malayalam, Tamil, Telugu, Kannada, Gujarati, Gurmukhi, Sinhala, Thai, Myanmar, Ethiopic and Hebrew, plus Noto Sans for Latin, Greek and Cyrillic (Russian, Kazakh, Vietnamese).
- **Where they come from.**
  - `scripts/fetch-noto.mjs` downloads each family's release zip from `github.com/notofonts` into `vendor/noto/`, which git ignores.
  - It checks the zip, the licence text and each OTF against `scripts/noto/noto.json` before writing anything. The OTFs are checked by their SHA-256 and by a digest of their tables.
  - The unhinted OTFs are CFF, so they convert to WOFF2 with the null transform: the same tables, compressed with Brotli and nothing else changed (`scripts/noto/woff2.mjs`, no new dependency).
  - The WOFF2 files, each folder's `OFL.txt` and the `@font-face` rules in `fonts.css` are committed.
  - A test reads every committed file back and checks its tables against the pin.
  - The third-party notices name each release, with its zip's URL and checksum.
- **Choosing one.**
  - Adding a language suggests a font by its script: Nastaliq for Urdu, Noto Sans Arabic for Persian, Pashto and Kurdish, and Noto Sans for Cyrillic and Vietnamese.
  - Latin languages (French, Tagalog…) keep their layout's course font.
  - Chinese, Japanese and Korean have no suggestion.
  - Course settings › Languages and dialects shows a **Font** choice for each language: the Noto fonts for its script, or the course font for its layout.
  - A font file of the author's still comes first.
- **Drawing.**
  - A language's text uses its font, then its layout's course font, then the system font: `"Noto Sans Bengali", Raleway, "Segoe UI", Tahoma, sans-serif`.
  - Most script fonts have no Latin letters, and some (Bengali, Thai, Hebrew, Myanmar, Ethiopic, Gujarati) have no digits or commas. Those come from the course font.
  - The check before publishing counts both fonts' letters.
  - Text in Noto Nastaliq Urdu gets a line height of 2.4: its letters stand 2.43 em tall. Noto Sans Myanmar gets 1.6.
  - This applies on the stage, in the player, in captions and in tables.
- **Packages.** A package carries only the fonts its course uses, now including each offered language's font, each with its `OFL.txt` (as decision 10 already does). The app bundles them all for the editor and preview.
- **The letters check** no longer counts a language choice slide. It names each language in its own script on purpose ("العربية" in the English layout), which every course with that slide got warned about in stage AO. Amended by ADR 0055 (23 Dec 2026): each button now names its language in that language's own font, and the check counts the slide again.

## Consequences

- The repository grows by 1.62 MB of fonts. The largest are Noto Sans (346 KB) and Nastaliq (165 KB). The installer grows by 3.2 MB, to 11 MB, because the editor’s stage (through `fonts.css`) and its preview (the app’s resources) each carry the fonts, as they already did for the course fonts.
- A package with Urdu in Nastaliq grows by 165 KB, and a package without added languages is unchanged.
- Existing courses are unchanged. An added language saved before stage AP has no font chosen, and keeps its layout's course font until the author chooses one.
- Updating a font means changing its release in `noto.json`, then running `node scripts/fetch-noto.mjs --pin` and reviewing the new checksums.
- Korean, Japanese and Chinese still need a font file of the author's. Their fonts are 5 to 20 MB each.
