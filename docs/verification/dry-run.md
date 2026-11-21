# Stage AB: dry run with real material

Run 19 November 2026 on release 0.2.0 (the installed build's own executable, a throwaway projects folder). This document holds no course content: courses are called A, B and C, and gaps are described in general terms.

Repeated on 21 November 2026 after stage AC (item AC12): see [Repeated after stage AC](#repeated-after-stage-ac). The rest of the document is the first run, as it was.

## Repeated after stage AC

The same three scripts, through the release build of the stage AC code (the app's own executable, a new throwaway projects folder), by the same routes:
- A and B by the script importer, then designed by hand;
- C by the AI path.

Each course was published as SCORM 2004 and SCORM 1.2 and taken as a learner on both local Moodle sites, in both languages and three browsers: 72 runs.

Problems the run found were fixed as they came up, with tests, and the courses were built again on the fixed build before publishing. Those fixes are listed under [New findings](#new-findings).

### Learners in Moodle

| Moodle | Runs | Completed and passed with 100 | Reached the slide after the results |
| --- | --- | --- | --- |
| 4.5 | 36 | 36 | 36 |
| 5.3 | 36 | 36 | 36 |

- In the first run every course stopped at the results slide (14 of 15 slides). Now every run went on to the Thank you slide after it (15 of 15).
- Nine WebKit runs on 4.5 failed at Moodle's login page, before the course opened. Three passed on a second try. The other six were the test's own login retry going back to the login page after a login that had worked, so Moodle asked it to log out first. With that retry fixed, they passed too. On 5.3 every run passed first time.

### The gaps from the first run

Fixed means the run went the new way. Where a fix was checked only by tests, the row says so.

| # | Gap | Now |
| --- | --- | --- |
| 1 | Results slide made by the importer kept Thank you out of reach | **Fixed.** Next goes on after the results, and every learner run reached Thank you. The check before publishing reports slides no learner can reach and courses that can't be completed. |
| 2 | Scenario outcomes left as template notes, narration heard on the slide | **Fixed.** Each outcome's text is on its own layer and is heard there. The importer leaves the builder's directions out and lists where. Speakers' names stay. |
| 3 | Untranslated slide published in English | **Fixed.** Course B's untranslated scenario and slide title blocked Publish, 11 items in all. Each Fix opened the translation table at its row, or the slide's text in Arabic. B was published once they were translated. |
| 4 | A reveal from a script slide took about 40 actions | **Fixed.** "Make N reveals from this script" built each reveal slide in 4 actions: 5 slides in A and B. Buttons, layers, Close, triggers, narration and the Arabic mirror came with it. |
| 5 | Text running off the slide, with no warning | **Fixed.** Overflow is outlined on the slide and listed in the check, for English and Arabic separately. Shrink to fit, Move the rest to a reveal and Move the rest to a new slide each fixed every case they were used on: 11 boxes and buttons across the three courses. |
| 6 | Layout ignored Script-tab boxes and inserted illustrations | **Fixed** for boxes from the Script tab, which went straight into the layout's text place. **Partly open** on 21 Nov for pictures and video: on a slide whose layout has no picture place, an inserted video still landed over the text, and choosing a layout with a picture place then placed it. Fixed afterwards: a video never covers text (decision 61, ADR 0036). |
| 7 | No logos on a script-started course; layouts covered the logo slots | **Fixed.** The profile chosen at creation filled the brand bar and both logo slots on every course. No layout text met them. |
| 8 | Arabic mirroring not visible | **Fixed.** Layout- and reveal-built slides mirrored by themselves. No slide was marked as not mirrored, and the check listed none. The marker itself is checked by tests. |
| 9 | Script-started course less complete than the starter | **Fixed.** Each course started with the language choice, the client profile and the Arabic course title, all asked for in New project. The first run said the scripts hold the Arabic title. They don't: their cover line is the English title twice, so it is typed at creation. |
| 10 | Importer quality for scripts without markers | **Fixed.** Headings over explanations come in as points with bold headings, and plain lists end where they end. Directions to the builder are left out, and the import lists where. Question slides are named after their questions. A missing Arabic title is named as such. |
| 11 | Pairing only at paragraphs | **Fixed.** The slide that paired into 3 parts in the first run paired into 5 in each language. |
| 12 | Recording list asked for Arabic of segments without Arabic text | **Fixed.** Those rows say "No Arabic text yet: nothing to record". The import named the 7 segments that still have no Arabic recording, instead of taking files for them silently. |
| 13 | AI guide: slide titles and scenarios | **Fixed.** The outline exports each slide's title to copy from, and marks the scenario to keep as it is. The outline written from the guide was accepted as is. |
| 14 | Layers, buttons, selection and paste by hand | **Fixed**, checked by tests (stage AC item AC10). This run built its reveals by command, so it didn't repeat these steps by hand. |
| 15 | Dialogs spilling past their edge | **Fixed.** Every dialog used fitted. New project still widened with a real folder path and a long script name: both are fixed now, and the dialog test covers them at 100%, 125% and 150%, in both languages. |
| 16 | Wording | **Fixed**, except one. Plurals and articles are right, illustrations are named by their display names, clips show as M4A, and the profile's last day is shown spelled out. **Open** on 21 Nov: the profiles folder was still called "Brand kits", a name set as Decided in ADR 0015. Renamed "Client profiles" afterwards, with the user's decision (ADR 0035). |
| 17 | Layers help squeezed beside the timeline | **Fixed.** At 150% scaling the timeline also keeps its rows clear of its header and help. |
| 18 | Outline picker unlike every other | **Fixed.** "Open a file…" uses the app's own open dialog. |

### New findings

Found in this run and fixed before the courses were built again. Each fix came with tests.

| Where | What happened | Fixed by |
| --- | --- | --- |
| Reveals from a script, or from an outline | Long Arabic headings ran out of their buttons on every reveal slide. | Labels that don't fit are shrunk to fit, in each language, in the same step. A button's overflow offers only Shrink to fit. |
| Move the rest to a reveal or a new slide | A box's whole list counted as one block, so only its first paragraph stayed. The More button sat inside the box. | Lists split item by item, and the box ends above the button row. |
| Importer | The repair for a heading split one word early also took the first word of a sentence when a capitalised name came second. | The word moves only when the next word starts the sentence. |
| Importer | "Red Panel:" and "Green Panel:" stayed in a scenario's outcomes. | They are directions to the builder too. |
| Slide list | With a long course, the whole editor window could scroll. | Each slide row's hidden name stays inside its row. |
| Check before publishing | Deleting a layer left its button's trigger pointing at nothing. The check caught it, but Fix only opened the slide. | Fix selects the button and opens Triggers. |
| Script tab | "Make 1 reveals". | "Make a reveal". |

Still open from this run:
- the inserted video on a layout without a picture place (row 6), fixed afterwards by decision 61;
- after a text is edited on the slide, the translation table can take a moment to clear its "missing" mark. It caught up each time and never lost text.

### Effort

| Slide | Actions, first run | Actions, now |
| --- | --- | --- |
| A reveal slide from a script | about 40 | 4 |
| A content slide: layout, then its script into one box | not counted (boxes landed mid-slide) | 7 to 20, with the overflow fix when needed |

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
