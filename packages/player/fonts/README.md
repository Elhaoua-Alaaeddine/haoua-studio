# Course fonts

The three fonts the current courses use (decision 10), bundled into every published package and loaded from it, never from a CDN. `fonts.css` declares them; the packager copies this folder next to the player.

| Family | Files | Weights | Licence |
| --- | --- | --- | --- |
| Tajawal (Arabic) | Arabic and Latin subsets | 400, 500, 700 | SIL OFL 1.1, `tajawal/OFL.txt` |
| Raleway (Latin) | Latin and Latin Extended subsets, variable | 100 to 900, normal and italic | SIL OFL 1.1, `raleway/OFL.txt` |
| Montserrat (Latin) | Latin and Latin Extended subsets, variable | 100 to 900, normal and italic | SIL OFL 1.1, `montserrat/OFL.txt` |

Source: the woff2 subsets from Fontsource 5.3.0 (`@fontsource/tajawal`, `@fontsource-variable/raleway`, `@fontsource-variable/montserrat`), which repackage the Google Fonts releases. The licence texts come from the upstream `google/fonts` repository. To update, replace the files and keep the `unicode-range` values in `fonts.css` in step with Fontsource's.
