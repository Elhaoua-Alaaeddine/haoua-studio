# 0017. Scripts, segments and the script importer

Date: 2026-10-22
Status: Proposed (stage K, Phase 1.5; built on `docs/proposals/phase-1.5.md`, section K)

## Context

The team writes every course as a two-column English | Arabic Word script before building it. Stage K imports those scripts and keeps each slide's script in the course as segments: the units that recordings, captions (stage N) and the AI outline (stage O) point at. The proposal described the script as a field of each slide (`slide.script`). ADR 0003 says a migration must never add nested types another device may add too, and a slide field would have to be created on every existing slide.

## Decision

**Storage.**
- Two new top-level types: `segments` (a Y.Map by ID) and `segmentOrder` (one Y.Array of IDs for the whole course). Each segment names its slide; a slide's script is its segments in the course-wide order, after the usual order repair.
- Older courses need no change, and two devices can't collide. Schema 3 changes nothing in the data; the version stops older apps from editing a course that may have scripts.
- A segment holds:
  - `id`;
  - `slideId`;
  - `code`;
  - `kind` (`text`, `point`, `question`, `choice`, `option`, `outcome`);
  - `level` (1 for a point under a heading or a numbered point);
  - `paired`;
  - its text in each language, as rich text (one Y.XmlFragment per language, like a text box).
- Deleting a slide deletes its script in the same step. Duplicating a slide doesn't copy it, because codes name recordings.
- The undo manager tracks both new types.

**Codes.**
- `S04_03` is the slide's position when its first segment was made, then a number. Codes are made once and never renumbered automatically, like reporting IDs.
- A new segment takes the next number under the prefix its slide already uses.
- Codes are unique in the course and safe in file names (letters, digits, `_` and `-`, up to 32 characters).

**Unpaired slides.** When the two languages can't be split the same way, the slide keeps one segment holding its whole script in each language, marked `paired: false`, until the author pairs it. Replacing a slide's script is one step, and segments whose code stays keep their ID.

## Consequences

- course.json and the player don't change: the script is for authoring, recordings and captions.
- Reading a slide's script filters the course-wide order. That is fine at the size of our courses: hundreds of segments, not thousands.
- Stage N's clips and timings refer to segment IDs. A code is what people and file names see.
