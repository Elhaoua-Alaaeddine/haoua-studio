# Stage AB: dry run with real material

Run 19 November 2026 on release 0.2.0 (the installed build's own executable, a throwaway projects folder). This document holds no course content: courses are called A, B and C, and gaps are described in general terms.

## What was done

Three complete bilingual courses were built through the editor's own screens. Each came from one of the three real scripts, Word documents written for Storyline, without Haoua's markers.

| Course | Route | Slides | What it used |
| --- | --- | --- | --- |
| A | Script importer, then designed by hand | 15 | client profile, logos, a copied language slide, layouts, icons, an illustration, presets, an emphasis, one click-to-reveal built by hand, the scenario, the quiz, 118 recordings, captions from the script |
| B | Script importer, then designed by hand | 15 | the same, plus a video converted from MOV with WebVTT captions in both languages, an emphasis played by a trigger at a cue point, and a pairing fix |
| C | AI path: script imported, outline exported, outline written using only the AI authoring guide, imported back | 15 | the guide's layouts, icons per point, illustrations, presets, reveals on three slides (one with "Next after every reveal"), an emphasis, a motion path, a fade transition, 116 recordings |

The recordings were the test clips (tones, never speech), renamed to the exported recording lists and delivered as a mix of WAV, MP3 and M4A.

Each course was published as SCORM 2004 and SCORM 1.2. Each package was then taken as a learner on both local Moodle sites, in both languages and three browsers: 72 runs. A run picks the language, goes through every slide, opens the reveals, answers the quiz right, reaches the result, leaves with Exit activity, and then reads what Moodle stored.

**How it was driven.** The editor was driven over WebView2's debugging port. Native open and save dialogs can't be reached that way, so only they were answered in the page; every other step went through the editor's controls. Typing, dragging and timing are therefore not an author's, and the effort figures below count actions, not minutes.

## Results

### Learners in Moodle

| Moodle | Runs | Completed and passed with 100 | Moodle's completion and grade |
| --- | --- | --- | --- |
| 4.5 | 36 | 36 | complete, 100 |
| 5.3 | 36 | 36 | complete, 100 |

- Every package reported correctly in both standards and both languages: SCORM 2004 "completed / passed", SCORM 1.2 "passed", score 100, with one interaction per question.
- WebKit's first login to Moodle was sometimes refused and worked on a second try. That is the test browser with Moodle's login page, not the course. Those runs (13 on 4.5, 3 on 5.3, where the login page didn't load), and one Chromium run that met Moodle's "session has timed out" at login, were run again; every course run that got past the login passed first time.

### Against the Storyline courses

The Storyline courses in D:\Work\Articulate were read as files (the exported packages were not run), alongside `docs/INVENTORY.md`.

- **Structure.** Each Storyline course keeps two copies of every slide, one scene per language (31 to 45 slides). Haoua keeps one bilingual slide (15 here), so a change is made once instead of twice.
- **Reveals.** Storyline content slides have 1 to 4 layers each, and a scenario has up to 11. Haoua matched this only on the AI path (course C). By hand, one reveal slide took about 40 actions (gap 4).
- **Results, then Thank you.** In Storyline the Thank You slide after the results is reachable. In Haoua it isn't (gap 1).
- **Language choice.** Storyline courses start with a language selection slide. A script-started Haoua course has none (gap 9).
- **Music, scrolling panels and states.** These are all used across the Storyline courses, but none of the three scripts called for them, so they weren't exercised.

## Gaps and friction

Severity:
- **Blocks the course:** a learner gets a wrong or broken course unless the author finds and fixes it.
- **Slows the author:** the course comes out right, but with avoidable work or doubt.
- **Cosmetic.**

Each place where it wasn't clear what an author should do next counts as a gap.

### Blocks the course

| # | Where | What happened | Proposed fix |
| --- | --- | --- | --- |
| 1 | Results slide made by the script importer | Next stays disabled, so the slide the script puts after the results (Thank you) can never be reached. Nothing warns. | The importer (and the result template) lets Next go on when a slide follows. The check before publishing reports slides no learner can reach. |
| 2 | Scenario slide made by the importer from a script without markers | The options and outcomes are recognised, but the outcome layers keep the template's "Explain what happens…" notes. The outcomes are "heard on" the slide, so their narration lands on the base timeline and plays at the start. The check catches the notes but not the narration. | The importer puts each outcome's text on its outcome layer and sets "heard on" to that layer. The check warns when a scenario's outcome narration is on the base timeline. |
| 3 | A slide the script left untranslated | Missing Arabic is only "Worth checking": the course publishes with English text, buttons and outcomes in the Arabic course. Nothing points to the translation table, which is the way to fix it. | Missing Arabic on learner-facing text becomes "Fix before publishing" (with a deliberate override), and the message offers "Export for translation". |

### Slows the author

| # | Where | What happened | Proposed fix |
| --- | --- | --- | --- |
| 4 | Designing an imported script slide as a click-to-reveal | The "Click to reveal" template exists only as a new slide, and script parts can't move to another slide. So the author either rebuilds the reveal by hand on the script slide, or retypes the text on the template and loses the script link and recording matching. About 40 actions for one 3-point reveal. The outline does it in one step. | A slide command, "Make a reveal from this slide's script": each heading part becomes a button and its layer, keeping script links, narration and triggers. It is the same builder the outline uses. |
| 5 | Imported content slides | Most script slides have more text than fits one box: it runs off the slide, and nothing on the stage warns. The only by-hand remedy was shrinking text to 15 to 17 px. | An overflow warning on the stage and in the check before publishing, offering the reveal (4) or a split into two slides. |
| 6 | Layout and Script tab | A layout chosen before the text is placed does nothing to the boxes "Put on slide" makes, which land mid-slide; choosing the layout again arranges them. An illustration inserted by hand is never moved into the layout's picture place. | Boxes put from the Script tab, and inserted illustrations, go straight into the slide layout's places. |
| 7 | Logos and layouts | Applying a client profile shows no logo in a script-started course: its background is empty, though the background's own help mentions a brand bar and logo slots. Logos inserted by hand land stacked mid-slide. Layouts leave no room for logos, so titles or reveal buttons collide with them. | Script-started courses get the starter's background (brand bar and logo slots), filled by the profile. Layouts keep a margin clear of the logo slots. |
| 8 | Arabic mirroring | Layout-built slides mirror for Arabic by themselves. Hand-placed objects need Mirror for Arabic, and nothing says which is which. Pasted copies of a template button kept the template's own Arabic position and stacked on one spot. Mirror › Every slide skips the course background. | A marker on slides with objects not yet mirrored, and the check before publishing lists them. Pasting drops an Arabic position that would put copies on top of each other. Mirror › Every slide includes the background. |
| 9 | New project from a Word script | There is no language-choice slide, though the starter and our courses have one. No client profile can be chosen at creation. The Arabic course title is asked for only by the check before publishing, though the script has it. | New project offers "Start with a language choice" and a client profile. The Arabic course title is taken from the script. |
| 10 | Script importer, scripts without markers | Headings and their explanations come in as plain lines: inconsistent bullets, no bold, and one heading split at a line break. The last bullet of a list swallows the paragraphs after it. Directions to the builder ("Narration:", "Prompt on screen:", speaker names) stay in the text. Question slides keep labels like "Q2" as titles. Empty Arabic title cells leave slides "needs Arabic" without saying which field. | Recognise "heading line, then explanation" as one point with a bold heading. End a list at the next paragraph that isn't a list item. Drop or flag the known direction labels. Name question slides from their question. Say which field lacks Arabic. |
| 11 | Pairing | Pairing splits only at paragraphs. Where the English used line breaks inside a paragraph and the Arabic used paragraphs, the two could only pair into fewer, larger parts, so narration and timing are coarser. | Pairing can also start a part at a line break. |
| 12 | Recording list | Arabic files are requested for segments that have no Arabic text, and the import accepts whatever comes for them without a word. | Leave such rows out of the list, or mark them "no Arabic yet", and say so on import. |
| 13 | AI authoring guide | Slide titles aren't in the outline's script (they come from the script's header rows), so rule 1 can't be met for titles. Leaving "title" out keeps the current title, but the guide doesn't say so. Scenario outcome layers aren't in the outline, and the guide doesn't mention scenarios. | Export each slide's title as a script part the title may be copied from, or say that an omitted title is kept. Export scenario outcomes and document them. |
| 14 | Layers and buttons by hand | A new layer's name isn't selected, so typing appends to "Layer 1". Insert › Button on a layer drops a blank button over the text. Shift-click doesn't add to the stage selection. Every paste whose trigger can't come along opens the same modal, which calls a layer on another slide "a deleted layer". | Select the name when it opens. Place new buttons below the content. Shift-click adds to the selection. Show the paste report once, not on every paste. Say "a layer on another slide". |

### Cosmetic

| # | Where | What happened | Proposed fix |
| --- | --- | --- | --- |
| 15 | Six dialogs (Client profiles, Apply a client profile, Pairing, Script import, Paste report, Help message) | The content spills past the dialog's right edge, with a horizontal scrollbar and the Create or Save button half outside. The width each asks for (`max-w-…`) loses to the default `sm:max-w-lg`. The New project dialog also stretches with a long folder path. | Use `sm:max-w-…` in those six. Let paths wrap. A test that every dialog's content fits its box at 1440×900. |
| 16 | Wording | "1 scenarios". "A Arabic voiceover". "Client logo … has no English picture" when both versions exist. "Brand kits" folder for "Client profiles". The profile's date shown as mm/dd/yyyy. Outline-built illustrations named by key ("placeholder-idea"). Voiceover clips keep the studio's file name and extension (.wav) after conversion to M4A. | Fix the plurals and articles; reword the logo message; name the folder "Client profiles"; show dates as dd/mm/yyyy; give illustrations their display names; show clips as M4A. |
| 17 | Timeline beside the Layers panel at 1440×900 | The Layers help text is squeezed into a narrow column. | Wrap the help below the list, or hide it once the slide has a layer. |
| 18 | Import outline | "Open a file…" is a browser file input, unlike every other picker, so it opens in a different folder. | Use the app's own open dialog. |

### What worked well

- **The script importer** read all three scripts without markers: slides, questions with their right answers ("Correct Answer: X" lines), pass mark, review button, scenario options and outcomes. It flagged the two real script problems it met: an untranslated slide, and languages that didn't split the same.
- **Recordings** matched every file by name, whatever its type: 348 files across the three courses, converted at about 0.8 s each. Text boxes then followed the narration.
- **The client profile** carried colours, fonts, standard, company details and the contract end date, the last of which became the course's expiry.
- **Video** from MOV converted in a moment, and captions in both languages imported from WebVTT.
- **The outline path** built 8 designed slides in one step. All 39 texts were accepted against the script, layouts mirrored for Arabic by themselves, and reveals came with Close buttons and triggers.
- **Publishing** took a second or two per package, and the check before publishing caught the template notes and the missing Arabic.

## Proposed fix-up stage (AC), most serious first

1. **Courses that come out wrong:**
   - the results slide lets learners reach what follows, and the check reports unreachable slides (gap 1);
   - scenario outcomes go onto their layers with their narration (gap 2);
   - missing Arabic blocks publishing, with a way to the translation table (gap 3).
2. **The reveal from a script slide:** one command builds buttons, layers, Close and triggers from the slide's heading parts, keeping script links (gaps 4 and 5, with the overflow warning).
3. **Layouts that do the placing:** Script-tab boxes and inserted illustrations go into the layout's places, and layouts keep logo slots clear (gaps 6 and 7).
4. **A script-started course as complete as the starter:** brand bar and logo slots filled by the profile, a language-choice slide, the Arabic course title, and a profile chosen at creation (gaps 7 and 9).
5. **Importer quality for scripts without markers:** heading-and-explanation points, list ends, direction labels, question titles, and pairing at line breaks (gaps 10 and 11).
6. **Arabic mirroring made visible:** a marker for objects not yet mirrored, pasted copies, and the background (gap 8).
7. **The AI guide:** titles and scenarios (gap 13).
8. **Smaller fixes:** dialog widths with a test that catches them; layer, button and paste details; recording-list rows without Arabic; wording; the outline file picker (gaps 12 and 14 to 18).

Rough effort: items 1 to 3 about 5 days; 4 to 6 about 4; 7 and 8 about 2.
