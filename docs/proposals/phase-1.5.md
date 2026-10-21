# Proposal: Phase 1.5, the competitive core

Date: 2026-10-21
Status: Draft for the user's review. Nothing here is built yet.

Phase 1.5 comes after the milestone 1 sign-off and before the rest of Phase 2. It adds what makes Haoua faster than Storyline for the way the team works: many similar courses for many clients, written as bilingual scripts, voiced elsewhere, increasingly drafted with AI. The checklist items are in `docs/CHECKLIST.md` (Phase 1.5). This proposal covers:
- the order of the work;
- the schema changes;
- new dependencies;
- risks;
- rough effort.

Two ADR drafts go with it: [0015 brand kits and colour roles](../adr/0015-brand-kits-and-colour-roles.md) and [0016 the course-outline format](../adr/0016-course-outline-format.md).

## 1. Order of the work

Each stage is a lettered section of `docs/PLAN.md`, continuing after stage I. Each one is useful on its own, and later stages build on earlier ones.

| Stage | What | Needs | Why here |
| --- | --- | --- | --- |
| **J** | Colour roles, brand kits, company details, "Make a copy for a client" | — | Every later stage draws with colour roles. Rebranding is the quickest saving on its own |
| **K** | Segments and the script importer, with the writing convention | — | Segments are what voiceovers, captions and the outline point at. Importing scripts saves the most typing |
| **L** | Animation engine (fade, fly, float), presets, named layouts | J (colours) | Layouts and presets are the words the outline and the AI will use |
| **M** | Icons (Phosphor), icon motion, the first animated illustrations | J, L | Icons are recoloured by roles and animated by presets |
| **N** | Audio playback, recording list, recording import, clip-tied timing, captions | K, L | Bullets enter on their clip's start; captions come from segment text |
| **O** | Outline format, verbatim check, review screen, generated AI guide | J to N | The outline can only name layouts, presets, icons, roles and segments once they exist |
| **P** | (Later) MCP server bundled with Haoua | O | Uses the same validation and building as the outline import |

Stages J and K don't depend on each other. If the script importer matters more to the team right now, K can go first.

The user's working rules stay as they are: one stage per run, a summary and a stop at the end of each stage, and a usability script at the end of the phase.

## 2. What each stage builds

### J. Brand kits and colour roles (ADR 0015 draft)

- **Colour roles.** Anywhere the course has a colour (text, a word in a text, shape fill and border, button, icon, the player's accent), it can hold a role instead of a fixed colour: `primary`, `secondary`, `accent` or `textAccent`, optionally lighter or darker (a tint from −100 to +100). The editor's colour pickers show the roles first, then fixed colours.
- **Brand kit.** A file (`.haouakit`, a zip of `kit.json` and logo files), saved in a Brand kits folder. The folder can be a shared OneDrive or SharePoint folder, so the whole team uses the same kits. It holds:
  - the kit's name and the client's name;
  - the colours for the four roles;
  - the client logo and our logo, each with an optional Arabic version;
  - optional fonts per language (OFL only: they ship inside the course);
  - optional company details to fill in (see below).
- **In the course.** A course keeps a copy of the kit it uses, so a project opens anywhere without the kit file. Logo boxes on slides show a logo *slot* (client or ours) instead of a picture, so applying a kit swaps them.
- **Applying a kit.** Choose a kit and see the current slide and the slide thumbnails in it before applying. Applying is one undo step and touches only the kit. Text and layout don't change.
- **Company details.** Bilingual text variables, a value in each language, listed in a Company details panel and inserted into text like any variable: client name, policy names, IT support email and so on. An email or link stays one left-to-right unit in Arabic, as today.
- **Make a copy for a client.** One dialog: a name and folder, the kit, then the company details the kit doesn't fill. It makes a new project (a copy with new IDs, as `.haouapkg` import does) and opens it. Publishing stays the usual one click.
- **Migration.** Existing courses keep their fixed colours. A schema migration turns colours that equal the starter's and the sample's own defaults into roles, and leaves every other colour as it is. The starter templates and the sample course are rebuilt with roles. A new pre-publish *warning* lists fixed colours that bypass the kit, with a Fix link.
- **Player.** The player doesn't change. course.json carries finished colours, because `toCourseJson` resolves roles and logo slots when it exports. So the player stays as small as it is, and SCORM packages look the same as today.

### K. Segments and the script importer

- **Segments.** Each slide gets a script: an ordered list of segments, each in English and Arabic. A segment is a bullet (with the paragraphs under it), a paragraph, a question, a scenario option or an outcome.
  - Each segment has a stable random ID and a short code such as `S04_03`, made once at import and never renumbered automatically, just like reporting IDs. Recordings and file names keep working when slides move.
  - The script shows in a new Script tab beside the slide. It is not on-screen text: what learners read on the slide is chosen from it (by hand, or by an AI in stage O).
- **Reading .docx.** The `zip` and `quick-xml` crates we already have read the Word XML: paragraphs, runs, list numbering, colours, highlights, tables. No new dependency. Rust returns the document as plain JSON; the import rules are TypeScript, tested with synthetic scripts.
- **What today's scripts look like.** From the sample's structure only; nothing from it is kept or committed:
  - One table, header row English | Arabic. Then pairs of rows: a slide header row ("Slide 3: …" | "الشريحة 3: …"), then its content row.
  - **Slide numbers can't be trusted.** They disagree between the languages, and some Arabic headers have none, so slides are paired by row order.
  - **Bullets vary.** They are sometimes Word lists and sometimes typed "•" or "1.", and differently in each language.
  - **Headings and bodies are split differently.** English often puts a bullet's heading and body in one paragraph (the heading in bold), while Arabic puts the heading in a list item and the body in the paragraphs below. So a segment is "a list item and the paragraphs under it".
  - **Quizzes.** A question, choices lettered A./B. (Arabic أ-/ب-), then "Correct Answer: X" in English, while Arabic marks the right choice in green. Question headers vary ("Question 1", "Q2", "س 2").
  - **Results.** The results row holds "Passing Score: N%".
  - **Scenarios.** The English marks parts by highlight colour (scene, on-screen text, narration, option headers) with labels such as "Narration:", while the Arabic uses only the option highlight and "الراوي:".
- **Deterministic import, no AI:**
  - slides and titles, paired by row;
  - each slide's script split into segments;
  - questions with choices, the right answer (from "Correct Answer" in English and the green choice in Arabic, cross-checked) and the pass mark from the results row;
  - scenarios as a slide with an option button and an outcome layer per option.
- **Segment pairing.** When a slide has as many English as Arabic segments, they pair in order. When the counts differ (Arabic merges, splits or drops lines), the slide keeps its whole script as one segment per language and is listed for pairing by hand, in a two-column pairing view. Nothing is guessed.
- **Import report.** What was imported, and what needs attention. Unrecognised rows, a right answer that disagrees between the languages, and unpaired segments each have a Go to link.
- **The writing convention** (proposal, for the writers): a short marker at the start of a line, the same ASCII marker in both columns, so Arabic writers type it too.

  | Marker | Means |
  | --- | --- |
  | `[SLIDE] Title` | A new slide and its title (in the header row) |
  | `[SCREEN]` | On-screen text (the lines after it) |
  | `[VO]` | Narration (the lines after it) |
  | `[Q]`, `[A]`, `[B]`… , `[CORRECT] B` | A question, its choices, the right one |
  | `[SCENARIO]`, `[OPTION A]`, `[OUTCOME A]` | A scenario, its options, what each leads to |
  | `[PASS] 80%` | The pass mark |

  Markers survive copy and paste, need no colours, and read the same in both languages. A Word template (`.dotx`) with the table ready to fill goes with it. Scripts that use the markers import strictly; older scripts import with the rules above and a longer report.

### L. Animations and layouts

- **Engine.** The Web Animations API in the player, so no dependency. Each object's `animations` list (already in the schema, empty) gets entrances and exits: fade, fly and float.
  - Directions are logical: "from the start side" is from the left in English and from the right in Arabic. Up and down stay as they are.
  - With `prefers-reduced-motion`, everything appears without movement.
- **Presets.** Named recipes, for example "points appear one by one": a text box's paragraphs or list items enter one after another. In stage N each point waits for its own clip.
- **Layouts.** A named layout is a set of named slots in 1280×720, such as "title with three points and an illustration": title, points, illustration. It also says how the slots mirror for Arabic. A slide remembers its layout and which object fills which slot, so changing the layout moves the content. Phase 2's slide masters build on this.

### M. Icons and illustrations

- **Icons.** Phosphor (MIT): the outline (regular) and fill weights, about 1,500 icons each.
  - The editor has a searchable picker.
  - An icon is a new object type, recoloured through a colour role.
  - A published course carries only the shapes of the icons it uses, so the player stays small.
- **Icon motion presets** for any icon: sway, pulse, float and draw-on. Phosphor ships its icons as filled outline shapes, not strokes. So draw-on traces the shape's edge, then fades the fill in, rather than drawing a line.
- **Illustrations.** SVG drawings with named parts and pivot points, and a small motion description per part (rotate around a pivot, move, repeat). Colours are role classes, so they follow the brand kit.
- **How they'd be made.** A designer draws them to a short spec: part names, pivot markers, role colours. That could be someone in-house or a commissioned illustrator, with copyright assigned to us. I'd avoid building on stock illustration sets: the free ones either require attribution, forbid redistribution in products, or are share-alike.
- **A first set of 12**, two to four moving parts each:
  - gavel taps (policy);
  - scales tilt (compliance);
  - hook bobs (phishing);
  - padlock closes;
  - shield pulses;
  - envelope with a warning badge;
  - phone shakes with a notification;
  - laptop with an alert;
  - USB stick plugging in;
  - key turning (passwords);
  - eye blinking (privacy and previews);
  - wireless waves (Bluetooth and Wi-Fi).
- **Licences.** Every icon and illustration is recorded in a licences file before anything is added.

### N. Voiceovers and captions

- **Playback.** Audio per slide and per layer, in each language, with HTML audio, so no dependency.
  - A language switch mid-slide restarts that slide's audio in the new language at the current segment.
  - Browsers block sound until the learner clicks. The language choice slide that every course starts with is that click.
- **Recording list.** An Excel file through the `haoua-sheet` crate we already have. Each row has the segment code, slide, English text, Arabic text and the file names to use: `S04_03_en.mp3`, `S04_03_ar.mp3`, with `S04_en.mp3` for a whole-slide clip.
  - The studio's own naming can be a second pattern, once you send it.
- **Recording import.** Choose a folder; clips are matched to segments by file name and placed on their slide or layer. The editor measures each clip's length (the browser decodes MP3 and M4A; there is no FFmpeg in Phase 1.5).
  - Unmatched files, and segments without audio in a language, are listed.
- **Timing.** An object's start can be "at the start of segment S04_03" instead of a number of seconds. Each language plays its own clips, so the Arabic version re-times itself to the Arabic audio.
- **Captions.** Made from each clip's segment text, in both languages, split into lines of at most two rows. Each line's time is shared out across the clip by its length. That is an estimate, without speech recognition, and the author can move the split points.
  - Captions show under the slide, with a CC button in the player bar; decision 27 kept room for it.
  - The package also carries them as WebVTT.

### O. AI authoring: outline file and generated guide (ADR 0016 draft)

- **Outline format.** A JSON file describing a course in words. It has layouts by name, animation presets, icons, colour roles and segment codes, and never pixel positions.
  - Haoua validates it with plain-language messages ("Slide 3, point 2: the layout 'title-points' has room for 4 points; there are 6").
  - It then builds the slides, Arabic mirroring included, as one undo step.
  - JSON rather than YAML because AI assistants write it reliably and it needs no new dependency. The validator is ours, so its messages can be plain language.
- **Verbatim rule.** The AI picks on-screen points from the slide's English script, and the matching Arabic from the same slide's Arabic script, copying and never writing. For every on-screen string, Haoua checks it exists word for word in that slide's script in that language, after whitespace is normalised. Anything else is flagged and not imported.
- **Review screen.** Each on-screen point next to the script it was copied from, highlighted in place, in both languages. Points can be accepted, or opened on the slide.
- **Export as outline.** An existing course comes out in the same format, with its IDs, so an AI can revise it. A revised outline then updates the matching slides, with a review of what changes.
- **AI authoring guide.** One Markdown file, generated from the code on every build, so it can never go out of date. It covers:
  - the format;
  - every layout (with a small text diagram), every preset and the colour roles;
  - the current brand kit;
  - a security-awareness subset of icon names (all 1,500 would crowd a free plan's context);
  - the rules, verbatim first;
  - a ready-to-paste prompt.

  It aims to fit comfortably in a free plan's context.
- **Testing.** End to end with at least two different assistants, one on a free plan: a manual step for you, with a script in `docs/verification/`.

### P. (Later) MCP server

A small server bundled with the app, local only, that AI apps on the same computer can connect to. It offers tools to read the open course as an outline, validate an outline and apply it, using the same code and review as stage O. Every change is one undo step, and the author confirms before anything is applied. There is no built-in AI button or API key.

## 3. Schema changes (summary)

| Area | Change | course.json |
| --- | --- | --- |
| Colours | `Colour = '#RRGGBB' \| { role, tint? }` in text style, text marks, shape and button styles, icons, player accent | Resolved to `#RRGGBB` on export; no format change |
| Brand | `settings.brand`: kit name and ID, role colours, logo slots (per-language media), fonts, company details | Logos resolved to assets; fonts bundled as today |
| Logos | Picture objects can show a logo slot (`client` or `ours`) instead of a picture | Resolved to the picture |
| Company details | Variables of kind `detail`, a text per language, read-only | New variable kind; the player shows the learner's language |
| Script | `slide.script`: ordered segments `{id, code, kind, en, ar}` | Only what audio and captions need |
| Animations | Entries in the existing `animations` list: `{when: entrance\|exit, effect, direction (logical), durationMs, start}` | Yes (`formatVersion` 2) |
| Timing | An object's start: seconds, or a segment's clip start plus an offset | Yes |
| Layouts | `slide.layout` and each object's slot name | Not needed by the player |
| Icons, illustrations | New object types `icon` (name, weight, colour) and `illustration` (name, part colours, motion) | Shapes and motions embedded for those used |
| Audio | Clips per slide and per layer: `{segmentId, media: {en?, ar?}, durationMs per language}` | Yes |
| Captions | Line splits per segment and language | Yes, plus a WebVTT file per clip |

Each change comes with a migration (`schemaVersion`), tests and a golden-file update, as in Phase 1.

## 4. New dependencies (none added until approved)

| Package | Licence | Where | For |
| --- | --- | --- | --- |
| `@phosphor-icons/core` 2.1.1 | MIT (checked 21 Oct; no dependencies) | Editor and build only. A course carries only the shapes of the icons it uses | Icons, stage M |
| (Later, stage P) `@modelcontextprotocol/sdk` or the Rust `rmcp` crate | MIT; Apache-2.0/MIT, to be checked when stage P starts | Editor only | MCP server |

Everything else reuses what is already approved:
- `zip` and `quick-xml` read .docx;
- `haoua-sheet` writes the recording list;
- the browser handles audio and animation;
- the validator is our own.

Illustrations are our own work, and their licence is recorded.

## 5. Risks

| Risk | What could happen | How it's handled |
| --- | --- | --- |
| Colour migration | Older courses keep fixed colours that don't follow a kit | Only known defaults become roles; the pre-publish check lists the rest with Fix links |
| Client logos | Logos differ in shape (wide, square, with text) | A logo slot fits the logo inside its box and keeps its proportions; the apply preview shows every slide |
| Script variety | New writers or new styles break the rules | The convention, a strict mode for marked scripts, an import report that never guesses |
| Segment pairing | Arabic merges or drops lines, so segments don't pair | Whole-slide fallback, plus the pairing view; never automatic |
| Audio in the LMS | Browsers block sound until a click; packages grow | The language slide is the click; MP3 at the team's current 48 kbps (about 0.35 MB a minute per language) |
| Caption timing | Estimated from text length, so lines may change early or late | Authors move split points; real timing needs speech recognition or a timing file, out of scope |
| Verbatim check on Arabic | Copies that differ only in tatweel, diacritics, alef forms or invisible marks are flagged | Strict by default, as asked; the review shows "almost the same" with the difference highlighted |
| AI on free plans | The guide doesn't fit, or the AI breaks the format | Guide size budget; validator messages written to be pasted back to the AI |
| Draw-on | Phosphor icons are filled shapes | Edge tracing then fill, as above |
| Illustration effort | Drawing takes longer than coding | Start with 12; the spec lets anyone add more later |
| Player size | Animations, captions and audio code grow the bundle | Size tracked in CI (Cross-cutting item) |

## 6. Rough effort

Working days of build time, including tests, ADRs and the usual reviews. They don't include waiting for answers or manual checks.

| Stage | Days |
| --- | --- |
| J. Colour roles and migration (5), brand kit library, apply and preview (6), company details (3), copy for a client (2) | about 16 |
| K. .docx reading (2), import rules for today's scripts (5), segments and Script tab (4), convention and strict mode (2), report and pairing view (3) | about 16 |
| L. Engine and mirroring (5), presets (3), layouts (5) | about 13 |
| M. Icons and picker (5), icon motion (3), illustration format and player (4), integrating the first 12 (3); plus the designer's time, in parallel | about 15 |
| N. Playback (4), recording list (2), recording import (3), clip-tied timing (5), captions (4) | about 18 |
| O. Format, validator and builder (8), export and update (4), verbatim check and review screen (5), guide generator (3) | about 20 |
| P. MCP server (later) | about 10 |

That is about 100 days for J to O. Stages J and K together, about six weeks, already cover rebranding and script import.

## 7. Decisions needed from you

1. Order: J before K, or the script importer first?
2. The writing convention: line markers as proposed, or Word styles?
3. Colour roles: the four you named, or also two neutral roles (body text, background) so dark-on-light can flip per client?
4. Brand kits folder: one shared team folder (OneDrive or SharePoint), or each author's own?
5. Illustrations: who draws them (in-house or commissioned), and is the first set of 12 right?
6. The verbatim check: whitespace only, as asked, or also treat tatweel and invisible direction marks as whitespace?
