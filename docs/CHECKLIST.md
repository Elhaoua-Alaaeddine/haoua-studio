# Checklist

Haoua Studio build checklist, as of 20 Oct 2026 (Phase 1.5 added).

Tick an item (`- [x]`) in the same commit that completes it. Phase 0 and Phase 1 make up the first milestone. Phase 1.5 comes after milestone 1 and before the rest of Phase 2. In the Usability section, the tag on each item says which phase it is due in. Design decisions referenced by number are in `docs/DECISIONS.md`.

## Phase 0: before writing code

- [x] Settle decisions 2 and 10 (Windows, fonts)
- [x] Name the LMS we test on
- [x] Confirm the app name (decision 15)
- [x] Get a SCORM Cloud account (free tier) for package testing
- [ ] Export one existing Storyline course as SCORM and upload it, to see how our LMS shows Arabic interactions today. **Deferred** (22 Oct): the export we have has a built-in expiry date that closes the course on launch
- [x] Run the .story feature inventory
- [x] Create the private repo with `docs/CHECKLIST.md`, `docs/DECISIONS.md`, `docs/INVENTORY.md`, `docs/adr/`
- [x] Add `private/` to `.gitignore`; keep all company material there or outside the repo
- [x] Write the synthetic sample course script (3 to 5 slides, en + ar text) in `samples/`

## Phase 1a: foundations

- [x] pnpm + Cargo workspace with editor, schema, player, lms, packager packages
- [x] Tauri 2 app shell starts on Windows 11
- [x] Tauri security: strict CSP, minimal command allowlist, filesystem scoped to the project folder
- [x] CI: lint, typecheck, Vitest, cargo test, Playwright on every push (since 1 Dec, pushes run only the Linux jobs; cargo test on Windows and Playwright run on tags, weekly and on demand, and in `pnpm verify --fresh`: ADR 0038)
- [x] CI: licence check of the whole dependency tree (player runtime, editor, build tools, Rust)
- [x] Strings externalized in the editor UI from the first screen
- [x] ADR 0001: repo layout and package boundaries

## Phase 1b: data model and storage

- [x] Course schema: course, slides, layers, objects, triggers, variables, quiz, settings
- [x] Stable random IDs for every entity; Y.Map by ID plus Y.Array for order
- [x] schemaVersion and a migration framework with one test migration
- [x] Per-language text fragments (`content.en`, `content.ar`)
- [x] Per-language geometry overrides
- [x] Day-one fields: altText per language, decorative flag, tabOrder, timeline start/end, empty animations list
- [x] Project folder: `<Name>.haoua` manifest (write-once, double-click to open), per-device update logs, snapshots, content-addressed assets
- [x] Device ID generated once per install
- [x] Load: merge all devices' logs plus latest snapshots
- [x] Compaction per decision 13, with ADR
- [x] Per-user undo/redo with Y.UndoManager
- [x] Test: two docs edited concurrently converge after merge
- [x] Export to single file (`.haouapkg`) and re-import (the editor's Project menu got its control on 22 Oct; until then only the backend existed)
- [x] Autosave, plus crash recovery from the update log

## Phase 1c: editor

- [x] Project create/open/recent files
- [x] Slide list: add, delete, duplicate, reorder
- [x] Stage canvas: select, move, resize, multi-select, snapping, zoom
- [x] Text object with TipTap: bold, italic, underline, size, color, alignment, lists
- [x] Text direction controls: course default per language, per-box override, paragraph `auto`
- [x] Image object: import (copied into assets by hash), crop/fit options
- [x] SVG image import
- [x] Shape, button and hotspot objects
- [x] Layers: add, rename, reorder and edit per slide (basic, non-modal)
- [x] Language toggle in the editor to author and preview each language
- [x] "Mirror layout for Arabic" command
- [x] Missing-translation indicator per slide and per object
- [x] Properties panel: geometry, style, alt text, tab order
- [x] Trigger panel: list, add, edit, reorder, delete
- [x] Trigger enabled/disabled toggle (57 disabled triggers in the current courses)
- [x] Variable manager: create, rename, types, default values
- [x] Course settings: stage size, default language, numerals, fonts, pass mark
- [x] Copy/paste of objects and slides within a project
- [x] Keyboard shortcuts for common actions

## Phase 1d: player

- [x] Loads course.json; DOM rendering; stage scaled to fit with letterboxing
- [x] Renders text, image, shape, button, hotspot
- [x] Trigger interpreter (pure module, unit tested): timeline starts, click, timeline ends
- [x] Actions: jump to slide, set variable, show/hide object, submit quiz, open URL
- [x] Show/hide layer actions; open layers saved for resume
- [x] Variables, including references inside text rendered in `<bdi>`
- [x] Player chrome: prev/next, menu, progress, language switch
- [x] Full RTL mirroring of chrome via `dir="rtl"` and logical CSS properties
- [x] Arabic and English player labels, editable per course
- [x] Player settings: restricted menu navigation, resume prompt
- [x] Language switch keeps slide, variables and quiz state
- [x] Numerals via `Intl.NumberFormat` with explicit `-u-nu-` extension
- [ ] Tajawal, Raleway and Montserrat bundled and loaded locally; Arabic shaping verified in WebView2, Chrome, Edge, Safari, Firefox (22 Oct: verified automatically in WebView2, Chrome, Edge, Firefox and WebKit; Safari on a real device is left to the user)
- [x] Keyboard operable, visible focus, logical tab order
- [x] `prefers-reduced-motion` respected
- [x] No external network requests (verified by test)

## Phase 1e: quiz

- [x] Multiple choice (single answer) and true/false
- [x] ASCII IDs for questions and choices
- [x] Feedback correct/incorrect per language
- [x] Result slide: score, pass/fail, retry
- [x] Shuffle answers option
- [x] Input normalization helper for Western, Arabic-Indic and Persian digits (ready for numeric questions)

## Phase 1f: LMS and export

- [x] LmsAdapter interface
- [x] Mock adapter for preview, logging every call and `suspend_data` size
- [x] SCORM 2004 4th ed. adapter (primary), Passed/Failed reporting
- [x] SCORM 1.2 adapter (secondary)
- [x] Starting language from LMS learner preference, else course default
- [x] Resume: slide, variables, quiz state, language, open layers
- [x] `suspend_data`: versioned, compressed, ASCII-safe; 4096-character budget test on SCORM 1.2
- [x] Interactions with ASCII IDs; SCORM 2004 descriptions tagged `{lang=ar}` / `{lang=en}`
- [x] Score, completion, success status, session time
- [x] Safe exit: commit on unload/visibility change, terminate exactly once
- [x] Packager crate: imsmanifest.xml (2004 and 1.2), player bundle, course.json, assets, fonts, zip; image compression (current courses use JPEG quality 80)
- [x] Golden-file tests for manifests and course.json
- [x] Playwright harness with an open-source SCORM API in a test page, both languages
- [x] Package passes SCORM Cloud in en and ar
- [x] **First milestone signed off** on SCORM Cloud and local Moodle 4.5 and 5.3, 22 Oct, after the user's Excel round trip and an audit of every ticked item (`docs/verification/milestone-1.md`). Our real LMS can't be reached yet, so it is in "Before team rollout"

## Before team rollout

Checks that need people, machines or systems we don't have yet. They come after milestone 1 and before the team switches to Haoua.

- [ ] Get a test course and test learner account on our real LMS (moved from Phase 0, 22 Oct)
- [ ] Package passes our LMS in en and ar, and an admin report shows Arabic correctly
- [ ] Usability test with 2 to 3 colleagues: 5 real tasks, watch without helping, fix the top issues (Phase 1's before rollout, then every phase)
- [ ] Test: project survives being copied into a OneDrive-synced folder and opened on a second machine (`docs/verification/two-machines.md`)
- [ ] Timed benchmark: rebuild one existing course and compare against Storyline (moved from Phase 1, 22 Oct: it only means something once Phase 1.5 brings the timeline, animations and voiceovers)
- [ ] Apply a client profile yourself: make one in Client profiles, apply it with its preview, read the report, undo it, apply again and publish; the zip name and the course title in the LMS carry the client's name (stage J2; deferred by the user, 29 Oct, like every manual check until Phase 1.5 is done)
- [ ] Make a copy for a client: the copy opens rebranded, asks for the details the profile lacks, publishes as a course of its own in the LMS, and the original is unchanged
- [ ] Import one of our normal scripts (two columns, no markers) into a new project and check the result: every slide with its title and its codes from the script's numbers, points with bold headings, questions with their right answers and the pass mark, scenarios with each outcome on its layer; read the import's list (stage AD, user, 1 Dec 2026: replaces the native speaker's check of the template's first page)
- [ ] The timeline by hand (stage L): drag bars, their ends, the timeline's end and cue points with the mouse, snapping and Alt; play and scrub a slide and a layer with the Script tab open beside it; the stage at 125% and 150% Windows scaling
- [ ] Animations in a published course on the real LMS and SCORM Cloud, in English and Arabic: fade, fly and float from each side, points one by one, a cue-point trigger and a layer's timeline end; then with Windows' "Show animations" turned off (reduced motion), nothing moves
- [ ] Designer delivers the first 12 illustrations to `docs/guides/illustration-spec.md`, with copyright assigned to us in writing; each gets its row in `docs/licences.md` and replaces the placeholders in the library
- [ ] Icons and illustrations by hand (stage M): the picker's search and arrow keys, outline and filled, colour roles, each motion on the stage and with the playhead; an icon and a placeholder illustration in a published course on the real LMS and SCORM Cloud, in English and Arabic, with Windows' "Show animations" on and off; the zip has `licences/phosphor-icons.txt`
- [ ] Draw-on and blink in Safari on a real Apple device (WebKit passes in our tests)
- [ ] Send the voice studio the recording list with each reviewed script, and ask them to name files as listed (stage AD, ADR 0044); only if they can't, tell Claude Code their own naming, to add to `packages/schema/src/recording-names.json` as the fallback
- [ ] A test with real recordings from the studio (stage N): export the recording list and open it in Excel; import the folder; check the clips' lengths, the points entering with their segments in English and Arabic, the captions' timing, and a language switch mid-slide; then in a published course on the real LMS and SCORM Cloud, the Start overlay when the course opens without a click, sound in WebView2, Chrome, Edge and Safari, and the WebVTT files in the zip
- [x] A native speaker checks the new Arabic player labels: ابدأ (Start) and التسميات التوضيحية (Captions), and the reveal layers' Close button, إغلاق (1 Dec: approved in the native speaker's review of `docs/verification/arabic-labels.html`; the approved text is in `arabic-labels-approved.json`)
- [ ] Test the AI authoring guide with two different AI assistants, one on a free plan, following `docs/verification/ai-authoring.md` (stage O)
- [ ] Phase 1.5 usability test with 2 or 3 colleagues: the five tasks in `docs/verification/phase-1.5-usability.md`, watched without helping, times and top issues sent back to fix
- [ ] Phase 2 usability test with 2 or 3 colleagues: the five tasks in `docs/verification/phase-2-usability.md` (a policy panel, a quiz with review, the client's look, movement and sound, reusing another course)
- [ ] Phase 3 usability test with 2 or 3 colleagues: the five tasks in `docs/verification/phase-3-usability.md` (a captioned video that moves on when it ends, recordings at even loudness with Cancel once, emphasis, a course everyone can use, a format Haoua can't read)
- [ ] Outlines by hand (stage O): export, an assistant's outline imported and built, the review, reveal layers with their narration, and undo, in the real app at 125% and 150% Windows scaling
- [ ] Motion paths and effects by hand (stage R): draw a line and an arc and drag their handles, in English and Arabic, at 125% and 150% Windows scaling; start one at a cue point and one on a click; zoom, grow, wipe, split, bounce and swivel in and out; a fade transition; then in a published course on the real LMS and SCORM Cloud in both languages, also with Windows' "Show animations" off (paths jump to their end, effects fade)
- [ ] Scrolling panels by hand (stage S): a policy slide from the template with a real policy, scrolled by touch on a tablet, with the keyboard, and read through with NVDA in English and Arabic; check that reaching the end enables the button and Next; the scroll bar's side in Edge, Chrome and Firefox in Arabic, and in Safari on a real Apple device; in a published course on the real LMS and SCORM Cloud
- [x] A native speaker checks the scrolling policy template's Arabic instruction text ("الصق نص السياسة هنا…"); its title, panel name and button were confirmed by the user, 3 Nov (2 Dec: checked by the native speaker, kept as it is)
- [ ] Conditions by hand (stage T): build "Next when every point is visited" and an "any of these" rule in the trigger builder, read the sentences aloud with NVDA, and play them in a published course on the real LMS, including resume part-way
- [ ] Music, volume and seekbar by hand (stage U): music with real speakers or headphones, ducking under a real voiceover, mute kept after resume, in Edge, Chrome, Firefox and Safari; the seekbar on a slide with a voiceover, read-only then free; in a published course on the real LMS and SCORM Cloud
- [ ] Expiry on the real LMS (stage U): a learner with progress opens an expired course; the message shows in both languages, nothing closes, and the learner's status, score and resume data are unchanged afterwards; note what the LMS shows for a course that never called Initialize (Moodle 4.5 and 5.3 show nothing and change only their own launch time, ADR 0025)
- [x] A native speaker checks the new Arabic player labels: كتم الموسيقى (Mute music), مستوى الصوت (Volume), الموضع في الشريحة (Position in the slide) and the expiry message, هذه الدورة لم تعد متاحة. تواصل مع المسؤول لديك. (1 Dec: approved in the native speaker's review of `docs/verification/arabic-labels.html`; the approved text is in `arabic-labels-approved.json`)
- [ ] Quizzes by hand (stage V): a multiple response question and a graded checkbox slide built in the editor (each box with a Selected state), two result slides with the second reporting; review in English and Arabic with NVDA, then the Interactions report in the real LMS and SCORM Cloud for both standards
- [x] Install the latest release (0.8.5) on a clean Windows 11 machine and on a colleague's PC: the browser and SmartScreen warnings as `docs/guides/installing.md` describes them, a .haoua file opening by double-click, Help › Copy diagnostics, and uninstalling leaving the projects (release checklist step 7) (6 Dec: the user installed the release of the day, 0.6.0, on another Windows 11 PC, and it passed)
- [ ] Order a code signing certificate (the user, 10 Nov: an OV certificate is being ordered; `docs/guides/code-signing.md`), then sign the next release
- [ ] Set up Cloudflare R2 for updates (the user's choice, 10 Nov), make the update signing key, and switch updates on (`docs/guides/updates.md`); colleagues install that version by hand once
- [ ] A colleague reviews the user guide
- [ ] Navigation and paste by hand (stage W): a slide set to resume and one set to reset, left and revisited in a published course in both languages; Next hidden on a slide with its own button; a slide left out of the menu; then copy a slide with a recording and a picture from one real project into another, closing the first, and read the paste report; check pictures and recordings in the target's published course
- [x] A native speaker checks stage V's Arabic: the button مراجعة الاختبار (Review quiz); the review lines are player labels, approved in the review of 1 Dec (8 Dec: the button approved. The writers' guide's sentences moved to "Optional, not needed for rollout")
- [ ] The nine course fonts in Safari on a real Apple device, Arabic letters joining in Tajawal, Cairo and IBM Plex Sans Arabic (left to the user in I4)
- [ ] Screen readers by hand (stage X): NVDA with Chrome and Edge, and VoiceOver with Safari on a real Apple device, in English and Arabic, through the sample and a quiz with review: each slide announced by number and title, focus after Next, after a slide's own button and after closing a layer and a feedback layer; the bar, menu, choices, seekbar and volume read with their names and states
- [ ] Read `docs/verification/wcag-2.2.md` with someone who knows WCAG, and test a published course with the browser zoomed to 200% and 400% (stage X), on the real LMS in Chrome, Edge and Firefox; in Safari on a real Mac, note what zooming does (the slide is expected to keep fitting the window there), and pinch zoom on an iPad
- [ ] Pausing by hand (stage X): pause and play a slide with a real voiceover, music and a looping icon, in Chrome, Edge, Firefox and Safari; Space with focus on the slide and on a button; a slide that moves on by itself waits; in a published course on the real LMS
- [x] A native speaker checks the new Arabic player labels: إيقاف مؤقت (Pause) and تشغيل (Play) (1 Dec: approved in the native speaker's review of `docs/verification/arabic-labels.html`; the approved text is in `arabic-labels-approved.json`)
- [ ] Video by hand (stage Y): add a real video from one of our courses (MP4), with an Arabic version and caption files in both languages, one of them a .srt; play, pause, move the seekbar and switch language in the preview; a video started by a button; then in a published course on the real LMS and SCORM Cloud in Chrome, Edge and Firefox, and in Safari on a real Mac and an iPhone or iPad (our tests can't play MP4 in WebKit, and move through a video in Chromium only)
- [ ] Publish a course with the largest videos we have and note the time it takes (stage Z: files now stream into the zip from disk; a 500 MB package took 6 MB of memory instead of 506 MB)
- [ ] Ask the video team which formats our source videos are in (stage Z converts MOV, AVI, WMV and MKV with H.264 inside; HEVC from phones and VC-1 from old WMV need a decoder added, which the user agrees first)
- [ ] Emphasis by hand (stage AA): each of the five effects on a button, a picture and an icon, played a set time after it appears and by a cue point, in English and Arabic; in a published course on the real LMS and SCORM Cloud, with Windows' "Show animations" on and off (off: only the colour pulse plays)
- [ ] Legal advice on decoding patents (H.264, AAC, and HEVC or VC-1 if added) before Haoua is sold or given outside the company (stage Z, ADR 0031: encoding is Windows' own; decoding is FFmpeg's)
- [ ] Converting by hand (stage Z): a real MOV from the video team and a long studio recording (30 minutes or more) on a colleague's PC, watching progress and pressing Cancel once; listen to two recordings from different sessions one after the other for even loudness; check a converted video and recording in the published course on the real LMS
- [x] On a Windows 11 N edition, if the company has any: without the Media Feature Pack, Windows' encoders are missing and converting fails; note what the author sees (stage Z) (6 Dec: skipped, the company has no N edition PC)
- [ ] States and the course background by hand (stage Q): hover and pressed on a dark and a light button with the mouse and the keyboard, the visited tick in English and Arabic with NVDA, a modal layer and a layer that pauses the slide; a background with a brand bar and a client logo slot, then apply a profile and check every slide, hide it on one slide; in a published course on the real LMS and SCORM Cloud, including resume after closing mid-course
- [ ] Try Haoua's AI connection in Claude Desktop on a Free account (stage P): Help › AI assistants…, turn it on, Add to Claude Desktop, confirm in Claude; ask Claude to read the guide, export the open course, check and import an outline; note whether Free accounts can install the extension at all, and what Claude shows
- [ ] Try Haoua's AI connection in LM Studio with a local model (stage P): Add to LM Studio (or copy the setup into its mcp.json), confirm; ask the model to check and import an outline; nothing should leave the PC
- [ ] cmi5 on our real Moodle (Phase 4), once our Moodle team has installed the cmi5 Launch Link plugin, a cmi5 player and an LRS (`docs/guides/moodle-cmi5.md`): publish a real course as cmi5, take it in English and Arabic, pass, fail and pass again, leave with Exit course; check the plugin shows the AU satisfied with the grade, and the LRS has the statements with every question in both languages; then the same package in SCORM Cloud
- [ ] Detailed tracking to a client's real LRS (stage 4E): a write-only key from the client in their client profile, a SCORM package with "Also send detailed tracking to an LRS" in our LMS; check the LRS has the statements as the LMS learner ID and that the key can't read anything
- [x] A native speaker checks Phase 4's Arabic: الخروج من الدورة (Exit course), and the message after a reload, انتهت جلسة هذه الدورة. أغلقها ثم افتح الدورة مرة أخرى من نظام إدارة التعلّم. ستتابع من حيث توقفت. The LRS copies' category (24 Nov), which a client sees in their LRS: its name, نسخة من سجل نظام إدارة التعلّم (Copy of the LMS record), and its description, نسخة مما أبلغت به الدورة نظام إدارة التعلّم. السجل المعتمد في نظام إدارة التعلّم. Phase 5's: (يُفتح في نافذة جديدة) ((opens in a new window)), read out after each link; لم تَعُد لديك محاولات. (You have no attempts left.), in place of Try again after the last attempt; the timed quiz's words: الوقت المتبقي (Time left), بقيت ٥ دقائق. and بقيت دقيقة واحدة. (heard at 5 and 1 minute), انتهى الوقت. الأسئلة التي لم تُجب عنها تُحسب خاطئة. (Time ran out…), and the more-time dialog: أوشك الوقت على الانتهاء, هل تحتاج إلى وقت إضافي؟ يمكنك الحصول على ما يصل إلى {minutes} دقيقة في المجموع., نعم، أريد وقتاً إضافياً, لا، شكراً; and the accessibility statement (ADR 0042): إمكانية الوصول (Accessibility) and its lines in the player's labels (`statementAim` to `statementContact`), إغلاق (Close); the new kinds of question: اختر… (Choose…), اكتب رقماً (Type a number), إجابتك (Your answer), لم يوضع بعد (Not placed yet), and what screen readers hear while dragging from the keyboard (`pickedUp`, `placedIn`, `putBack`, `pickedUpInOrder` and `movedTo` in the player's labels). 1 Dec: approved in the native speaker's review of `docs/verification/arabic-labels.html`, with nine changed to the speaker's wording: الوصول for Accessibility (also in `statementAim`, with المحتوى الرقمي for web content), Space written as Space (`statementKeyboard`, `pickedUp`, `pickedUpInOrder`), and minutes by Arabic number rules (`statementTimed`, `statementNotExtended`, `moreTimeText`; ADR 0043). `pnpm labels:arabic` now lists only those nine, for a last look.

## Before sharing the code

- [ ] If the repository is ever shared outside the company (a sale, a portfolio, open source), publish a fresh copy without its history: two pushed commit messages from stage AC quote fragments of the company's scripts, and pushed history is never rewritten (user, 21 Nov)

## Phase 1.5: competitive core (after milestone 1, before the rest of Phase 2)

### Brand kits and rebranding
- [x] Colour roles in the schema (primary, secondary, accent, text-accent, plus body text and background), usable by text, shapes and icons, with a migration from fixed colours (ADR 0015; stage J1, before the script importer). Text, runs of text, fills and borders use them, icons and illustrations since stage M, and the player's own accent since J2
- [x] Starter templates and the sample course use colour roles, not fixed colours
- [x] Client profile (brand kit): client logo slot plus our logo slot (each with per-language variants), colour roles, optional fonts, the client's default LMS standard and default company details; one file per client in a shared folder chosen in Settings (the folder is chosen in the Client profiles dialog, and fonts are those Haoua ships: user, 29 Oct)
- [x] Apply a brand kit to a course in one step, with a preview before applying
- [x] Company details as bilingual course variables (client name, policy names, IT support email), insertable in any text and in the course title; the published zip name and manifest title use the resolved title
- [x] "Make a copy for a client": duplicate, apply kit, fill company details, publish
- [x] Placeholders kept as typed by a script import become company-detail references when a project opens, with no re-import (user, 26 Oct)
- [x] Pre-publish check warns about fixed colours that bypass the brand kit (once a profile is applied; white and black aside)
- [x] Contrast warning: applying a kit and the pre-publish check warn about text whose contrast with what is behind it is below 4.5:1, with a Fix link; never a block, never an automatic colour change (user, 22 Oct)

### Animation engine, layouts and illustrations
- [x] Entrance/exit animation engine: fade, fly and float first (moved from Phase 2); directions mirror in Arabic (fly in from the left becomes from the right)
- [x] Timeline UI, as in Storyline (moved from Phase 3, 22 Oct): a row per object, bars for when each appears and disappears, a playhead, drag to change timing, cue points; the slide's length, and so its timeline-end triggers, follow the timeline (cue-point trigger events came with it, and layers have their own timelines: user, 29 Oct; ADR 0018)
- [x] Named animation presets (e.g. "points appear one by one"), respecting `prefers-reduced-motion`
- [x] Named slide layouts (e.g. title with three points and an illustration) that mirror for Arabic
- [x] Icon library based on Phosphor (MIT), outline and fill, recoloured through colour roles, with a searchable picker (stage M, ADR 0019; brand logos left out)
- [x] Icon motion presets that work on any icon: sway, pulse, float, draw-on, swap (an open padlock closing); still under reduced motion, a swap changing at once (stage M, ADR 0019)
- [ ] Curated animated security-awareness illustrations with part-based motion, drawn by a designer to our spec; first 12 as agreed 21 Oct (gavel, scales, hook, envelope, social post, browser, USB stick, key, eye, wireless waves, Confidential stamp, ID badge at a door reader). Stage M built the format, the importer, the library, part motion (with blink, for the eye) and the player, tested with two placeholders of our own; the spec is `docs/guides/illustration-spec.md`. The drawings wait for a designer (Before team rollout)
- [x] Licences for every icon and illustration recorded (`docs/licences.md`; a test fails if a library illustration has no row; packages with icons carry Phosphor's MIT notice)

### Script importer
- [x] Import a two-column English | Arabic script (.docx): slides, titles and each slide's full narration (New project › A Word script, or Project › Import script…; ADR 0017)
- [x] Quiz import: questions, choices, correct answer ("Correct Answer" in English, green text in Arabic) and the pass mark from the results row
- [x] Scenario import: options and their outcomes as layers (each outcome layer asks the author to write it; the script's outcome is in the Script tab)
- [x] Segments: each slide split into bullets and paragraphs with stable IDs (Script tab, pairing view, Put on slide and dragging)
- [x] Script-writing convention for our writers: line markers, the same in both columns, a Word template (.dotx) with the table set up, and a one-page guide; scripts without markers still import, with anything uncertain flagged
- [x] Company-detail placeholders in scripts ({ClientName}, {ITSupportEmail}) become variable references, so one script serves every client (to course variables of that name now; others stay as typed and block publishing until J2's company details take them over)
- [x] **Value check** after the script importer: one real course from a real script with the importer and templates, timed against Storyline, before stages L to O (done by the user after stage K, 27 Oct: "it works well for what Haoua can do today"; the timed comparison with Storyline is the timed benchmark in Before team rollout)
- [x] Import report: what was imported and what needs attention

### AI authoring (rules document and outline file first, MCP later)
- [x] Course-outline format: named layouts, presets, icons, colour roles and segments, never pixel positions (ADR) (stage O, ADR 0016: also illustrations, narration timing and click-to-reveal layers)
- [x] Outline import: validates, builds slides including Arabic mirroring, reports problems in plain language (messages quote the text and say where, to paste back to the assistant)
- [x] Verbatim check: each on-screen text is found in its slide's script leniently (whitespace, tatweel, invisible marks, diacritics, alef, yaa and taa marbuta variants, quote styles) and replaced by the script's exact span; anything that matches nothing is flagged, not imported
- [x] Review screen: each on-screen point shown next to its source in the script
- [x] Export an existing course as an outline, so an AI can revise it (with each slide's script and codes)
- [x] AI authoring guide generated by Haoua (format, layouts, presets, icons, current client profile's colours), never hand-written; it tells authors not to paste confidential client material into AI services their company hasn't approved (under 24,000 characters; the copy in `docs/guides/ai-authoring-guide.md` is checked against the code, `pnpm guide` writes it)
- [ ] Tested end to end with at least two different AI assistants, including one on a free plan (a manual step: in Before team rollout, with `docs/verification/ai-authoring.md`)
- [x] MCP server bundled with Haoua, so AI apps on the same computer can work on an open project (stage P, 22 Nov, ADR 0037: `--mcp` over standard input and output, a named pipe for the current user to the open window, no network port; off until turned on behind a warning; each app asked once, listed with Remove; the guide and the check work without the window; import only through Haoua's review, a new project only through New project; client profiles can rule AI out; setup for Claude Desktop and LM Studio, copied setup for other apps; tested with our own MCP client in `pnpm test:app`)

### Voiceovers and captions (recorded elsewhere; Haoua never generates audio)
- [x] Audio playback per slide and per layer in the player (moved from Phase 3), with a Start overlay when the browser blocks sound (stage N, ADR 0020; a language switch carries on from the segment being heard)
- [x] Recording list export (Excel) for the voice studio: segment ID, English and Arabic text, file name to use
- [x] Recording folder import: clips matched to segments by file name (our convention, ranges such as S04_02-03_en.mp3, plus the studio's existing pattern) and placed on their slide or layer (stage N: on the layer each segment is heard on; the studio's pattern goes in `recording-names.json` once it is known, Before team rollout)
- [x] Animations tied to clip starts, not fixed seconds, so the Arabic version re-times itself to the Arabic audio; clips and clip-tied starts shown on the same timeline (points enter as their segments are heard)
- [x] Unmatched files and segments without audio listed after import
- [x] Captions from each clip's script text, split into readable lines, in both languages (in a strip between the slide and the bar; a CC button whose choice is kept in the resume data; WebVTT in the package)

## Phase 2: quizzes, advanced layers, states, animations

- [x] More entrance/exit animations: zoom, grow, wipe, split, bounce, swivel (fade, fly and float are in Phase 1.5; stage R, ADR 0022: wipe, fly and float sides logical, split the same in both languages, every effect a fade under reduced motion, seven new presets)
- [x] Motion paths (line and arc), started on timeline start or a cue point (stage R, ADR 0022: or by any trigger's "move along" action, as in Storyline; drawn with end and curve handles on the stage, marked on the timeline, played by the playhead; mirrored in Arabic when the object's layout is, switchable per path; at the end at once under reduced motion)
- [x] Scrolling panels (stage S, ADR 0023: any objects, scrolled by wheel, touch, keys and screen readers as a named region; the scroll bar on the left in Arabic, measured in all three engines; "when the learner reaches the end" trigger event; Next shows as disabled while its triggers' conditions don't hold; the scrolling policy template; in the outline format as "scrolling")
- [x] Slide transitions (fade) (stage R: the slide fades in over the one before, kept under reduced motion)
- [x] Layers, advanced: modal layers, hide other layers, layer timelines (layer timelines done in stage L; the rest in stage Q, ADR 0021: new layers hide the others, and a layer can pause the slide)
- [x] Object states: normal, hover, down, selected, visited, disabled (all states in the current courses are built-in); custom states later (stage Q, ADR 0021: buttons, shapes and text, looks in colour roles, shown on the stage while edited; "down" is called pressed)
- [x] Built-in state behavior for buttons and choices (stage Q: automatic hover, pressed and disabled looks, lighter on very dark buttons; a visited tick at the inline end, with words for screen readers, on buttons that show a layer; a click selects or visits; lasting states resume. Choices keep their native radio buttons and answer marks)
- [x] Trigger events: state changes, variable changes, layer timeline events (state changes, with a "change state" action, done in stage Q; layer timeline events in stage L; "when a variable changes" in stage T, ADR 0024)
- [x] Trigger conditions with AND/OR (stage T, ADR 0024: "all of these" or "any of these", one level; conditions on variables and on objects' states, Visited included; click to reveal with Next after every point, in one click)
- [x] Multiple response questions (1 of 5 courses) (stage V, ADR 0026: checkboxes, all or nothing; SCORM 2004 IDs joined by [,], SCORM 1.2 letters joined by commas, checked in Moodle 4.5 and 5.3)
- [x] Quiz review slides (3 of 5 courses) and more than one result slide per course (stage V: Review quiz on result slides, the right answers shown unless turned off; each result slide scores its own questions, one reports to the LMS, chosen in Course settings)
- [x] Custom checkbox/button interactions graded through variables and states (1 course) (stage V: any slide graded by conditions on states and variables, reported as an interaction, checked in Moodle 4.5 and 5.3)
- [x] Background music track with a mute toggle in the player (replaces JavaScript) (stage U, ADR 0025: one track for both languages, looping across slides, started by the first click or the Start overlay, lowered while a voiceover plays; the mute holds for the course and on resume)
- [x] Volume control and seekbar in the player bar (moved from Phase 3, 3 Nov) (stage U: both mirrored in Arabic; the seekbar moves through the slide's timeline, voiceovers included, and is read-only until the slide has played once, kept on resume, unless the course makes it free)
- [x] Course expiry date setting (replaces JavaScript): an expired course says "This course is no longer available. Contact your administrator." in the learner's language and never closes silently (stage U: in both languages, the learner's first; the last day on the learner's device clock, as Storyline did; from the client profile too; the LMS is never called, so its data never changes, checked against the alternative in Moodle 4.5 and 5.3)
- [x] Course background (replaces slide masters; user, 3 Nov): a layer shown behind every slide, with pictures, shapes in colour roles and logo slots, so a client's logo and brand bar appear on every slide after applying a profile; "Hide background" per slide (stage Q, ADR 0021: pinned at the top of the slide list with a banner while edited; in the outline format as `hideBackground`)
- [x] Branching and slide-level properties (revisit behavior, restricted menu navigation) (stage W, ADR 0027: resume or reset when revisited, Previous/Next/Submit hidden per slide, left out of the menu; branching is triggers and conditions, stages T and V; restricted menu navigation since Phase 1)
- [x] Copy/paste between projects (stage W, ADR 0027: objects, slides and layers with their pictures, recordings, script, triggers, variables and company details; reporting IDs and script codes renumbered only when taken; a paste report for what couldn't be kept)
- [ ] Deferred, unused in the current courses: fill-in, matching, sequence, drag and drop, hotspot and numeric questions

## Phase 3: accessibility, media, timeline

- [x] WCAG 2.2 AA audit of the player in both languages (stage X, ADR 0029: axe-core on every push over the sample in English and Arabic in three browsers, layers, quiz feedback, results and panels, and the editor's screens; every A and AA criterion reviewed in `docs/verification/wcag-2.2.md`. Its two findings are fixed, 12 Nov: a play/pause button with Space, and zoom that enlarges the slide with scrolling, checked in Moodle 4.5 and 5.3)
- [ ] Screen reader testing: NVDA + Chrome/Edge, VoiceOver + Safari, in en and ar (a manual step: in Before team rollout, stage X)
- [x] Focus management on slide change and layer open/close (stage X: the new slide announced by number and title; focus kept when it can be, else on the new slide; back to the opener when a layer closes; never moved while the course's page lacks focus)
- [x] Accessible names for all controls, per language (stage X: axe checks names in both languages in the player and in the editor; editor rows and language buttons now start with what they show)
- [x] Color contrast checker in the editor (stage X: Properties warns while a text box is selected, with the pre-publish check's own measure; the pre-publish check since stage J)
- [x] Captions (WebVTT) for video, per language (stage Y, ADR 0030: imported from WebVTT or SubRip files for each language, kept in the course, shown in the caption strip with CC, written as WebVTT in the package; the check before publishing warns about a video with sound, or a voiceover, that has no captions in a language. Today only 1 of 60 caption files is Arabic)
- [x] FFmpeg/ffprobe as LGPL sidecar; probe, transcode, normalize audio (stage Z, ADR 0031: our own build of FFmpeg 9.0.2, FFmpeg's code only, LGPL 2.1, made on CI with MSVC and kept with its exact source as a release of our repo; run only once its checksums match; video other than a playable MP4 converted to MP4, recordings to 48 kbit/s mono AAC and music to 96 kbit/s stereo, loudness evened out to -16 LUFS; progress and Cancel; the source next to each installer and in the notices)
- [x] H.264/AAC encoding path that respects licensing (e.g. OpenH264 or OS encoders) (stage Z: Windows' own Media Foundation encoders, h264_mf and aac_mf, so Haoua ships no encoder; decoders limited to H.264, AAC, MP3 and PCM, HEVC and VC-1 opt-in; decoding patents need legal advice before Haoua is sold, in Before team rollout)
- [x] Cue-point trigger events (moved into stage L at the user's request, 29 Oct)
- [x] Video object with controls and captions (stage Y, ADR 0030: MP4 with a version per language and a poster frame; plays with the timeline or when a trigger plays it, with "play a video" and "stop a video" actions; the bar's play/pause, seekbar, volume and CC are its controls; in the outline format and the AI guide by file name. Playback tested in Chromium and Firefox, and in the real app; other formats wait for FFmpeg)
- [x] Seekbar in player chrome (moved to Phase 2 and built in stage U, ADR 0025)
- [x] Emphasis animations (1 of 5 courses) (stage AA, ADR 0032: pulse, grow and return, spin, teeter and colour pulse on an object while it shows, a set time after it appears or by an "Emphasise" trigger action, at a cue point or on a click; added to the object's own transform; with reduced motion only the colour pulse plays; in the outline format as "emphasis")

## Release 0.2.0 and the dry run (after Phase 3)

- [x] Windows without its media encoders (Windows N without the Media Feature Pack): the app looks for them before converting, says what to install, lets an MP4 browsers play and WAV, MP3 and M4A sound in as they came, and everything else works; tested with a faked system folder and the in-memory platform (ADR 0033)
- [x] Release 0.2.0 with `pnpm release`: unsigned, updates off, with the FFmpeg source, the notices, the guides and release notes (`docs/releases/0.2.0.md`) (19 Nov: built from 8c3ad60 and tagged v0.2.0 after lint, typecheck, unit, Rust, e2e, real-app and Moodle 4.5 and 5.3 runs passed; installer 7.9 MB, SHA-256 1ef23b50…7cb6; first launch 2.98 s, later 1.54 s)
- [x] Stage AB: a full dry run with real material, three courses through the app, published and taken as a learner; gaps in `docs/verification/dry-run.md` (19 Nov: two courses by the script importer, one by the AI path; SCORM 2004 and 1.2, 72 learner runs on Moodle 4.5 and 5.3 in three browsers, all completed and passed; 18 gaps, 3 that block a correct course)
- [x] AC1: the results slide lets learners reach what follows; the check finds unreachable slides and courses that can't be completed (outline-built courses too) (errors for slides nothing reaches and for a course whose reported result slide is missing or unreachable; a warning for slides only the menu reaches; the outline dialog builds on a copy and lists them before building)
- [x] AC1: scenario outcomes go onto their layers, heard there; the check warns about outcome narration on the base timeline
- [x] AC1: template placeholder text on any slide or layer is an error at Publish (the templates' notes were already errors on every layer; their default labels, "Point 1" and "Option A" in both languages, are now too)
- [x] AC1: missing Arabic blocks Publish in a bilingual course, each item opening the translation table there; a one-language course setting (decision 59, ADR 0034) (schema 16; a picture with a shared version is no longer counted as missing in the other language)
- [x] AC2: unconverted recordings marked, warned about, and converted on a PC with Windows' encoders (decision 58) (`unconverted` on the asset, a warning with the file's size; on opening a project with the encoders present, each file is converted in the progress panel with Cancel and swapped in for every clip and the music; tested in the browser and in the real app)
- [x] AC3: make a reveal from a slide's script (the Script tab's "Make N reveals from this script": each part that is a heading over its explanation in both languages becomes a button and its layer through the outline's builder, with Close, triggers, Next once each is opened, narration heard on its layer and the Arabic mirrored; the rest stays on the slide; up to 4)
- [x] AC4: text that doesn't fit, per language, with one-click fixes
- [x] AC5: layouts place Script-tab boxes and inserted illustrations, and keep logo slots clear (illustrations and videos fill picture places; a box put from the Script tab, an inserted picture, illustration or video take a free place when the slide has a layout; logo slots sit below every layout's text; the outline's reveal row ends above them)
- [x] AC6: script-started courses get the starter's background, a language-choice slide, the Arabic course title, and a profile at creation (new courses get a brand bar and logo slots in the bottom corners, mirrored and decorative; a script-started course starts with the language choice; New project asks for the title in the other language and a client profile; Insert › Logo puts a slot in its corner)
- [x] AC7: importer quality for scripts without markers; pairing at line breaks
- [x] AC8: Arabic mirroring made visible (a warning per slide with objects placed by hand still in their English place, and a ⇄ marker in the slide list, centred objects and same-in-both labels aside; a copy pasted onto another slide follows the shared position; Mirror › Every slide includes the course background)
- [x] AC9: the AI guide's titles and scenarios (the outline exports each slide's "slideTitle", which a title may be copied from with no "source"; leaving "title" out keeps it; a slide marked "scenario" stays as exported)
- [x] AC10: dialog widths with a test at 100%, 125% and 150% in both languages; layer, button, selection and paste details; recording-list rows without Arabic; wording; outline file picker (the outline opens through the app's own dialog; the profile's last day is also spelled out, since Windows orders the date its own way; the timeline keeps its rows at 150%; the "Brand kits" folder keeps its Decided name)
- [x] AC11: the flaky video timing test; first-launch margin (the video test no longer depends on timing: 10 repeats of both video specs passed; first launch on this PC 1.25 to 1.44 s, later 1.06 to 1.26 s: the text editor is its own chunk, fetched after the first frame, so start-up runs a third less script; overflow outlines are measured after the slide is painted, not in a forced layout; Explorer drop listeners are set once; `measure-startup.mjs` waits with a plain selector, since Playwright's role query added about 0.3 s on the page's own thread. The 2.98 s was the first run of a freshly installed exe: a cold first run here still takes about 2.6 s)
- [x] AC12: the dry run again; `docs/verification/dry-run.md` shows each finding fixed or open (21 Nov: the same three scripts through the release build of the AC code, published both ways, 72 learner runs on Moodle 4.5 and 5.3 all completed and passed, every one reaching the slide after the results; 16 of 18 gaps fixed, 1 partly open (a video on a layout without a picture place), 1 open (the Decided "Brand kits" folder name); 7 new findings fixed during the run)
- [x] Release 0.3.0 with `pnpm release`: unsigned, updates off, with stage AC's fixes and stage P, the FFmpeg source, the notices, the guides and release notes (`docs/releases/0.3.0.md`) (22 Nov: built from a4eea3e and tagged v0.3.0 after lint, typecheck, unit, Rust, e2e, real-app and Moodle 4.5 and 5.3 runs passed; installer 7.7 MB, SHA-256 04a898c1…8c8f; first launch 1.95 s, later 1.06 s; `--mcp` checked in the release build, which runs without a console)

## Phase 4: remaining standards

The full .story importer is dropped (user, 3 Nov): courses are rebuilt from their Word scripts. A smaller .story salvage tool is in the backlog until the user decides, after the timed benchmark.

- [x] 4A: one tracking layer between the player and the adapters; SCORM's calls proved unchanged (23 Nov: snapshots of every SCORM call for the sample course, the quiz course with a retry, and a returning learner, taken before the layer and unchanged after; slides left and answers in both languages go to adapters that take them and to sinks; `pnpm verify --fresh` passed every step)
- [x] 4B: cmi5 as a third Publish choice and a client profile standard; `cmi5.xml`; launch with the one-time token in memory only, launch data, language preference; resume in the State API; moveOn, mastery override, Review and Browse; "Opens in a new window"; Exit course with a return address; statements queued, retried and sent on close (24 Nov: unit tests against an LMS and LRS in memory; the packaged sample launched as cmi5 in Chromium, Firefox and WebKit with a fake cmi5 LMS: Arabic preference, answers in both languages, completed and passed, Exit course, a reload, a dropped connection, the page going away, resume; Publish asks for the domain and writes the tracking section; `pnpm verify --fresh` passed every step)
- [x] 4C: statements in both languages with the learner's language: quiz answers, slides seen with time, scenario choices, video progress; Standard and Detailed per course with the client profile's default and the list at Publish; activity IDs from internal IDs on the `TrackingDomain` (24 Nov: slides seen with their time, scenario choices from marked slides (schema 17) and the xAPI Video Profile's statements, sent at the Detailed level only; Publish and the user guide list what each level sends and what is never sent; the client profile's default level; tested in units, in the editor and in three browsers; `pnpm verify --fresh` passed every step)
- [x] 4D: Docker harness with the SQL LRS, CATAPULT's Content Test Suite and player, and Moodle 4.5 and 5.3 with the cmi5 Launch Link plugin, images pinned by digest; in `pnpm verify` and the CI job for tags (24 Nov: ADL's Content Test Suite passes four learners with no cmi5 rule broken; Moodle 4.5 and 5.3 with the plugin, ADL's player and the SQL LRS, unchanged plugin; the suite found two real bugs in the cmi5 adapter, both fixed with unit tests; `pnpm verify --fresh` passed every step; `docs/verification/cmi5.md`)
- [x] 4E: "Also send detailed tracking to an LRS" for SCORM and cmi5 packages: a write-only key per client profile, the LMS's learner ID, the LRS never affecting the course or SCORM, unsent statements kept per learner and course (at most 500, 30 days) (24 Nov: tested in units, in Publish, and in three browsers in the SCORM test LMS with a fake client LRS: statements as the LMS learner ID, SCORM's result unchanged, statements kept while the LRS was down and sent on the next visit; a failing LRS can't change SCORM's calls; `pnpm verify --fresh` passed every step)

Follow-ups after Phase 4 (user, 24 Nov):

- [x] Learner identity: what ADL's Moodle plugin and Moodle's SCORM player send, said exactly in Publish, the user guide and the Moodle team guide; pseudonyms instead of learner IDs for the LRS, per client profile (24 Nov: read from the plugin's code at 9c7d90da and Moodle's SCORM code, then checked in the Moodle harness on 4.5 and 5.3: the cmi5 actor is only the username, and an LRS build's statements carry exactly the username, `sara.ali@client.example` included; pseudonyms tested against FIPS and RFC 4231 vectors, Node's crypto, and in Publish with Find pseudonyms; `pnpm verify --fresh` passed every step)
- [x] A held fail reaches the LMS before terminated when the learner closes the window or tab (24 Nov: the page going away is told to the adapter on pagehide, and everything starts at once in keepalive requests; tested in units and in three browsers with a real local LMS server, the tab closed in Chromium and left for another page in Firefox and WebKit, whose Playwright builds send nothing from a closed tab; the old code failed both)
- [x] The LRS option also sends completion, pass or fail and score, marked as copies (24 Nov: tested in units, in Publish's list, in three browsers in the SCORM test LMS and in Moodle 4.5 and 5.3; SCORM's calls compared with a broken LRS and without one; `pnpm verify --fresh` passed every step)
- [x] CATAPULT's images fully reproducible: our own lockfiles, made once, committed, installed with npm ci (24 Nov: `node scripts/cmi5/cmi5.mjs lock` made them in the same node images; both images built without cache from them, and ADL's suite passed all four runs)
- [x] While CI is paused, the pre-push hook also runs Playwright in Chromium when a push changes player or app code (24 Nov: `scripts/pre-push-e2e.mjs` with unit tests; it ran on the two pushes after it, 320 and 321 passed)
- [x] Release 0.4.0 with `pnpm release`: unsigned, updates off, with Phase 4 and its follow-ups, the FFmpeg source, the notices, the guides and release notes (`docs/releases/0.4.0.md`); `docs/verification/final-checks.md` brought up to 0.4.0 with Phase 4's checks in its sittings (26 Nov: built from 8cbf19f and tagged v0.4.0 after `pnpm verify --fresh` passed every step: unit 839, Playwright 540 in all browsers, real app 12, cmi5 conformance 4, Moodle 4.5 and 5.3 28 each. The installer is 7.7 MB, SHA-256 1e2b3709…2b07ea. First launch 1.73 to 1.76 s on repeats, 2.67 s straight after the build; later launches 1.14 to 1.28 s)

## Phase 5: everyday editing, quizzes and new question types

Approved 29 Nov 2026 (ADR 0041, decision 67; `docs/proposals/phase-5.md`). Built in this order.

- [x] 5A1: hyperlinks in text, per language (`https`, `mailto` or a company detail), opening a new window, announced to screen readers; the check, the translation table, the outline and the Word importer (29 Nov: Ctrl+K and the toolbar's link button; a link to `{PolicyURL}` resolves on export like any detail, without the direction marks Arabic text gets; links keep the text's colour, underlined, and are plain text in a button or clicked text; Publish blocks unopenable links and warns about http, links in one language only and links in clickable objects; Excel shows linked words in link blue with the addresses in a hidden Links column; outlines show `[words](address)` and keep a link only when the script has its address; the Word importer reads hyperlinks and HYPERLINK fields. Tested in units, Rust, and Playwright in three browsers: the editor, a new window from a published course, Tab and axe in both languages)
- [x] 5A2: find and replace in both languages (Arabic matched leniently, "Exact Arabic" to turn it off), the translation table included; references, reporting IDs and codes untouched; the script found, never replaced (29 Nov: a Find tab beside the stage, Ctrl+F and Ctrl+H; this slide or the course, either language or both, match case, whole words; results go to their slide, object and language; Replace and Replace all, one undo step, the new words taking the formatting of the first character they replace; the translation table's find box and Replace in the rows shown. Tested in units and in Playwright)
- [x] 5A3: groups, one level (schema 18), shown, hidden and animated as one, mirrored as a unit (29 Nov: Ctrl+G, Ctrl+Shift+G and the stage menu; a group is an object of its own kind holding its members' bounds; moving and resizing it moves and scales them; a click picks the group, a double-click a member; members drawn inside the group in the player, so show, hide and animations apply to them all; copy, paste, delete and arrange keep them together. Tested in units and in Playwright)
- [x] 5A4: align and distribute, in logical directions, applied to the language on the stage (29 Nov: Properties' Align buttons for one object (to the slide) or several (to their bounds); start is the left in English and the right in Arabic; distribute across or down for three or more. Tested in units and in Playwright, in both languages)
- [x] 5A5: format painter and animation painter, colour roles kept (29 Nov: in the bar above the slide for the selected object, once or kept with a double-click, Esc stops; the format painter gives box style, states, and text formatting and alignment in each language, links kept; the animation painter gives entrance, exit and emphasis; inside a text box, the toolbar's painter gives formatting to the next words selected. Tested in units and in Playwright)
- [x] 5A6: a table object: structure shared by both languages, cell text per language, columns right to left in Arabic, real table markup, cells in the translation table (29 Nov: Insert › Table, three by three; double-click a cell to write in it; Properties sets rows and columns (up to 20 and 8), header row and column, the header fill and column widths; a real table with header cells in the player, its columns right to left in Arabic; each cell is a row of the translation table, searched by find and replace and checked for a missing language; an outline can put a table in the place for points. Tested in units and in Playwright)
- [x] Stage 5A verified: `pnpm verify --fresh` passed every step (29 Nov, 25.6 minutes: unit, Rust, Playwright in three browsers, the real app, cmi5 conformance, Moodle 4.5 and 5.3)
- [x] 5B1: question banks in their own tab, draw slides, the draw kept through resume and a language switch, reported for drawn questions only (29 Nov: a Question banks tab beside the slide list; questions made there or moved in from the slide list, and back; Copy bank and Paste as a new bank, also into another project; More kinds of slide › Questions from a bank, its Draw tab giving a count or all from one bank or several, shuffled or not; the player draws once per attempt, again for Try again, never asking a question twice; the draw saved for resume as two characters a question, and choices now saved as their places, so the biggest course with 20 drawn questions more still fits SCORM 1.2; Publish blocks a draw with no bank or too few questions and warns of an empty bank; outlines list banks and draws read only; `[BANK] Name, draw 5` in the Word script. Tested in units and in Playwright)
- [x] 5B2: attempt limits on result slides, kept in the resume data, failed reported at the last attempt (30 Nov: the Result tab's Attempts allowed, 1 to 10 or unlimited; tries counted when results are submitted and saved for resume; after the last failed try, Try again gives way to "You have no attempts left." in the learner's language; cmi5 sends that fail at once, SCORM as before; `[ATTEMPTS] 2` in the Word script; read only in outlines. Tested in units and in Playwright)
- [x] 5B3: time limits, the clock stopped while the course is closed, "Let learners ask for more time" on by default (WCAG 2.2.1) (30 Nov: the Result tab's time limit, 1 to 120 minutes; the clock starts at the quiz's first question, shows in the bar, is heard at 5 and 1 minute, counts only while the course is open and is saved for resume; 20 seconds before the end, ten times the limit is offered unless the author turned it off with a reason in both languages; at 0, unanswered questions count wrong and the result slide says time ran out; Detailed marks the result. The accessibility statement in every course's menu (ADR 0042, decision 68). `[TIME] 10` in the Word script. Tested in units and in Playwright)
- [x] Stage 5B verified: `pnpm verify --fresh` passed every step (30 Nov, 26.6 minutes: unit, Rust, Playwright in three browsers, the real app, cmi5 conformance, Moodle 4.5 and 5.3)
- [x] 5C1: one drag engine with a keyboard way to answer (WCAG 2.5.7), mirrored in Arabic (30 Nov: our own engine in the player: pointer drag, and Space or Enter to pick up, Tab or the arrows to a place, Space or Enter to put down, Escape to put back, each step said in the learner's language; mirrored in Arabic. Tested in units and in Playwright in three browsers, by pointer and keyboard, with axe)
- [x] 5C2: drag and drop questions, reported as `matching` (30 Nov: items and places as words, from More kinds of slide or `[TYPE] drag and drop`; distractors; all or nothing)
- [x] 5C3: matching questions, dragged or by drop-downs per question, reported as `matching` (30 Nov: the Question tab's "Learners match by"; every item matched before Submit)
- [x] 5C4: sequence questions, reported as `sequencing` (30 Nov: shuffled each attempt; put in order by dragging or with the arrows)
- [x] 5C5: text entry, compared ignoring case, diacritics and letter variants, reported as `fill-in` to the LMS only (30 Nov: right answers in both languages, checked whichever language the learner is in; "Exact answer"; the words to the LMS cut to 250 characters, 255 in SCORM 1.2, right or wrong only to an LRS; Publish, the user guide and the Moodle team guide say so)
- [x] 5C6: numeric, Arabic and Latin digits, reported as `numeric` (30 Nov: a number or a range; "Type a number" for anything else, never a mark)
- [x] Phase 5 usability tasks in `docs/verification/final-checks.md` (30 Nov: five tasks in sitting 10: tidying a slide with groups, align, the painter and a table; links and find and replace; a bank drawn at random; attempts and a time limit with more time; drag and drop and text entry by keyboard)
- [x] The Moodle harness with Phase 5's quizzes: a package with a bank, an attempt limit, a time limit and each new kind, in SCORM 1.2 and 2004, read back from Moodle 4.5 and 5.3 with the Interactions report (as stage V did) (1 Dec: `e2e/moodle/phase5.spec.ts` with a phase5 build, every new kind and a draw from a bank, two attempts and ten minutes, and a limits build; each new kind read back in its own format in both standards, SCORM 1.2's single characters in the Interactions report, the drawn question by its own ID, no attempts left after two fails. 32 passed in each of 4.5 and 5.3. Moodle found a bug: a sequence item moved more than one place from the keyboard was put down after the first step; fixed, with a Playwright test)
- [x] ADL's cmi5 suite with a package using the new kinds and a bank, so the new statements keep to cmi5's rules (1 Dec: the phase5 build as a second course in `e2e/cmi5/cts.spec.ts`, answered and passed with no rule broken and no statement refused; 5 passed)
- [x] Stage 5C verified: `pnpm verify --fresh` passed every step (30 Nov, 25.4 minutes; the first run found a matching e2e that read its drop-downs before they were drawn, fixed in 9f30844). Phase 5 built

## Phase 5 follow-ups and release 0.5.0

Asked 30 Nov 2026, after Phase 5 was accepted (decision 27's new wording confirmed).

- [x] Resume after republishing: a fingerprint of each quiz's structure in the resume data; a quiz whose structure changed restarts, without counting an attempt, keeping what was reported (30 Nov: the fingerprint covers order and right answers, not words; a learner left on the restarted quiz's result slide goes back to its first question; tested for reordered choices, a changed right answer, a changed bank, data saved before fingerprints and a learner coming back to a republished course)
- [x] The 4,096-character budget: the largest test course's size in the new format; a worst case with a bank draw and full-length typed answers; unsubmitted typed text dropped first when a save would go over, never the place, completion, score or attempts; Publish warns when a course comes close (30 Nov: the biggest test course's fullest state is 2,806 characters, down from 4,071; the worst case, with a draw and ten full-length Arabic typed answers, is 4,331, saved as 4,077 once the unsubmitted words are left out; Publish warns at 90% of the SCORM 1.2 and 2004 limits)
- [x] The accessibility statement says "designed to meet" WCAG 2.2 AA until the WCAG review is done, with a contact line from a company detail that Publish asks for (30 Nov: the company detail `AccessibilityContact`, asked for by Publish, which won't publish without it; the sample course has a made-up one; sitting 7 now ends by changing the wording once the review passes)
- [x] Drag and drop: an icon or picture on each item and place, as design, the text kept as its accessible name (30 Nov: Icon… and Picture… in the Question tab; drawn beside the words, hidden from screen readers; the picture's file packaged. Tested in units and in Playwright)
- [x] `docs/verification/arabic-labels.html`: every player label and message in English and Arabic, grouped by where it appears, each with a screenshot in place (30 Nov: `pnpm labels:arabic` drives the dev player into every state and writes the page and 61 screenshots, from the synthetic sample only; it fails if a label in the player's list has no screenshot; final-checks.md's native-speaker item now uses it)
- [x] Follow-ups verified: `pnpm verify --fresh` (1 Dec: every step passed in 23.3 minutes: unit 949, Rust 182, Playwright 595 in all browsers, real app 12, cmi5 conformance 5, Moodle 4.5 and 5.3 32 each)
- [x] Release 0.5.0, as 0.4.0; `final-checks.md` brought up to 0.5.0 (1 Dec: built from 2f23952 and tagged v0.5.0 after `pnpm verify --fresh` passed every step; unsigned, updates off, with the FFmpeg source, the notices, the guides and release notes (`docs/releases/0.5.0.md`). The installer is 7.7 MB, SHA-256 196282ae…412fdf2c. First launch 1.26 to 1.32 s on repeats, 3.10 s straight after the build (over 3 s, as 0.4.0's was slower then too); later launches 0.95 to 0.98 s. `final-checks.md` names 0.5.0, with Phase 5's checks in sittings 2, 5 and 6)

## Stage AD: building from our real scripts

Approved 1 Dec 2026 (`docs/proposals/real-script-workflow.md`, ADR 0044, decision 70).

- [x] Nothing dropped silently: lines after a question's choices kept as a part of the script and listed; the import's summary says what it read (1 Dec: a question's or scenario's lines that aren't its question, answers, options or outcomes become a part of its script, listed as "not the question or its answers"; the summary says whether the script was read by markers or by its shape, and how many questions came with their right answer)
- [x] Recording codes from the script's own numbers, never renumbered; the script's heading in the recording list (1 Dec: "Slide 4" gives S04, "Q2" or "Question 2" gives Q02, an Arabic heading's number when the English has none; a repeated number or a slide without one takes its place's prefix or the next that no slide and no heading uses; a slide's first part never shares another slide's prefix; tested with a language slide in front, slides removed, moved and added. The recording list has an "In the script" column)
- [x] Codes fixed once the recording list is exported: no renaming, and pairing again keeps listed codes with their words (1 Dec: saving the list marks its parts, as Haoua's record that undo doesn't take back; a listed part's code can't be renamed, and its Edit dialog says why; pairing again gives each listed code to its own words wherever they now are; a listed part whose words changed, or that is deleted, retires its code, which no other words ever take; Pair says which listed parts need recording again)
- [x] An outline can mark a question on a content slide: every string verbatim, the right answer agreeing with the script or confirmed by the author, the number of a numeric question in the script; the MCP precheck checks its words (1 Dec: all eight kinds of question; the slide becomes a question in place, keeping its ID, script, recordings and pictures, with feedback on its Correct and Incorrect layers and heard there; a question with any word not in the script is left out whole; a right answer against the script's "Correct answer" is a problem, and without one the review lists the question and Build waits for the author's tick. Tested in units, in Rust and in Playwright)
- [x] The Script tab's role menu and Make a question, with a preview, in one undo step (1 Dec: each part of a content slide's script has a role: Text, Question, Answer, Right answer, Place or match, Typed answer, Feedback if right or if wrong. Make a question writes them as a one-slide outline, so the outline's checker holds every word to the script; answers written in one part become one choice per line, without their letters. The preview shows the question in both languages and lets the author choose its kind, tick the right answers and say where drag and drop or matching items go. Tested in units and in Playwright)
- [x] Wording: the unmarked script first in the app and the user guide; the template under Help as "Script markers (optional)…"; the AI guide's quiz rules from the marker guide (1 Dec: the Project menu no longer has the template, Help has it on the home and editor screens; the import says when it read a script by its shape; the user guide's section 7 starts with our usual scripts, then the Script tab's roles and Make a question, the recording list after review and its fixed codes, and markers last; the marker guide is "Script markers for Haoua Studio (optional)", its Arabic title unchanged; the AI guide's "Marking a question" lists each question marker's meaning from the marker guide's table, tested to stay in step)
- [x] `final-checks.md` and CHECKLIST.md: import one of our normal scripts; the recording list to the studio with the reviewed script (1 Dec: the template's first page is off the native speaker's list; sitting 2 starts by importing one of our normal scripts, with Make a question for any question that didn't come in as one; the voice studio gets the recording list with each reviewed script, their own naming only as the fallback; the two Before team rollout items changed to match)
- [x] Stage AD verified: `pnpm verify --fresh` (1 Dec: every step passed in 40.3 minutes, on a clean Rust build: unit 967, Rust 183, Playwright 597 in all browsers, real app 12, cmi5 conformance 5, Moodle 4.5 and 5.3 32 each. A first run failed before any test, on a damaged build cache in the temp folder; deleted and run again)
- [x] Release 0.6.0, as 0.5.0; `final-checks.md` brought up to 0.6.0, with stage AD's five usability tasks in sitting 10 (2 Dec: built from 8d7c32f and tagged v0.6.0 after `pnpm verify --fresh` passed every step in 29.8 minutes: unit 967, Rust 183, Playwright 597 in all browsers, real app 12, cmi5 conformance 5, Moodle 4.5 and 5.3 32 each. Unsigned, updates off, with the FFmpeg source, the notices, the guides and release notes (`docs/releases/0.6.0.md`). The installer is 7.7 MB, SHA-256 f6866312…5d46a78b. First launch 1.06 to 1.20 s on repeats, 3.04 s straight after the build, as 0.5.0's was then too; later launches 0.77 to 0.97 s)

## Stage AE: scenario video slides

Asked 7 Dec 2026 (ADR 0045, decision 71).

- [x] The importer reads a slide titled "Interactive scenario", in either language, as a scenario video: an empty video place, no text, options or outcome layers, its script kept; "Scenario video: add the video" in the summary (7 Dec: before, all three of our scripts' scenario slides became the scenario template, read from their "Option A/B" lines. Now the English title matches whatever its capitals, and the Arabic السيناريو التفاعلي or سيناريو تفاعلي, with or without the article, diacritics or tatweel; the slide gets a 16:9 video place with no file, its parts keep their kinds and codes, and the summary counts scenario videos and says "Scenario video: add the video". Tested with a synthetic script)
- [x] Left out of the recording list unless "The studio records its voices" is on; the check flags a scenario video with no video; "Make it an interactive scenario" rebuilds it (7 Dec: the switch and the command are in the slide's Properties under "Scenario video"; the recordings import doesn't count the slide's parts as missing while the switch is off; the check's error replaces the per-language "video missing" for its empty place; making it interactive builds the scenario template on the same slide from its script, outcomes heard on their layers, and keeps a video that has its file. Putting a file in a video now lengthens the timeline to hold it, as inserting one does. Tested in units and in Playwright)
- [x] The video's captions can start from the slide's script, in both languages (7 Dec: "Start from the script" beside each language's captions, once the video is in: the script's parts in order, sharing the video's length by their length, split as recordings' captions are)
- [x] Outlines and the AI guide keep a scenario video as it is; the user guide and `final-checks.md` sitting 3 (7 Dec: exported as `"scenarioVideo": true`, read only in the outline's checker and passed over by the window-free MCP check; the AI guide's rules 4 and 5 say to leave it; the user guide's section 7 has "Scenario videos"; sitting 3 has the line asked for)
- [x] Stage AE verified: `pnpm verify --fresh` (7 Dec: every step passed in 52.6 minutes: unit 974, Rust 184, Playwright 598 in all browsers, real app 12, cmi5 conformance 5, Moodle 4.5 and 5.3 32 each. Three runs before it failed outside this stage's code: two player timing tests and one editor test, each once and never again, and the cmi5 harness stopping before its tests, which left containers the Moodle step collided with. That harness's wait is fixed (0e876cb), and the broken Moodle 4.5 test site was rebuilt)
- [x] Video captions: each caption's start and end adjustable, and the captions exported as .srt for the video team (8 Dec, asked after stage AE: Edit… beside a language's captions; times typed in seconds or set from where the video is paused, Start here and End here, a caption played on its own; words changed, captions added or removed; an end before its start or a caption without words can't be saved, overlaps and captions past the video's end are shown. Export as .srt… writes SubRip with Windows line endings and a byte-order mark, which reads back unchanged. Tested in units, Rust and Playwright, and the real app)
- [x] Release 0.7.0, as 0.6.0; `final-checks.md` brought up to 0.7.0, with caption timing in sitting 4 (8 Dec: built from d3a7725 and tagged v0.7.0 after `pnpm verify --fresh` passed every step in 48.6 minutes: unit 976, Rust 185, Playwright 599 in all browsers, real app 12, cmi5 conformance 5, Moodle 4.5 and 5.3 32 each. The release commit before it, 00a2a49, failed one quiz-clock test in WebKit, a bug in that test's new pause, fixed in d3a7725. Unsigned, updates off, with the FFmpeg source, the notices, the guides and release notes (`docs/releases/0.7.0.md`). The installer is 7.7 MB, SHA-256 c7f97b0d…c6a9c2ab. First launch 2.30 to 2.48 s on repeats, 5.01 s straight after the build; later launches 1.70 to 1.83 s, all measured while another program kept the processor about a quarter busy. Measured again with nothing else running, alternating with a fresh build of v0.6.0: first launch 1.52 to 1.59 s against 0.6.0's 1.41 to 1.46 s, later launches 0.99 to 1.06 s against 1.01 to 1.09 s; in the release notes)

## Stage AF: importing the audio we have

Asked 8 Dec 2026 (ADR 0046, decision 72).

- [x] A forgiving matcher: slide (Slide N, Intro, QN, to the script's own numbers), language (ENG/EN/English, ARB/AR/Arabic, also in Arabic), the rest a label; files named by code still go to their parts (8 Dec: case, spaces, hyphens, underscores and dots don't matter, and letters and digits are split (SlideN); Arabic الشريحة N and السؤال N count too; the slide matched by its heading in the script, else its parts' codes, the intro by a heading or title starting with Intro; both languages in one name, or none, leaves the language to the author. Tested with synthetic names)
- [x] A review table before placing: slide, language and order editable, unmatched files to assign, one-language slides flagged, scenario video files marked; nothing changes until Place (8 Dec: Project › Import audio…, replacing Import recordings…; each file's note says how it matched: by its name, by our code, as corrected last time, or changed or unchanged since it was imported. Tested in Playwright)
- [x] Several files per slide play in order; the slide's parts are spread across them by text length, in each language (8 Dec: numbered files first; with several files, the captions are spread across them too, each keeping its share for the caption editor; new files on a slide already timed by hand go after its recordings, and the report says so)
- [x] On any recording: Replace audio… (or a file dropped on it), Edit captions…, Remove; replacing keeps the timing and says what moved (8 Dec: in the recording's right-click menu on the timeline; moving was already by dragging or the arrow keys. The caption editor is 0.7.0's, now for recordings too)
- [x] Importing a folder again replaces only the files that changed; corrected matches are remembered (8 Dec: a file's size and date, with its name, tell whether it changed; a corrected slide is remembered by the name without its language, so the other language's file follows, and a corrected language by the whole name)
- [x] The user guide, and `final-checks.md` session 3 (8 Dec: the user guide's Recordings rewritten around Import audio…; final-checks' voice studio line, session 3 and session 5 updated in its style)
- [x] A reveal's own recording: in the review table, a file can go to one of its slide's layers, with that layer's parts, and the choice is remembered (9 Dec, asked after stage AF; ADR 0046 amended. Tested in units and Playwright)
- [x] Stage AF verified: `pnpm verify --fresh` (9 Dec: every step passed in 50.4 minutes, at the first run: unit 983, Rust 186, Playwright 600 in all browsers, real app 12, cmi5 conformance 5, Moodle 4.5 and 5.3 32 each)
- [x] Release 0.8.0, as 0.7.0; `final-checks.md` brought up to 0.8.0 (9 Dec: built from 1b20a1b and tagged v0.8.0 after `pnpm verify --fresh` passed every step in 48.2 minutes: unit 984, Rust 186, Playwright 601 in all browsers, real app 12, cmi5 conformance 5, Moodle 4.5 and 5.3 32 each. The first run stopped at Rust on a damaged build cache in the verify's temp folder, which was deleted. Unsigned, updates off, with the FFmpeg source, the notices, the guides and release notes (`docs/releases/0.8.0.md`). The installer is 7.7 MB, SHA-256 f01420b5…240a7e23. Startup measured with nothing else running, alternating with a fresh build of v0.7.0: first launch 1.49 to 1.58 s against 0.7.0's 1.47 to 1.53 s, later launches 1.06 to 1.18 s against 1.06 to 1.16 s; the very first runs 2.72 s and 1.94 s; in the release notes)

## Stage AG: Session 3 findings on 0.8.0

Asked 10 Dec 2026 (ADR 0047, decision 73; ADR 0046 and decision 72 amended).

- [x] Import audio: any file can be removed (×), is remembered, and comes back from Show removed files; scenario video files aren't shown; "Slide Intro" reads as the intro (10 Dec: `packages/schema/src/audio-import.test.ts` and `e2e/editor/audio-import.spec.ts`; the intro slide is also found by its title, and names written as one word, "SlideIntro", are split)
- [x] Add audio… on the timeline, and sound dropped on it: at the playhead, on the slide or layer being edited, in the language shown, with no matching or checks (10 Dec: `e2e/editor/audio-import.spec.ts`: two files in Arabic, one after the other from the playhead, and one dropped on the timeline's heading)
- [x] The top bar starts with the menus; one Insert menu; Format painter, Animation painter and Mirror for Arabic as icons with tooltips (10 Dec: `e2e/editor/layout.spec.ts` at 100% and 150% scaling; the keyboard shortcuts for adding are unchanged)
- [x] The slide list, right panel and bottom panel resize by their edges, a double-click resets them, and sizes are remembered; tabs keep their words whole; every Arabic field is right to left (10 Dec: `e2e/editor/layout.spec.ts`; the right panel widens itself to hold a question slide's five tabs, and a narrow timeline is headed just "Timeline")
- [x] Checked at 100% and 150% scaling in both languages; the user guide and `final-checks.md` session 3 (10 Dec: the layout tests run at both, and screenshots at both, editing in English and in Arabic, were looked at: whole tabs, the Arabic titles and captions right to left, the Insert menu)
- [x] Stage AG verified: `pnpm verify --fresh` (10 Dec: every step passed in 24.9 minutes, at the first run: unit 988, Rust 186, Playwright 611 in all browsers, real app 12, cmi5 conformance 5, Moodle 4.5 and 5.3 32 each)
- [x] Release 0.8.1, as 0.8.0; `final-checks.md` brought up to 0.8.1 (10 Dec: built from f488d6b and tagged v0.8.1 after `pnpm verify --fresh` passed every step. Unsigned, updates off, with the FFmpeg source, the notices, the guides and release notes (`docs/releases/0.8.1.md`). The installer is 7.7 MB, SHA-256 51352376…51da49ff3a. Startup measured alternating with a fresh build of v0.8.0, on a PC busy with a game: first launch 2.07 to 2.14 s against 0.8.0's 1.98 to 2.15 s, later launches 1.50 to 1.57 s against 1.48 to 1.54 s; 0.8.0's very first run 2.94 s; in the release notes)

## Stage AH: more Session 3 findings, on 0.8.1

Asked 11 Dec 2026 (ADR 0048, decision 74; decisions 41 and 70 amended).

- [x] Copy buttons say "Copied ✓" on themselves for two seconds, and screen readers hear it; no "Copied." line under the box (11 Dec: the guide, the outline, the messages for the assistant, the AI app setup and the learner pseudonyms; `e2e/editor/outline.spec.ts` and `publish.spec.ts`. Help › Copy diagnostics is a menu item and keeps its message, which says what was copied)
- [x] The Moodle time-limit test doesn't depend on timing: the login waits for Moodle to leave its login page (12 Dec: the CI failure was the login page coming back, not the time limit, whose limit is 10 minutes; Moodle 4.5 and 5.3 passed 32 each in three runs of `pnpm verify --fresh`)
- [x] Choice labels (A., a), أ-, 1., (B)) are stripped on import, in Make a question and in an outline's question (11 Dec: one rule for all three, `packages/schema/src/choice-label.test.ts`; an outline's "A. IT support" builds as "IT support", `outline/question.test.ts`)
- [x] A project started from a script takes its Arabic course title from the script's cover, or New project asks for it (11 Dec: the lines before the script's table and its rows before the first slide; Create waits for the Arabic title otherwise. `script-import.test.ts` and `e2e/editor/script.spec.ts`; checked against the structure of our real script, whose cover is English only)
- [x] The exported outline carries each question slide's question in full, a result's pass mark, and the language choice slide marked (11 Dec: `outline/question.test.ts` and `outline.test.ts`: an outline imported as exported changes nothing)
- [x] The outline review says what it won't build, by slide, why and what to send instead (11 Dec: a "kind" of question with no question, parts a question, result or draw slide doesn't have, a new result slide, the questions a result scores; "Nothing to build" in words; `outline.test.ts` and `e2e/editor/outline.spec.ts`)
- [x] Changes beyond the defaults are listed in plain words and each ticked before Build: words not from the script, kind, questions and right answers, results, slides added, removed and reordered; a right answer no one named is chosen in the review (11 Dec: a slide is removed only with "remove": true, since assistants often send only the slides they changed; the order changes only when the outline lists every slide. `outline.test.ts`, `question.test.ts` and `e2e/editor/outline.spec.ts`)
- [x] The MCP check, with and without the window, lists the changes the author will approve (11 Dec: `apps/editor/src/ai/answer.test.ts`, `e2e/editor/ai.spec.ts`, `crates/mcp` tests; what Haoua won't build still goes back to the app first)
- [x] The AI guide: the defaults first, then when the author asks; "Marking a question" rewritten (11 Dec: a full example with four choices and their sources, "right" only where the script or the author names it, the outline's own fields and no marker table; 19,529 characters, `outline.test.ts` and the copy in `docs/guides`)
- [x] The user guide and `final-checks.md` session 3 (11 Dec: the user guide's script, question and AI assistant sections; four lines in session 3)
- [x] Stage AH verified: `pnpm verify --fresh` (12 Dec: every step passed in 30.3 minutes at the third run: unit 1002, Rust 187, Playwright 612 in all browsers, real app 12, cmi5 conformance 5, Moodle 4.5 and 5.3 32 each. The first two runs each lost one Playwright test, a different one each time, to `net::ERR_NO_BUFFER_SPACE` at the page's first load, with every other step passing)
- [x] Release 0.8.2, as 0.8.1; `final-checks.md` brought up to 0.8.2 (12 Dec: built from d3742bf and tagged v0.8.2 after `pnpm verify --fresh` passed every step. Unsigned, updates off, with the FFmpeg source, the notices, the guides and release notes (`docs/releases/0.8.2.md`). The installer is 7.7 MB, SHA-256 143a3034…ae63eb6557. Startup measured alternating with a fresh build of v0.8.1: first launch 1.58 to 1.84 s against 0.8.1's 1.74 to 1.87 s, later launches 1.07 to 1.27 s against 1.15 to 1.31 s; the very first runs 3.15 s and 2.79 s; in the release notes)

## Stage AI: Session 3 AI tests on 0.8.2

Asked 12 Dec 2026 (ADR 0049, decision 75).

- [x] The pre-push hook runs everything CI's push job runs, on exactly what is pushed (12 Dec: `scripts/pre-push-tree.test.mjs`; ADR 0038 amended; a real push went through it)
- [x] `pnpm verify` and the hook's Playwright run sample which processes hold the most TCP and UDP ports, and name them when ports run out; Windows' reserved port ranges checked, read only (12 Dec: `scripts/port-watch.test.mjs`, and a live run that reported a simulated ERR_NO_BUFFER_SPACE; 661 TCP and 560 UDP ports reserved, the same with Docker Desktop stopped and running)
- [x] "edited": true on text the author asked to change is listed as words not from the script; other text that differs from the script's exact words is listed, each kept as the script's or taken from the outline (12 Dec: edited words are matched word for word, so a language the author didn't change is still the script's; `outline.test.ts`, `e2e/editor/outline.spec.ts`, and the check without the window in `crates/mcp`)
- [x] A layout replaces the import's text boxes and unmentioned boxes of script text, never stacking a second title; hand-made objects stay (12 Dec: the import's title box is reused in the layout's title place when the outline keeps the title; a marked script's "Screen text" boxes go only when their words are the script's, since an outline can't copy them; `outline.test.ts`)
- [x] Points sized by their text in each language, shrunk to a minimum, and what still doesn't fit listed before Build, per slide and language (12 Dec: measured as the player draws them; rows with icons get their own heights in Arabic; 16 px for points and 24 px for titles at the smallest; `outline.test.ts`, and `e2e/editor/outline.spec.ts` with two columns of long points in both languages: no overflow, no row over another)
- [x] The AI guide gives each layout's capacity, and says a point is usually its heading (12 Dec: lines and characters worked out from each layout's place for points at 24 px; 20,699 characters; `outline.test.ts`)
- [x] "1 slide" in the singular (12 Dec: also "Import 1 slide", "Imported 1 slide" and the translation table's "1 change"; `tCount` in `apps/editor/src/i18n`)
- [x] The user guide and `final-checks.md` session 3 (12 Dec: edited words, words that differ, how a layout places the words; two lines in session 3)
- [x] Stage AI verified: `pnpm verify --fresh` (12 Dec: every step passed in 31.7 minutes at the first run: unit 1019, Rust 188, Playwright 613 in all browsers, real app 12, cmi5 conformance 5, Moodle 4.5 and 5.3 32 each. The port watcher's fullest moment: 560 TCP and 41 UDP sockets; no shortage)
- [x] Release 0.8.3, as 0.8.2; `final-checks.md` brought up to 0.8.3 (12 Dec: built from 72af5a9 and tagged v0.8.3 after `pnpm verify --fresh` passed every step. Unsigned, updates off, with the FFmpeg source, the notices, the guides and release notes (`docs/releases/0.8.3.md`). The installer is 7.7 MB, SHA-256 1eafa89b…badb18165e. Startup measured alternating with a fresh build of v0.8.2: first launch 1.39 to 1.40 s against 0.8.2's 1.35 to 1.53 s, later launches 0.97 to 1.03 s against 0.95 to 1.11 s; the very first runs 2.54 s and 2.37 s; in the release notes)

## Stage AJ: Session 3 AI tests on 0.8.3

Asked 12 Dec 2026 (ADR 0050, decision 76; decisions 44 and 75 amended).

- [x] An outline that changes the words of a slide's title on it changes the slide's own title too, in each language where they matched (12 Dec: the title box's words before the build are compared with the slide's title; a title the author set apart stays; custom slides' title boxes too. `outline.test.ts`)
- [x] What the author approved before Build counts as accepted in "Check the text against the script" (12 Dec: ticked words not from the script, and words that differ where the author chose the outline's; `outline.test.ts` and `e2e/editor/outline.spec.ts`)
- [x] A question whose script gives no right answer comes in with the question and each answer as their own parts, listed, for Make a question (12 Dec: the test script's copy has no right answer for that question, so it was read as a content slide, and its short answers grouped differently in the two languages; 0.8.1's importer did the same with that copy. Now it comes in as a content slide with a Question part and an Answer part per line, and the import says to use Make a question. The original script still imports it as a question. `script-import.test.ts`)
- [x] Every point on a layer shrinks to one size, the smallest any of them needs (12 Dec: both columns, boxes and rows alike, shrink together until the group that needs it most fits in both languages; a text box has one size for both languages; reveal layers fit on their own. `outline.test.ts`)
- [x] The course title's "&" checked: typed after New project refused a name already taken, not added by Haoua (12 Dec: Haoua's log has "A project named … already exists in this folder" a few seconds before the project with the "&" was made; New project uses the name as typed, and nothing in Haoua adds "&")
- [x] The export describes each slide exactly (layout, both columns, each point's icon and colour), and an outline sent back unchanged changes nothing; a round-trip test (12 Dec: icons were paired with points by height across both columns, colours weren't exported, and the columns came out as one list, a second column without icons not at all. Built objects now carry their column, an icon its point and the rows their preset; slides built before are read by where things are. A slide sent back as exported isn't built again. `outline.test.ts`: build two columns with icons and colours, export, send it back: nothing to build; change a point: only that slide, exported as asked)
- [x] Placeholders: no dashed frame in the editor, Preview or a published course; Properties says it's a placeholder (12 Dec: the frame is out of both placeholders' drawings, and courses that kept it lose it wherever the course is read, so the stage, Preview and Publish never draw it; Properties and the picker's badge already said "Placeholder". `vectors.test.ts`)
- [x] The first six starter illustrations, to the spec, coloured by the roles but for natural skin and hair and near-black outlines, each named in the AI guide with what to use it for; at most two slides each unless asked; shown playing in two client profiles' colours, in the picker and on a slide (12 Dec: a file from a stranger, pairing headphones, a phishing email, a password and a lock, a shield over a laptop, malware in a device; checked for contrast with a light main colour and a dark quiet colour, which led to near-black keyholes and dots and an outlined tick; the importer reports fixed colours outside the spec's list; alt text in both languages. `svg-drawing.test.ts`, `outline.test.ts`, `e2e/editor/drawings.spec.ts`; a preview page for the user's look)
- [x] Stage AJ verified: `pnpm verify --fresh` (12 Dec: on the first six, every step passed but the real app, which couldn't start while Haoua Studio was open; on the whole stage, every step passed in 23.7 minutes: unit 1028, Rust 189, Playwright 613 in all browsers, real app 12, cmi5 conformance 5, Moodle 4.5 and 5.3 32 each. The run before it failed one editor test whose Project menu a busy machine closed, as had happened in two pushes; Project menu items are now chosen through a helper that opens the menu again)
- [x] The rules for the whole set (user, 12 Dec): very simple, no hands, people as head-and-shoulders figures with devices beside them, Gulf office dress among them; "Pairing headphones" and "A file from a stranger" redrawn (12 Dec: in the designer's spec too; the headphones' phone stands alone, the stranger's phone stands beside them)
- [x] The other ten starter illustrations (12 Dec: public Wi-Fi, a USB stick on the floor, scanning a QR code, a suspicious notification, an urgent email from "the boss" (kandura and ghutra), files leaving a device, a stranger nearby with a phone (abaya and shayla beside everyday office clothes), a suspicious call, a software update, a sign-in code; checked with a light main colour and a dark quiet colour, which led to outlined Wi-Fi arcs and update arrows and white panels behind small grey details. `svg-drawing.test.ts`)
- [x] Each illustration's Arabic alt text in `docs/verification/arabic-labels.html`, for the native speaker's review (12 Dec: a section "Illustrations: alt text", each with the drawing and its Arabic above it; the alt text is now in `apps/editor/src/illustrations/starter/alt-text.json`, which the library and `pnpm labels:arabic` both read; approving it works as for the labels)
- [x] New project, finding a project of the same name, offers to open it or a free name ("… 2") (12 Dec: asked before anything is made, through a new app command, `free_project_name`, granted to the editor window; the free name names the folder and the course keeps the title as typed; an AI app's new project is offered the free name only. `crates/store/tests/project.rs`, `projects.test.ts`, `e2e/editor/home.spec.ts`)
- [x] The user guide and `final-checks.md` session 3 (12 Dec: New project's offer, the starter illustrations, what happens after Build and when an outline comes back unchanged; four lines in session 3, and the illustrations' Arabic alt text in session 1)
- [x] Release 0.8.4, as 0.8.3; `final-checks.md` brought up to 0.8.4 (12 Dec: built from 6d40a00 and tagged v0.8.4 after `pnpm verify --fresh` passed every step. Unsigned, updates off, with the FFmpeg source, the notices, the guides and release notes (`docs/releases/0.8.4.md`). The installer is 7.7 MB, SHA-256 d38aeb8a…46b3614bb. Startup measured alternating with 0.8.3's release build: first launch 1.46 to 1.47 s against 0.8.3's 1.40 to 1.48 s, later launches 0.96 to 1.01 s against 0.97 to 1.01 s; the very first runs 2.54 s and 1.92 s; in the release notes. The tag's CI run failed its Moodle job twice, each time on a test's timing that passed locally: Moodle 5.3's return page after Exit course, then a stale login token in 4.5. Both tests fixed (f50b46c, 00362ac); the full CI run on main then passed every job)

## After 0.8.4: illustrations without people

Asked 13 Dec 2026 (ADR 0050 and decisions 44 and 76 amended).

- [x] No people in any illustration: "A file from a stranger" (an unknown phone with a "?"), "An urgent email from the boss" (a tie as the sender, a money sign) and "A stranger nearby with a phone" (an unknown phone reaching for your laptop), with new alt text in both languages (13 Dec: no skin or hair colours left; `svg-drawing.test.ts`)
- [x] Red only for warnings: no sparkles on "A password and a lock" or "A USB stick found on the floor" (its light blinks instead); the headphones' signals, the QR scan line, the call's rings and buttons, and the tick and key badges in the main colours, outlined near-black where a light main colour would fade (13 Dec: checked in Haoua's colours and in a profile with a light main colour)
- [x] The designer's spec (no people, no hands, red only for warnings, the dress rule gone, only white and near-black fixed), the importer's fixed colours, the Arabic labels page and the preview page updated (13 Dec)
- [x] Verified: `pnpm verify --fresh` (13 Dec: every step passed in 26.1 minutes: unit 1028, Rust 189, Playwright 613 in all browsers, real app 12, cmi5 conformance 5, Moodle 4.5 and 5.3 32 each. The run before it failed two Firefox tests whose browser page didn't open within 30 seconds, before either began, while the PC was busy; both passed 32 runs out of 32 on their own)
- [x] Release 0.8.5, as 0.8.4; `final-checks.md` brought up to 0.8.5 (13 Dec: built from 3251c84 and tagged v0.8.5 after `pnpm verify --fresh` passed every step. Unsigned, updates off, with the FFmpeg source, the notices, the guides and release notes (`docs/releases/0.8.5.md`). The installer is 7.7 MB, SHA-256 b72ec06f…01fcb12d3. Startup measured alternating with 0.8.4's release build: first launch 1.52 to 1.55 s against 0.8.4's 1.62 to 1.71 s, later launches 1.07 to 1.11 s against 1.12 to 1.25 s; the very first runs 3.32 s and 2.57 s, straight after the build on a busy PC; in the release notes. The tag's CI run failed one cmi5 test on Windows: its checks passed in a second, then closing the test's own LMS server waited on a keep-alive connection from the closed tab until the test's time ran out. The server now closes its connections; the whole `pnpm e2e` passed after)

## Stage AK: more Session 3 findings, for 0.8.6

Asked 13 Dec 2026 (ADR 0051, decision 77; decision 76 amended).

- [x] Haoua Studio started only by the test harness, on a throwaway profile and projects folder (CLAUDE.md); the release and startup scripts read versions from the build files; `pnpm release` keeps each build for the next startup comparison (13 Dec: `scripts/app-version.mjs` reads a build's version from its exe's file details without running it, `scripts/app-version.test.mjs`; `pnpm release` stops if the build's version isn't the one in `tauri.conf.json`, and keeps the build in `out/builds/<version>/`; `measure-startup.mjs --against <version>` alternates with it; `docs/verification/release.md`)
- [x] The verbatim check always uses the course's own script; an outline's changed "script" or "slideTitle" is ignored, and the author told by slide (13 Dec: "Haoua noticed" in the review: "The assistant changed the script on slides 4, 5 and 6; Haoua ignored it…", and the same in the messages for the assistant; a test writes the assistant's words into the outline's script and they are still listed as words not from the script. `outline.test.ts`)
- [x] "Copy the messages for the assistant" starts by asking it to change only what the messages say (13 Dec: "Change only what these messages say. Keep every other line exactly as it was, including every id, script and title." `outline.test.ts`, `e2e/editor/outline.spec.ts`)
- [x] Unknown icon and illustration names come with the closest real one, every one in one pass, also on slides refused for another reason (13 Dec: a table of names from other icon sets (settings → gear, eye-off → eye-slash, user-x → user-minus…), else the closest by spelling; the table goes to the check without the window in `outline-names.json`. `outline.test.ts`, `ai-guide.test.ts` (each suggestion is one of our icons), `crates/mcp`)
- [x] A reveal button's words not also a point on its slide: in the AI guide, and flagged in the review (13 Dec: "Haoua noticed" lists it by slide, in words for the assistant; Build still works. `outline.test.ts`)
- [x] The AI guide prefers a different illustration on every slide (13 Dec: "use one twice only when no other fits that slide's topic"; 22,682 characters)
- [ ] The user guide and `final-checks.md`
- [ ] Verified: `pnpm verify --fresh`
- [ ] Release 0.8.6

## Optional, not needed for rollout

- [ ] A native speaker checks the script-writing guide's Arabic: its new sentences about several right answers and Review Quiz (moved here 8 Dec: writers don't use the marker template, so the guide isn't needed for rollout)

## Backlog (decided later)

- [ ] .story salvage tool: copy a .story's pictures, narration and captions into a project, write its slide text into our Word template, and report what it used (user, 3 Nov: decided after the timed benchmark and a check of which courses have current scripts; about 7 days)
- [x] Question banks and random draw (unused in the current courses): built in Phase 5, 5B1
- [ ] Lightbox slides (unused in the current courses)
- [ ] Looping video (stage Y left it out; user, 15 Nov: to the backlog)

## Collaboration (after Phase 1, any time)

- [ ] Presence and live cursors when two people open the same project
- [ ] Peer-to-peer sync on the office network
- [ ] Self-hostable sync server (y-websocket-compatible or Yrs-based)
- [ ] Merge through shared OneDrive/SharePoint folder, tested with two machines
- [ ] Comments and review mode
- [ ] Version history browser from snapshots

## Usability, the top priority

- [x] (Phase 1) Plain-language trigger builder: triggers read as sentences and are built from dropdowns, never typed IDs
- [x] (Phase 1) Side-by-side English/Arabic editing, one-key language switch, untranslated text highlighted (as decided at F9: one language on the stage with a Compare view, decision 31)
- [x] (Phase 1) Translation table: all course text in English and Arabic columns, export and import as Excel for translators (round trip through real Excel by the user, 22 Oct)
- [x] (Phase 1) Instant preview from any slide, in either language
- [x] (Phase 1) One-click "Publish for LMS" with saved defaults; advanced settings tucked away
- [x] (Phase 1) Pre-publish check in plain language with a Fix link per issue: missing Arabic text, missing alt text, triggers pointing at deleted objects or layers, oversized media
- [x] (Phase 1) Windows conventions: Ctrl+S/Z/Y/C/V/D, right-click menus, drag files in from Explorer, PowerPoint/Storyline shortcuts where sensible (right-click on the stage, slides and layers; 22 Oct)
- [x] (Phase 1) Every error says what happened and how to fix it; no raw error codes (file errors in plain words, and an error screen instead of an empty window; 22 Oct)
- [x] (Phase 1) Empty states explain the next step; first launch opens a sample course
- [x] (Phase 1) Editor is keyboard-navigable and sharp at 125 to 150% Windows display scaling (checked 22 Oct: every area reachable by Tab, objects by Enter and Tab; header and insert bar fit at 150%)
- [x] (Phase 1) Editor opens in under 3 s; anything slower than 100 ms shows progress (release build 22 Oct: first launch with the sample 1.9 to 3.0 s, later launches 1.2 to 1.8 s; `scripts/measure-startup.mjs` in the release checklist)
- [x] (Phase 1) Security-awareness starter template: language choice, intro, content, scenario, quiz, results (New project, Start from; ADR 0014. Arabic text approved 21 Oct)
- [ ] (Phase 1 to 2) Slide templates: click-to-reveal with layers, scrolling policy panel, narrated content slide, multiple choice question, results slide (Phase 1 part done 20 Oct: click-to-reveal, multiple choice, results. The scrolling panel comes in Phase 2, narration in Phase 1.5)
- [ ] (Phase 3) Pre-publish check extended to missing captions per language

## Cross-cutting, check every phase

- [ ] Bilingual review of every new feature: RTL, mixed-direction text, numerals, both-language reporting
- [ ] Performance budget: 100-slide course loads in the editor in under 3 s; player bundle size tracked in CI
- [ ] Large assets: import of a 500 MB video does not freeze the UI
- [ ] AI authoring guide regenerated and tested on every release (regenerated and checked against the code on every build since stage O; testing it with assistants each release is manual)
- [x] Installer and auto-update for the team; registers `.haoua` and `.haouapkg` (the "Open with" entry for `.story` goes with the salvage tool, in the backlog) (rollout preparation, ADR 0028: a per-user installer; the updater is built in and off until hosting is decided, `docs/guides/updates.md`)
- [ ] Code signing for Windows (waiting for a certificate: options and timing in `docs/guides/code-signing.md`; 0.1.0 is unsigned, with `docs/guides/installing.md` for the warnings)
- [x] Third-party notices file generated from the dependency tree (Rust and JavaScript, with the MPL-2.0 source notice), shipped with the installer (`scripts/third-party-notices.mjs`, fonts included)
- [x] Crash and error logging kept local (no telemetry without consent) (Help › Copy diagnostics; the log in `%LOCALAPPDATA%\com.elhaoua.studio\logs`)
- [x] User guide for the team, in English (Arabic later) (`docs/guides/user-guide.md`, a page in each release)
