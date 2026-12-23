# Course fonts

The fonts the current courses use (decision 10; Cairo, IBM Plex Sans Arabic, IBM Plex Sans, Open Sans, Lato and Titillium Web added at the user's request, 29 Oct 2026). Packages load them from themselves, never from a CDN. `fonts.css` declares them all; the editor and the preview load every one, and the packager ships only the families a course uses (its two language fonts and any font marks), with their rules from `fonts.css` and their licences.

| Family | Files | Weights | Licence |
| --- | --- | --- | --- |
| Tajawal (Arabic) | Arabic and Latin subsets | 400, 500, 700 | SIL OFL 1.1, `tajawal/OFL.txt` |
| Raleway (Latin) | Latin and Latin Extended subsets, variable | 100 to 900, normal and italic | SIL OFL 1.1, `raleway/OFL.txt` |
| Montserrat (Latin) | Latin and Latin Extended subsets, variable | 100 to 900, normal and italic | SIL OFL 1.1, `montserrat/OFL.txt` |
| Cairo (Arabic) | Arabic, Latin and Latin Extended subsets, variable | 200 to 1000 | SIL OFL 1.1, `cairo/OFL.txt` |
| IBM Plex Sans Arabic (Arabic) | Arabic, Latin and Latin Extended subsets | 400, 500, 700 | SIL OFL 1.1, `ibm-plex-sans-arabic/OFL.txt` |
| IBM Plex Sans (Latin) | Latin and Latin Extended subsets, variable | 100 to 700, normal and italic | SIL OFL 1.1, `ibm-plex-sans/OFL.txt` |
| Open Sans (Latin) | Latin and Latin Extended subsets, variable | 300 to 800, normal and italic | SIL OFL 1.1, `open-sans/OFL.txt` |
| Lato (Latin) | Latin and Latin Extended subsets | 400, 700, normal and italic | SIL OFL 1.1, `lato/OFL.txt` |
| Titillium Web (Latin) | Latin and Latin Extended subsets | 400, 700, normal and italic | SIL OFL 1.1, `titillium-web/OFL.txt` |

Source: the woff2 subsets from Fontsource 5.3.0 (`@fontsource/tajawal`, `@fontsource-variable/raleway`, `@fontsource-variable/montserrat`, `@fontsource-variable/cairo`, `@fontsource/ibm-plex-sans-arabic`, `@fontsource-variable/ibm-plex-sans`, `@fontsource-variable/open-sans`, `@fontsource/lato`, `@fontsource/titillium-web`), which repackage the Google Fonts releases. The licence texts come from the upstream `google/fonts` repository. To update, replace the files and keep the `unicode-range` values in `fonts.css` in step with Fontsource's.

## Noto fonts for added languages (stage AP, ADR 0054)

Approved by the user on 23 Dec 2026. Each is the official notofonts release, regular (400) and bold (700), converted unchanged from its unhinted OTF to WOFF2 by `scripts/fetch-noto.mjs`, which checks every file against `scripts/noto/noto.json`. Each is one file per weight, with no unicode-range. A language's text is drawn in its font, then its layout's course font, for the Latin letters, digits and punctuation most of them lack.

| Family | For | Release | Size (both weights) | Licence |
| --- | --- | --- | --- | --- |
| Noto Nastaliq Urdu | Urdu (Nastaliq) | NotoNastaliqUrdu-v4.000 | 161 KB | SIL OFL 1.1, `noto-nastaliq-urdu/OFL.txt` |
| Noto Sans Arabic | Urdu (plain), Persian, Pashto, Kurdish… | NotoSansArabic-v2.013 | 113 KB | SIL OFL 1.1, `noto-sans-arabic/OFL.txt` |
| Noto Sans Devanagari | Hindi, Marathi, Nepali | NotoSansDevanagari-v2.007 | 122 KB | SIL OFL 1.1, `noto-sans-devanagari/OFL.txt` |
| Noto Sans Bengali | Bengali | NotoSansBengali-v3.011 | 93 KB | SIL OFL 1.1, `noto-sans-bengali/OFL.txt` |
| Noto Sans Malayalam | Malayalam | NotoSansMalayalam-v2.104 | 60 KB | SIL OFL 1.1, `noto-sans-malayalam/OFL.txt` |
| Noto Sans Tamil | Tamil | NotoSansTamil-v2.004 | 38 KB | SIL OFL 1.1, `noto-sans-tamil/OFL.txt` |
| Noto Sans Telugu | Telugu | NotoSansTelugu-v2.005 | 106 KB | SIL OFL 1.1, `noto-sans-telugu/OFL.txt` |
| Noto Sans Kannada | Kannada | NotoSansKannada-v2.006 | 80 KB | SIL OFL 1.1, `noto-sans-kannada/OFL.txt` |
| Noto Sans Gujarati | Gujarati | NotoSansGujarati-v2.106 | 86 KB | SIL OFL 1.1, `noto-sans-gujarati/OFL.txt` |
| Noto Sans Gurmukhi | Punjabi | NotoSansGurmukhi-v2.004 | 33 KB | SIL OFL 1.1, `noto-sans-gurmukhi/OFL.txt` |
| Noto Sans Sinhala | Sinhala | NotoSansSinhala-v3.000 | 65 KB | SIL OFL 1.1, `noto-sans-sinhala/OFL.txt` |
| Noto Sans Thai | Thai | NotoSansThai-v2.002 | 20 KB | SIL OFL 1.1, `noto-sans-thai/OFL.txt` |
| Noto Sans Myanmar | Burmese | NotoSansMyanmar-v2.107 | 108 KB | SIL OFL 1.1, `noto-sans-myanmar/OFL.txt` |
| Noto Sans Ethiopic | Amharic, Tigrinya | NotoSansEthiopic-v2.102 | 145 KB | SIL OFL 1.1, `noto-sans-ethiopic/OFL.txt` |
| Noto Sans Hebrew | Hebrew | NotoSansHebrew-v3.001 | 15 KB | SIL OFL 1.1, `noto-sans-hebrew/OFL.txt` |
| Noto Sans | Russian, Kazakh, Greek, Vietnamese | NotoSans-v2.015 | 338 KB | SIL OFL 1.1, `noto-sans/OFL.txt` |

In all 1.62 MB. Korean, Japanese and Chinese have none (each is 5 to 20 MB): an author sets a font file for them. To update a family, change its release in `noto.json`, run `node scripts/fetch-noto.mjs --pin`, review the new checksums, then `node scripts/font-coverage.mjs`.
