# 0061. Files keep what a newer Haoua wrote; a profile's lost brand font is named

Date: 2026-12-24
Status: Decided (user, 24 Dec 2026). Amends decision 86 (custom fonts, ADR 0060).

## Context

`pnpm test:older` showed that 0.8.9 saves a client profile without the brand font 0.8.10 put in it. The font's name stays, but its faces and files are lost. Profiles live in a shared folder, so one author still on 0.8.9 removes the font for everyone.

The cause: 0.8.9 wrote back only the fields it knew. The course doesn't have this problem, because its Yjs document keeps what an older version doesn't read. Other files do: the client profile (its `kit.json` and the files in the kit), the project manifest, the snapshot index, the AI assistant settings and the recent projects list.

The user asked (24 Dec 2026):
- **Haoua warns** when a profile names a brand font it no longer carries. If this computer has the font, the warning offers "Pick it again", putting it back in one click; otherwise "Add a font file…".
- **Every file Haoua saves, besides the course, keeps the fields it doesn't know,** with a test for each, so a future update can't lose them again.

## Decision

- **Unknown fields are kept.** A file Haoua reads and saves again is saved as this version writes it, plus every field of the file as read that this version doesn't know:
  - **JSON written by the editor:** `keepUnknown` (`packages/schema/src/unknown-fields.ts`) is told the fields each file has, including nested objects and list items. List items are matched by a key, such as a font's family, a face's file or a detail's name. A field this version knows and left out stays out: that is the author's change.
    - **Client profiles' `kit.json`:** `PROFILE_FIELDS`. A language this version doesn't have, in a client's name or fonts, is kept too.
    - **The recent projects list:** an entry's fields are kept, and so are entries this version can't read.
  - **Files written by the Rust side:** `#[serde(flatten)] extra` on the project manifest (`.haoua`), the snapshot index (`compaction.json`) and its records, and the AI assistant settings (`ai-assistants.json`). A manifest keeps them when its schema version changes, when a `.haouapkg` opens as "Name (2)" and in a client copy. `device.json` is never written again once it can be read.
  - **Files inside a kit:** a kit saved over another keeps every entry outside `kit.json`, `logos/` and `fonts/`, and the logos of slots this version doesn't know, with their place in the logos map. Brand fonts the profile no longer names still go, as before.
- **A lost brand font is named** wherever a profile is used: Client profiles, Apply client profile and Make a copy for a client. A lost brand font is a family the profile's fonts name that is neither shipped with Haoua nor one of its brand fonts.
  - The warning reads: "{family} isn't in this profile any more: an older version of Haoua saved the profile without it."
  - **Pick it again** appears when this computer has the font, and **Add a font file…** when it doesn't. Either one copies the font into the profile, saves the profile and says so. A font file of another family takes the lost family's place.
  - Fonts are copied through the open project, so on the home screen the warning asks the author to open a course instead.
  - Client profiles' font menu shows the lost family by name, not the first font it lists.
- **The older-release test follows the release:** for 0.8.10 and later it expects the course's fonts drawn from their files and the profile's brand font kept.

## Consequences

- From 0.8.11 on, an older Haoua keeps what a newer one wrote in these files. 0.8.9 and 0.8.10 don't: a profile saved in 0.8.10 still loses what a later version adds to it.
- The course's own settings are a Yjs map. A setting this version rewrites whole (custom fonts, added languages) is written from what it read, so an unknown field nested in it would be lost. Not tested; to look at when the course format next changes.
- A copy of a font picked again stays in the open project's assets, unused by the course.
