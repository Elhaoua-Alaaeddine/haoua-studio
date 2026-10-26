# Proposal: Phase 1.5, the competitive core

Date: 2026-10-21
Status: Approved overall by the user on 21 Oct 2026, with the answers and changes below. Nothing is built until milestone 1 is signed off.

Phase 1.5 comes after the milestone 1 sign-off and before the rest of Phase 2. It adds what makes Haoua faster than Storyline for the way the team works: many similar courses for many clients, written as bilingual scripts, voiced elsewhere, increasingly drafted with AI. The checklist items are in `docs/CHECKLIST.md` (Phase 1.5). This proposal covers:
- the order of the work;
- the schema changes;
- new dependencies;
- risks;
- rough effort.

Two ADRs go with it, both Proposed: [0015 client profiles, brand kits and colour roles](../adr/0015-brand-kits-and-colour-roles.md) and [0016 the course-outline format](../adr/0016-course-outline-format.md).

## 1. Order of the work

Each stage is a lettered section of `docs/PLAN.md`, continuing after stage I. The user split J (21 Oct): the small colour-roles schema change first, then the script importer, then the rest of J.

| Stage | What | Needs | Why here |
| --- | --- | --- | --- |
| **J1** | Colour roles in the schema, the migration from fixed colours, roles in the starter, templates and sample | — | Small, and everything after it draws with roles |
| **K** | Segments, the script importer, the writing convention | — | Importing scripts saves the most typing; segments are what voiceovers, captions and the outline point at |
| **Value check** | **Stop.** The user builds one real course from a real script with the importer and the templates, timed against Storyline | J1, K | Decides whether L to O go ahead as planned |
| **J2** | Client profiles and brand kits, company details, "Make a copy for a client" | J1 | Rebranding on top of the roles |
| **L** | Animation engine (fade, fly, float), the timeline, presets, named layouts | J1 | Our courses depend on timing (about 1,900 animations in the five inventoried); layouts and presets are the words the outline and the AI will use |
| **M** | Icons (Phosphor), icon motion, the first animated illustrations | J1, L | Icons are recoloured by roles and animated by presets |
| **N** | Audio playback, recording list, recording import, clip-tied timing, captions | K, L | Bullets enter on their clip's start; captions come from segment text |
| **O** | Outline format, verbatim check, review screen, generated AI guide | J to N | The outline can only name layouts, presets, icons, roles and segments once they exist |
| **P** | (Later) MCP server bundled with Haoua | O | Uses the same validation and building as the outline import |

The working rules stay as they are: one stage per run, a summary and a stop at the end of each stage, and a usability script at the end of the phase.

## 2. What each stage builds

### J1. Colour roles (ADR 0015)

- **Roles.** Anywhere the course has a colour, it can hold a role instead of a fixed colour: text, a word in a text, shape fill and border, buttons, icons, the player's accent.
  - Brand roles: `primary`, `secondary`, `accent`, `textAccent`.
  - Neutral roles (user, 21 Oct): `bodyText` and `background`, so dark-on-light can flip for a client.
  - Any role can be lighter or darker (a tint from −100 to +100).
  - The editor's colour pickers show the roles first, then fixed colours.
- **Migration.** Existing courses keep their fixed colours. A schema migration turns colours that equal the starter's, templates' and sample's own defaults into roles; every other colour stays fixed. The starter, templates and sample are rebuilt with roles.
- **Player.** `toCourseJson` resolves roles to `#RRGGBB` on export. course.json and the player don't change, and packages look the same as today.

### K. Segments and the script importer

- **Segments.** Each slide gets a script: an ordered list of segments, each in English and Arabic. A segment is a bullet (with the paragraphs under it), a block of paragraphs, a question, a scenario option or an outcome.
  - Each segment has a stable random ID and a short code such as `S04_03`, made once at import and never renumbered automatically, just like reporting IDs. Recordings and file names keep working when slides move.
  - The script shows in a new Script tab beside the slide. It isn't on-screen text: what learners read on the slide is chosen from it, by hand or by an AI in stage O.
- **Reading .docx.** The `zip` and `quick-xml` crates we already have read the Word XML: paragraphs, runs, list numbering, colours, highlights, tables. No new dependency. Rust returns the document as plain JSON; the import rules are TypeScript, tested with synthetic scripts.
- **Two ways in** (user, 21 Oct):
  - **Scripts with the convention's markers** import strictly.
  - **Our existing scripts, without markers,** still import, by these rules. Anything uncertain is flagged in the report, never guessed:
    - rows are paired by order, because slide numbers disagree between the languages and some Arabic headers have none;
    - real Word bullets and typed "•" or "1." both count;
    - English often puts a bullet's heading and body in one paragraph, while Arabic puts the heading in a list item and the body below it, so a segment is "a bullet and the paragraphs under it";
    - questions: choices lettered A./B. (Arabic أ-/ب-), the right answer from "Correct Answer" in English and the green choice in Arabic, cross-checked;
    - the pass mark from the results row;
    - scenarios: the options and what each leads to, as an option button and an outcome layer per option.
- **Pairing results on today's script** (numbers only; one script was available, `private/` has no `scripts/` folder yet). The script has 14 slides: 8 content slides, 4 questions, 1 scenario and 1 results slide.
  - Pairing segments paragraph by paragraph: 2 of the 8 content slides pair.
  - Bullets keeping the paragraphs under them: 4 of 8.
  - **Heading-aware grouping** (groups under headings first, then bullets inside each group; a sentence written as a list item right after a heading is that heading's body; typed "•" lines under a numbered point are its children): **6 of 8, every bullet paired.**
  - The other 2 go to the pairing view:
    - one slide where the English has short heading-like lines the Arabic doesn't;
    - the recap, where the Arabic's last point isn't list-formatted.
  - All 4 questions have the same right answer in both languages; the pass mark and the scenario's 2 options are found in both.
- **Pairing results on all three scripts** (22 Oct, numbers only; the importer's own rules, ADR 0017). Each script has 14 slides: 8 content slides, 4 questions, 1 scenario and 1 results slide.
  - Content slides fully paired: 6, 7 and 7 of 8. The groups pair on 8, 7 and 8 of 8; the rest keep their points with their group. One slide doesn't pair at all, so it goes to the pairing view: its English headings are plain lines ending in a full stop, and its paragraphs break in different places.
  - All 12 questions have 4 choices and the same right answer in both languages.
  - The pass mark (50%) is found in both languages in all three.
  - The scenarios have 2, 3 and 2 options. One is written in English only; the import lists it.
  - In one script, 6 of the 14 Arabic header cells are empty; slide numbers differ between the languages in 2 headers per script. Pairing rows by order handles both.
  - No script uses placeholders yet.
- **Unpaired slides.** A slide whose segments don't pair keeps its whole script as one segment per language and is listed for the pairing view: two columns, where the author joins or splits segments until they match. Nothing is paired automatically when the counts differ.
- **Company-detail placeholders** (user, 21 Oct). Scripts may write `{ClientName}`, `{ITSupportEmail}` and the other company details; the importer turns them into variable references. One script then serves every client, and a script given to an outside AI holds no client names. An unknown `{…}` is flagged, not imported as text.
- **Import report.** What was imported, and what needs attention. Unrecognised rows, a right answer that disagrees between the languages, unknown placeholders and unpaired slides each have a Go to link.
- **The writing convention** (user, 21 Oct: line markers, a Word template and a one-page guide). A marker starts a line; the same ASCII marker goes in both columns, so Arabic writers type it too:

  | Marker | Means |
  | --- | --- |
  | `[SLIDE] Title` | A new slide and its title (in the header row) |
  | `[SCREEN]` | On-screen text (the lines after it) |
  | `[VO]` | Narration (the lines after it) |
  | `[Q]`, `[A]`, `[B]`… , `[CORRECT] B` | A question, its choices, the right one |
  | `[SCENARIO]`, `[OPTION A]`, `[OUTCOME A]` | A scenario, its options, what each leads to |
  | `[PASS] 80%` | The pass mark |

  With it: a Word template (`.dotx`) with the two-column table set up and a sample of each marker, and a one-page guide for writers with the markers, the placeholders, and how bullets and headings should look in both languages. It also covers the translation table for translators: in an Excel cell, Alt+Enter twice starts a new paragraph, and Alt+Enter once starts a new line in the same paragraph.

### J2. Client profiles and brand kits (ADR 0015)

- **Client profile** (user, 21 Oct: more than a brand kit). A file (`.haouakit`, a zip of `kit.json` and logo files), one per client, in a shared Brand kits folder chosen in Settings, for example a OneDrive or SharePoint folder. It holds:
  - the client's name;
  - the six role colours;
  - the client logo and our logo, each with an optional Arabic version;
  - optional fonts per language (OFL only, as they ship inside the course);
  - the client's default LMS standard (some clients need SCORM 1.2);
  - default company details.
- **In the course.** A course keeps a copy of the profile it uses, so a project opens anywhere without the file. Re-applying the profile updates the copy. Logo boxes on slides show a logo *slot* (client or ours) instead of a picture, so applying a profile swaps them.
- **Applying a profile.** Choose one and see the current slide and every slide's thumbnail with it, before applying. Applying sets the colours, logos, fonts, LMS standard and the company details the course hasn't filled, in one undo step. Text and layout don't change.
- **Company details.** Bilingual text variables, listed in a Company details panel and inserted into text like any variable: client name, policy names, IT support email and so on. An email or link stays one left-to-right unit in Arabic.
  - They work in the course title too (user, 21 Oct): our course titles include the client's name. The published zip's name and the manifest's title use the resolved title, so "{ClientName} Phishing basics" publishes as "Contoso Phishing basics".
- **Make a copy for a client.** One dialog: a name and folder, the profile, then any company details the profile doesn't fill. It makes a new project (a copy with new IDs, as `.haouapkg` import does), applies everything and opens it. Publishing stays one click, in the profile's LMS standard.
- **Pre-publish warning.** Fixed colours that bypass the profile are listed, with a Fix link.
- **Contrast warning** (user, 22 Oct). Applying a profile, and the pre-publish check, list text whose contrast with what is behind it is below 4.5:1, with a Fix link. A warning, never a block; colours are never changed automatically.

### L. Animations, the timeline and layouts

- **Engine.** The Web Animations API in the player, so no dependency. Each object's `animations` list (already in the schema, empty) gets entrances and exits: fade, fly and float.
  - Directions are logical: "from the start side" is from the left in English and from the right in Arabic. Up and down stay as they are.
  - With `prefers-reduced-motion`, everything appears without movement.
- **Presets.** Named recipes, such as "points appear one by one": a text box's paragraphs or list items enter one after another. In stage N each point waits for its own clip.
- **Layouts.** A named layout is a set of named slots in 1280×720, such as "title with three points and an illustration": title, points, illustration. It also says how the slots mirror for Arabic. A slide remembers its layout and which object fills which slot, so changing the layout moves the content. Phase 2's slide masters build on this.
- **The timeline** (moved from Phase 3 at the user's request, 22 Oct, after the first usability run: "there is no timeline"). Under the stage, as in Storyline:
  - a row per object on the slide or layer being edited, in stacking order, named as in the Layers panel;
  - a bar per row for when the object appears and disappears, and its entrance and exit animations at the bar's ends;
  - a playhead to scrub and play the slide on the stage, and the slide's end, which its timeline-end triggers follow;
  - drag a bar or its ends to change timing, snapping to other bars, cue points and the playhead, with the time shown while dragging;
  - cue points to add, move and name (cue-point trigger events stay in Phase 3);
  - keyboard operable: a bar can be moved with the arrow keys, by 0.1 s or by 1 s with Shift.

  It edits the `timeline` field every object has had since Phase 1 (start and end). In stage N, clips get their own rows on the same timeline (see below).

### M. Icons and illustrations

- **Icons.** Phosphor, `@phosphor-icons/core` 2.1.1 (MIT, approved 21 Oct): the outline (regular) and fill weights, about 1,500 icons each.
  - The editor has a searchable picker.
  - An icon is a new object type, recoloured through a colour role.
  - A published course carries only the shapes of the icons it uses, so the player stays small.
- **Icon motion presets** for any icon: sway, pulse, float, draw-on and swap.
  - Swap cross-fades between two icons, such as an open padlock closing. With pulse (a shield), it covers two ideas that no longer need illustrations.
  - Phosphor ships its icons as filled outline shapes, not strokes, so draw-on traces the shape's edge, then fades the fill in.
- **Illustrations.** SVG drawings with named parts and pivot points, and a small motion description per part (rotate around a pivot, move, repeat). Their colours are role classes, so they follow the client profile.
  - A designer draws them to our spec (user, 21 Oct): part names, pivot markers, role colours, and copyright assigned to us.
- **The first 12**, with the user's changes (21 Oct), two to four moving parts each:

  | Illustration | Topic |
  | --- | --- |
  | Gavel taps | Policy |
  | Scales tilt | Compliance |
  | Hook bobs | Phishing |
  | Envelope with a warning badge | Email |
  | Phone with a social post: hearts pop, a share arrow | Social media (and notifications) |
  | Browser window: the address bar's padlock and a warning page | Web safety |
  | USB stick plugging in | Removable media |
  | Key turning | Passwords |
  | Eye blinking | Privacy, screen and preview exposure |
  | Wireless waves | Bluetooth and Wi-Fi |
  | Document stamped "Confidential" | Data classification |
  | ID badge at a door reader | Physical security |

  The padlock and shield are icon motions instead (see above). The phone and laptop ideas became social media and web safety, so both topics are covered.
- **Licences.** Every icon and illustration is recorded in a licences file before anything is added.

### N. Voiceovers and captions

- **Playback.** Audio per slide and per layer, in each language, with HTML audio, so no dependency.
  - A language switch mid-slide restarts that slide's audio in the new language at the current segment.
- **When the browser blocks sound** (user, 21 Oct). Browsers allow sound only after a click. That happens when a resumed course skips the language slide, or when the LMS opens the course without a click. The player then shows a Start overlay over the first slide, instead of playing it silently. The overlay is labelled in the learner's language, and Space or Enter work too.
- **Recording list.** An Excel file through the `haoua-sheet` crate we already have. Each row has the segment code, slide, English text, Arabic text and the file names to use: `S04_03_en.mp3`, `S04_03_ar.mp3`.
  - A clip may cover a range of segments: `S04_02-03_en.mp3`.
  - A whole slide is `S04_en.mp3`.
  - The studio's own naming can be a second pattern, once you send it.
- **Recording import.** Choose a folder; clips are matched to segments by file name and placed on their slide or layer. The editor measures each clip's length (the browser decodes MP3 and M4A; there is no FFmpeg in Phase 1.5).
  - Unmatched files, and segments without audio in a language, are listed.
- **Timing.** An object's start can be "at the start of segment S04_03" instead of a number of seconds. Each language plays its own clips, so the Arabic version re-times itself to the Arabic audio. Within a clip that covers a range, the later segments start at a time estimated from their text's length, which the author can move.
  - It all shows on the stage L timeline: each clip is a bar on an audio row, in the language being edited. An object tied to a clip shows a link to that clip's bar and moves with it. Dragging such an object sets an offset from the clip, not a fixed time. Switching the editing language shows the other language's clip lengths.
- **Captions.** Made from each clip's segment text, in both languages, split into lines of at most two rows. Each line's time is shared out across the clip by its length. That is an estimate, without speech recognition, and the author can move the split points.
  - Captions show under the slide, with a CC button in the player bar; decision 27 kept room for it.
  - The package also carries them as WebVTT.

### O. AI authoring: outline file and generated guide (ADR 0016)

- **Outline format.** A JSON file describing a course in words. It has layouts by name, animation presets, icons, colour roles and segment codes, and never pixel positions.
  - Haoua validates it with plain-language messages ("Slide 3, point 2: the layout 'title-points' has room for 4 points; there are 6").
  - It then builds the slides, Arabic mirroring included, as one undo step.
- **Verbatim rule, as the user set it (21 Oct).**
  - **Finding the passage is lenient.** A point's text is looked up in its slide's script ignoring:
    - whitespace;
    - tatweel;
    - bidi and other invisible marks;
    - diacritics;
    - the variants أ/إ/ا, ى/ي and ة/ه;
    - quote styles.
  - **What lands on the slide is always the script's own words.** The on-screen text becomes the exact matching span of the script, so nothing the AI typed is ever used.
  - **A point that matches nothing** is flagged, shown with the closest passage, and not imported.
- **Review screen.** Each on-screen point next to the script passage it came from, highlighted in place, in both languages. Points can be accepted, or opened on the slide.
- **Export as outline.** An existing course comes out in the same format, with its IDs, so an AI can revise it. A revised outline then updates the matching slides, with a review of what changes.
- **AI authoring guide.** One Markdown file, generated from the code on every build, so it can never go out of date. It covers:
  - the format;
  - every layout (with a small text diagram), every preset and the colour roles;
  - the current client profile's roles, without client names;
  - a security-awareness subset of icon names;
  - the rules, verbatim first;
  - a ready-to-paste prompt.

  It aims to fit comfortably in a free plan's context. It also tells authors not to paste confidential client material into AI services their company hasn't approved. Company-detail placeholders keep client names out of scripts.
- **Testing.** End to end with at least two different assistants, one on a free plan: a manual step for the user, with a script in `docs/verification/`.

### P. (Later) MCP server

A small server bundled with the app, local only, that AI apps on the same computer can connect to. It offers tools to read the open course as an outline, validate an outline and apply it, using the same code and review as stage O. Every change is one undo step, and the author confirms before anything is applied. There is no built-in AI button or API key.

## 3. Schema changes (summary)

| Area | Change | course.json |
| --- | --- | --- |
| Colours | `Colour = '#RRGGBB' \| { role, tint? }`, roles `primary`, `secondary`, `accent`, `textAccent`, `bodyText`, `background`. Used in text style, text marks, shape and button styles, icons, the player accent | Resolved to `#RRGGBB` on export; no format change |
| Client profile | `settings.client`: profile ID, name and version, role colours, logo slots (per-language media), fonts, LMS standard | Logos resolved to assets; fonts bundled as today |
| Logos | Picture objects can show a logo slot (`client` or `ours`) instead of a picture | Resolved to the picture |
| Company details | Variables of kind `detail`, a text per language, read-only; usable in the course title | Resolved in the title; the player shows the learner's language elsewhere |
| Script | `slide.script`: ordered segments `{id, code, kind, en, ar}`, with variable references | Only what audio and captions need |
| Animations | Entries in the existing `animations` list: `{when: entrance\|exit, effect, direction (logical), durationMs, start}` | Yes (`formatVersion` 2) |
| Timing | An object's start: seconds, or a segment's clip start plus an offset | Yes |
| Layouts | `slide.layout` and each object's slot name | Not needed by the player |
| Icons, illustrations | New object types `icon` (name, weight, colour) and `illustration` (name, part colours, motion) | Shapes and motions embedded for those used |
| Audio | Clips per slide and per layer: `{segments: [first, last], media: {en?, ar?}, durationMs per language}` | Yes |
| Captions | Line splits per segment and language | Yes, plus a WebVTT file per clip |

Each change comes with a migration (`schemaVersion`), tests and a golden-file update, as in Phase 1.

## 4. New dependencies

| Package | Licence | Where | Status |
| --- | --- | --- | --- |
| `@phosphor-icons/core` 2.1.1 | MIT (checked 21 Oct; no dependencies) | Editor and build only. A course carries only the shapes of the icons it uses | **Approved 21 Oct**, for stage M |
| (Later, stage P) `@modelcontextprotocol/sdk` or the Rust `rmcp` crate | MIT; Apache-2.0/MIT, to be checked when stage P starts | Editor only | Not yet asked |

Everything else reuses what is already approved:
- `zip` and `quick-xml` read .docx;
- `haoua-sheet` writes the recording list;
- the browser handles audio and animation;
- the validator is our own.

Illustrations are our own work, and their licence is recorded.

## 5. Risks

| Risk | What could happen | How it's handled |
| --- | --- | --- |
| Colour migration | Older courses keep fixed colours that don't follow a profile | Only known defaults become roles; the pre-publish check lists the rest with Fix links |
| Client logos | Logos differ in shape (wide, square, with text) | A logo slot fits the logo inside its box and keeps its proportions; the apply preview shows every slide |
| Script variety | New writers or new styles break the rules | The convention, a strict mode for marked scripts, an import report that flags rather than guesses. 6 of 8 content slides of today's script pair fully with heading-aware grouping |
| Segment pairing | Arabic merges or drops lines, so segments don't pair | Whole-slide fallback and the pairing view; never automatic |
| Audio in the LMS | Browsers block sound until a click; packages grow | The language slide is the click, or a Start overlay when there is none; MP3 at the team's current 48 kbps (about 0.35 MB a minute per language) |
| Caption timing | Estimated from text length, so lines may change early or late | Authors move split points; real timing needs speech recognition or a timing file, out of scope |
| Verbatim matching | Lenient finding could match the wrong place when a slide repeats a phrase | The match must lie within the point's own slide, the nearest to its `source` segment wins, and the review screen shows the passage used. What lands on the slide is always the script's own span |
| Client names in AI prompts | Authors paste confidential client material into an AI service | Placeholders keep names out of scripts; the guide says to use only AI services the company has approved |
| AI on free plans | The guide doesn't fit, or the AI breaks the format | Guide size budget; validator messages written to be pasted back to the AI |
| Draw-on | Phosphor icons are filled shapes | Edge tracing, then fill |
| Illustration effort | Drawing takes longer than coding | Start with 12; the spec lets a designer add more later |
| Player size | Animations, captions and audio code grow the bundle | Size tracked in CI (Cross-cutting item) |
| The timeline | A slide with many objects or two languages of clips gets crowded; dragging must stay smooth | Rows for the slide or layer being edited only; one language at a time; the editor redraws the stage once per frame while dragging, not on every pointer event |
| Value | The importer and templates may save less time than hoped | The value check after K, before L to O |

## 6. Rough effort

Working days of build time, including tests, ADRs and the usual reviews. They don't include waiting for answers or manual checks.

| Stage | Days |
| --- | --- |
| J1. Colour roles, migration, roles in the starter, templates and sample | about 5 |
| K. .docx reading (2), rules for today's scripts with heading-aware grouping (6), segments and Script tab (4), placeholders (1), convention, template, guide and strict mode (3), report and pairing view (3) | about 19 |
| J2. Client profiles, library, apply and preview (8), company details with the title (4), copy for a client (2), fixed-colour warning (1) | about 15 |
| L. Engine and mirroring (5), the timeline (8), presets (3), layouts (5) | about 21 |
| M. Icons and picker (5), icon motion with swap (3), illustration format and player (4), integrating the first 12 (3); plus the designer's time, in parallel | about 15 |
| N. Playback and the Start overlay (5), recording list (2), recording import with ranges (4), clip-tied timing on the timeline (6), captions (4) | about 21 |
| O. Format, validator and builder (8), export and update (4), lenient matching with exact spans and the review screen (7), guide generator (3) | about 22 |
| P. MCP server (later) | about 10 |

That is about 119 days for J1 to O. J1 and K together, about five weeks, reach the value check.

## 7. Answers (user, 21 Oct)

1. **Order:** J1 (colour roles), then K, then a stop for a value check, then J2, L, M, N, O; P later.
2. **Writing convention:** line markers in both columns, a `.dotx` template and a one-page guide. Existing scripts without markers still import, with anything uncertain flagged.
3. **Neutral roles:** yes, body text and background.
4. **Brand kits folder:** one shared folder chosen in Settings, one file per kit (client profile). A course keeps its copy, and re-applying updates it.
5. **Illustrations:** a designer draws them to our spec. Padlock and shield move to icon motions. Data classification and physical security are added, and web safety and social media are covered.
6. **Verbatim check:** lenient matching only to find the passage; the on-screen text is always the script's exact span.
7. **`@phosphor-icons/core` 2.1.1:** approved.
8. **Timeline** (22 Oct, after the user's first usability run): moved from Phase 3 into stage L, with clip timing shown on it in stage N.

Still open:
- the studio's current file naming, for the second pattern;
- more scripts in `private/scripts/`, for a fuller pairing count.
