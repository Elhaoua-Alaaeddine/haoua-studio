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
