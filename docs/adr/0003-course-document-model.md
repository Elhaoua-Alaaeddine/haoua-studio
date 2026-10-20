# 0003. Course document model in Yjs

Date: 2026-10-15
Status: Decided

## Context

The course is a Yjs document from day one, so a second author or device can merge later without a rewrite. Phase 1 is single-user, but nothing in it may block collaboration. One course holds English and Arabic together, and a translator and an author may work on the same slide at once. Media often differs by language: screenshots with English text need an Arabic counterpart, and audio and captions are per language by nature.

## Decision

**Shape.** Top-level types: `meta`, `settings`, `assets`, `variables` with `variableOrder`, and `slides` with `slideOrder`. Top-level types are identified by name, so two devices that both touch `slides` before syncing share one map.

```
slide:    id, kind, title, durationMs, base (layer), layers (map), layerOrder, question?, result?
layer:    id, name, objects (map), objectOrder (back to front), triggers (map), triggerOrder
object:   id, type, name, geometry, altText, decorative, tabOrder, timeline, animations,
          hiddenAtStart, plus per type: style, content, textDirection, shape, media, fit, crop
question: reportingId, type, promptObjectId, choices (map), choiceOrder, correctChoiceId,
          shuffle, points, feedback, autoLabel (true until the ID gets its label, ADR 0011)
```

**Identity.** Every entity has a random 12-character ID (`[0-9A-Za-z]`, about 71 bits, from Web Crypto). Collections are a Y.Map keyed by ID next to a Y.Array of IDs for order. Position in an array never identifies anything.

**Order repair.** Concurrent edits can leave an order array with duplicates (two devices move the same slide), stale IDs (a move races a delete) or missing IDs. Reading repairs it identically on every device:
- unknown IDs are skipped
- the first occurrence wins
- entities missing from the order are appended, sorted by ID

Moves delete and insert only the moved ID, never rewrite the array.

**Per-language content.**

| What | Stored as | Merge behavior |
| --- | --- | --- |
| Rich text | `content.en` and `content.ar`, one Y.XmlFragment each | Character-level merge per language |
| Short strings (titles, alt text, choice text, player labels) | One Y.Map per field, keyed by language | An English and an Arabic edit to the same field both survive |
| Geometry | `{base, en?, ar?}`; overrides are partial rects that fall back to `base` | Per language |
| Media references | `{base, en?, ar?}` asset keys; a language variant falls back to `base` | Per language |
| Text direction override | Y.Map keyed by language | Per language |

**Media variants.** These apply to every media reference: images now; audio, video and captions in Phase 3, which must reuse the same `MediaRef` shape and `resolveMedia` rule rather than adding their own. `base` may be `null` when only language variants exist. The pre-publish check lists objects that have an English variant but no Arabic one. An author who made a language-specific English version almost certainly needs an Arabic one, and the Arabic learner would otherwise silently get the shared file.

**Atomic values.** Small plain values (a rect, a style, a timeline range, a trigger's event, conditions and actions) are stored whole. Concurrent edits to the same one keep the last write. That is acceptable for things one person edits at a time. Values are copied on write, because Yjs keeps JSON values by reference.

**Origins and undo.** Local edits use `LOCAL_ORIGIN`, the only origin the undo manager tracks. Loading, merging other devices' updates and migrations use their own origins, so they never land on the user's undo stack.

**Defaults that match Storyline.**
- New slides get their kind's default trigger:
  - content: "When the user clicks Next, jump to next slide"
  - question: "When the user clicks Submit, submit answer"
  - result: "When the timeline starts, submit results"
- Questions get ASCII reporting IDs `Q01`, `Q02`, … (one more than the highest in use), choices `Q01_A`, `Q01_B`, …
- True/false choices report `true` and `false`, as SCORM requires.

**Built-in variables** use IDs with a dot (`builtin.score`), which generated IDs can never contain.

## Consequences

- Nested types (a slide's layers, an object's content) are created only by the device that creates the entity, so they never collide. Migrations that add nested types must be written to converge when two devices migrate at once (ADR 0004 covers versioning and migrations).
- Two devices creating questions at the same time can both pick `Q03`. The pre-publish check must flag duplicate reporting IDs. The author fixes them with one click.
- Deleting a slide while another device edits it drops those edits. That's acceptable for Phase 1 and visible in the version history later.
- Phase 3 media work starts from `MediaRef` and `resolveMedia` in `@haoua/course-format`.
