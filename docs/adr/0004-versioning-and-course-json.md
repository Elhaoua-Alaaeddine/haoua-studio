# 0004. Versioning, migrations and the course.json format

Date: 2026-10-15
Status: Decided

## Context

Two formats evolve separately: the Yjs document the editor edits, and the plain course.json the player reads inside every published package. Published courses live in LMSs for years, and projects sync between devices that may run different app versions. The player must stay small and must never depend on Yjs or TipTap.

## Decision

**Two version numbers.**

| Number | Where | Bumped when | Reader of a newer one |
| --- | --- | --- | --- |
| `schemaVersion` | `meta` in the Yjs doc, and the `.haoua` manifest | Existing data must be transformed | The editor refuses: "This course was saved by a newer version of Haoua Studio. Update Haoua Studio to open it." |
| `formatVersion` | course.json | course.json changes in a way an older player can't ignore | The player refuses to play it (`canPlay`) |

Adding an optional field bumps neither number: readers fill in defaults and ignore unknown fields.

**Migrations.**
- Each schema change ships with a `Migration` (`to`, `description`, `migrate`) and a test.
- `migrateDoc` runs the missing steps in order, in one transaction with `MIGRATION_ORIGIN`, so a migration is never on anyone's undo stack. A gap in the chain stops before changing anything.
- Two devices can migrate the same course before syncing, so a migration must converge: set map keys to values computed from existing data, never append to arrays, and never create a nested type another device may create too. A new collection becomes a new top-level type, since those are shared by name.
- After a migration the `.haoua` manifest's `schemaVersion` is rewritten. That is one of the two moments the manifest is written, which keeps it single-writer.
- A device running an older app that receives updates with a higher `schemaVersion` stops editing and asks the user to update. Loading and sync enforce this.

**course.json.** `toCourseJson(doc)` turns the document into the types in `@haoua/course-format`:
- Collections become arrays in display order, after the order repair from ADR 0003.
- Entity IDs are kept. Triggers, resume data and LMS interactions refer to them.
- Short localized strings become `{en, ar}`.
- Geometry and media keep their per-language overrides. The player resolves them when the language changes, so switching language needs no second file.
- Rich text becomes a small AST. Node names follow TipTap (`paragraph`, `bulletList`, `orderedList`), so the mapping is one to one:
  - Paragraphs carry a logical `align` (`start`, `center`, `end`, `justify`) and an optional `dir`.
  - Runs carry `bold`, `italic`, `underline`, `color`, `size` (px) and `font` marks.
  - Variable references and line breaks are inline nodes.
  - Unknown nodes from a newer editor are dropped, not fatal.
- The question's `prompt` is the plain text of its prompt object, used for the LMS interaction description.
- Only referenced assets are listed. Built-in variables keep their `builtin.*` IDs.
- Publish settings (standard, reporting) stay in the project and go to the packager, not into course.json.

## Consequences

- The editor's Yjs model can be reshaped freely as long as `toCourseJson` keeps producing the same course.json. Golden-file tests guard exactly that.
- Logical alignment means the TipTap TextAlign extension is configured with `start`, `center`, `end` and `justify`, not `left` and `right`. Physical values from pasted content read as no alignment.
- Rich text in Yjs is stored the way y-prosemirror stores TipTap content. If TipTap's binding stores it differently, the C3 round-trip tests fail first, and only `rich-text.ts` changes.
