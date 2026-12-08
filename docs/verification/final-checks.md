# Final checks before the team switches to Haoua

Every open item from "Before team rollout" and "Before sharing the code" in `docs/CHECKLIST.md`, put in one order (22 Nov 2026, release 0.3.0; brought up to date for release 0.4.0 on 26 Nov, with Phase 4's checks in the sittings they belong to, for release 0.5.0 on 1 Dec, with Phase 5's, for release 0.6.0 on 2 Dec, with stage AD's, and for release 0.7.0 on 8 Dec, with stage AE's). The checklist stays the record: tick an item there when its check passes, and note the date and anything you found.

The order:
- **Part 1** is what other people take time on. Start all of it this week, so it runs while you do the rest.
- **Part 2** is your own checks, grouped into sittings. Each sitting lists what to have ready, roughly how long it takes, and what to look for. The times are estimates for one careful pass, not counting fixes.
- **Part 3** is only for the day the code is shared outside the company.

Two things make Part 2 shorter:
- **One rollout course.** Sitting 2 builds a single test course that uses every feature below. Sittings 4 to 7 publish and play that same course instead of building a new one each time.
- **Note, don't fix.** When something is wrong, write down the slide, language and browser, and carry on. Send the list to Claude Code after the sitting.

## Part 1: start now, others take time

Ask for each of these today. Most take days or weeks to come back.

1. **Code signing certificate.** The OV certificate is being ordered (`docs/guides/code-signing.md`). Validation usually takes days to two weeks, and the company's details must match public records.
   - When it arrives: follow the guide to sign the next release.
   - Look for: `Get-AuthenticodeSignature` on the installer and on `haoua-editor.exe` says `Valid`, with the company's name, and SmartScreen's warning names the company.
2. **Cloudflare R2 for updates** (`docs/guides/updates.md`). Needs a Cloudflare account with billing set up by whoever pays for it.
   - Then: make the update signing key, store it as the guide says, and switch updates on in one release. Colleagues install that release by hand once.
   - Look for: the next release reaches an installed copy by itself, and an update file with a broken signature is refused.
3. **Legal advice on decoding patents** (H.264 and AAC, plus HEVC or VC-1 if they are ever added). Needed only before Haoua is sold or given outside the company (stage Z, ADR 0031).
   - What to send: ADR 0031. Encoding is Windows' own; decoding is our LGPL FFmpeg build.
4. **The video team's formats.** Ask which formats and codecs the source videos are in, and for one real MOV to test with (used in sitting 5).
   - Look for: H.264 inside MOV, AVI, WMV or MKV is already handled. HEVC from phones or VC-1 from old WMV needs a decoder added, which you decide first.
5. **The designer's first 12 illustrations,** to `docs/guides/illustration-spec.md`, with copyright assigned to us in writing.
   - When they arrive: Claude Code adds each one's row to `docs/licences.md` and replaces the placeholders in the library.
   - Look for: the written assignment, not just an invoice.
6. **The voice studio.**
   1. Send them the recording list with each reviewed script (ADR 0044): right after review, import the script into the course's project and use **Project › Export recording list…**. Ask them to name each file as the list does. Only if they can't: ask for their own naming and pass it to Claude Code, which adds it to `packages/schema/src/recording-names.json` as the fallback.
   2. Then ask for a set of real recordings for one course, English and Arabic, with one long recording (30 minutes or more) from a different session. These are used in sitting 5.
7. **Our real LMS:** a test course and a test learner account (moved from Phase 0). Sitting 6 can't start without them.
8. **A native Arabic speaker,** in one sitting of about 45 minutes, reviewing:
   - **the player labels not approved yet** in `docs/verification/arabic-labels.html`: English and Arabic side by side, each with a screenshot of it in place, and a box to tick. What screen readers hear is shown in a yellow band. The review of 1 Dec approved 54 labels and changed nine (Accessibility, Space, and minutes by Arabic number rules, shown at 1, 2, 5 and 11 minutes); the page lists only those nine and any label added or changed since, and the approved text is in `arabic-labels-approved.json` (ADR 0043). `pnpm labels:arabic` makes the page again after any change to the words; once approved, a label's row goes into the JSON file;
   - the scrolling policy template's instruction text ("الصق نص السياسة هنا…").

   Look for: words that are correct but not what an Arabic course would normally say. Each one ticks a separate checklist item.
9. **Someone who knows WCAG,** to read `docs/verification/wcag-2.2.md` with you (about an hour). Book them for sitting 7.
10. **A colleague to review the user guide** (`out/release/0.7.0/user-guide.html`). About an hour of their time. Look for: steps they couldn't follow, and words they use differently.
11. **Colleagues for the usability tests:** 2 or 3 who build courses in Storyline today. Book them for sitting 10.
12. **Our Moodle team: cmi5** (Phase 4). Send them `docs/guides/moodle-cmi5.md`: the plugin, a cmi5 player and an LRS, run by us or a paid service, and where learner data would be kept. Sitting 6's cmi5 check waits for it.
13. **A client with an LRS** (stage 4E), if one wants detailed tracking: ask for a write-only key for their client profile. Sitting 6's LRS check waits for it.
14. **Devices to borrow:** a clean Windows 11 PC (sitting 1), a second PC with OneDrive (sitting 8), a Mac and an iPhone or iPad (sitting 9), and a Windows 11 N edition PC if the company has one (sitting 1).

## Part 2: your own checks, by sitting

### Sitting 1: installing (about 1 hour)

You need a clean Windows 11 PC, a colleague's PC, and `out/release/0.7.0/` on a USB stick or a share. A Windows N PC too, if there is one.

1. **Install 0.7.0** on both PCs, following `installing.html` (release checklist step 9).
   - Look for: the SHA-256 matches `SHA256SUMS.txt`, and the browser and SmartScreen warnings look as the guide shows them.
   - Then: open the sample, preview it and publish it. Double-click a `.haoua` file. Use Help › Copy diagnostics, and check it pastes something readable.
   - Uninstall, and check the projects folder is still there.
2. **Windows 11 N** without the Media Feature Pack (stage Z), if there is one.
   - Add a MOV and a WAV recording.
   - Look for: Haoua says what to install. The recording goes in marked as not converted, and everything else works.
   - Then: open that project on a normal PC. The recording is converted, with the progress panel.

### Sitting 2: the editor by hand, building the rollout course (about 4.5 hours, in two or three parts)

Do this in the installed 0.7.0 on your own PC, at 100%, then 125% and 150% Windows scaling (Settings › System › Display), in English and Arabic. Build everything into one project, the rollout course.

**First: import one of our normal scripts** (stage AD). Start a new project from one of our usual two-column scripts, with no markers, and check the result.
- Look for:
  - every slide with its title, and its parts' codes following the script's numbers ("Slide 4" gives S04);
  - points with bold headings;
  - questions with their right answers, and the pass mark;
  - scenarios with each outcome on its layer.
- Read the import's list: directions left out, lines kept that aren't a question's answers, and anything to pair or check.
- If a question didn't come in as one, mark its parts in the Script tab and use Make a question…: check the preview in both languages before building.

**First half: slides, movement and the timeline.**
1. **Timeline** (stage L).
   - Drag bars, their ends, the timeline's end and cue points with the mouse; try snapping, and Alt to turn it off.
   - Play and scrub a slide and a layer with the Script tab open beside it.
   - Look for: the bar under the mouse is the one that moves, and nothing jumps at 125% and 150%.
2. **Motion paths and effects** (stage R).
   - Draw a line and an arc, and drag their handles, in both languages.
   - Start one at a cue point and one on a click. Add zoom, grow, wipe, split, bounce and swivel, in and out, and a fade between slides.
   - Look for: the Arabic path mirrors, and the handles stay under the mouse at every scaling.
3. **Emphasis** (stage AA).
   - Each of the five effects on a button, a picture and an icon, played a set time after it appears and at a cue point, in both languages.
   - Look for: each one plays once, where you expect it.
4. **Icons and illustrations** (stage M).
   - The picker's search and arrow keys, outline and filled, colour roles, and each motion on the stage and with the playhead.
   - Look for: the keyboard alone can choose an icon.
5. **States and the course background** (stage Q).
   - Hover and pressed on a dark and a light button, with the mouse and the keyboard. The visited tick in both languages. A modal layer, and a layer that pauses the slide.
   - A background with a brand bar and a client logo slot, hidden on one slide.
   - Look for: states readable on both buttons, and the background on every slide but the one.

**Second half: logic, reuse and clients.**
1. **Conditions** (stage T).
   - Build "Next when every point is visited" and an "any of these" rule in the trigger builder.
   - Look for: the sentence the builder writes says what the rule does.
2. **Navigation and paste** (stage W).
   - Set one slide to resume and one to reset. Hide Next on a slide with its own button, and leave a slide out of the menu.
   - Copy a slide with a recording and a picture from another real project into this one, close the first project, and read the paste report.
   - Look for: the report matches what was copied, and the picture and recording play.
3. **Quizzes** (stage V).
   - A multiple response question, and a graded checkbox slide (each box with a Selected state).
   - Two result slides, with the second reporting.
4. **Scrolling panel** (stage S): a policy slide from the template, with a real policy pasted in.
5. **Outlines** (stage O). Export the outline, have an assistant fill it, import it, read the review, build it, and undo once.
   - Look for: reveal layers with their narration, and one undo puts everything back. Check at 125% and 150%.
6. **Apply a client profile** (stage J2).
   - Make a profile in Client profiles. Apply it with its preview, read the report, undo, apply again, and publish.
   - Look for: the zip's name and the course title carry the client's name.
   - Phase 4: in the same profile, set the LMS standard to cmi5 and the reporting level to Detailed, and fill in "LRS for detailed tracking" with the test LRS (or a client's, from Part 1). Turn on "Send pseudonyms instead of learner IDs" and paste three usernames, one of them an email address, into Find pseudonyms. Copy as a table, and paste it into Excel.
   - Look for: applying the profile sets cmi5 and Detailed on the course; each username gets 32 characters, the same each time you paste it; the table pastes as two columns.
7. **Make a copy for a client.**
   - Look for: the copy opens rebranded, asks for the details the profile lacks, and the original is unchanged. Keep the published copy for sitting 6.
8. **Publishing as cmi5** (Phase 4).
   - Mark one slide as a scenario in its properties ("A scenario: report the option chosen"), and check the scenario template's slide is marked already.
   - Choose cmi5 under Advanced. Give the company domain when Publish asks, and turn on "Opens in a new window". Switch between Standard and Detailed.
   - Look for: the list of what is sent changes with the level and says who the learner is; the domain is asked once and is then a company detail; with "Also send detailed tracking to an LRS" on, its own list shows the copies of the result and, with pseudonyms on, "as a pseudonym".

**Third part: Phase 5's editing and quizzes.**
1. **Everyday editing.** Group three objects and animate the group; align and distribute them in both languages; paint one's look onto another; add a table and write in its cells; link words to `{PolicyURL}` with Ctrl+K; find and replace a word in both languages, the translation table included.
   - Look for: the group shows, hides and animates as one; "start" is the left in English and the right in Arabic; the table's columns run right to left in Arabic; the link opens in a new window in the preview.
2. **Question banks.** Move four questions into a bank, add a draw slide that asks two, and preview it twice.
   - Look for: a different pair each attempt, and the same pair after closing and reopening the preview as a returning learner.
3. **Attempts and time.** Give the result slide two attempts and a two-minute limit. Fail twice in the preview; then let the time run out once, and once ask for more time.
   - Look for: "You have no attempts left." after the second fail; the time in the bar; the more-time dialog near the end; the result slide saying time ran out.
4. **The new kinds of question.** One of each: drag and drop (with an icon on one item), matching by drop-downs, sequence, text entry with an Arabic answer, and numeric. Answer each in the preview with the keyboard only.
   - Look for: Space picks up, the arrows move, Space puts down, Escape puts back, in both languages; the LMS log shows each answer; Arabic typed in an English course is accepted.
5. **The accessibility statement.** Publish once without a contact, and give it when Publish asks; open Accessibility in the published course's menu.
   - Look for: it says "designed to meet" WCAG 2.2 AA, names the contact you gave, and gives each timed quiz's extra time.

Publish the rollout course three times, as SCORM 2004, SCORM 1.2 and cmi5, with an expiry date a few days away (for sitting 6). Publish the SCORM 2004 one again with "Also send detailed tracking to an LRS" on, for sitting 6.

### Sitting 3: AI assistants (about 2 hours)

You need Claude Desktop signed in to a Free account, LM Studio with a local model that supports tools, and a second AI assistant for the guide test.

1. **The AI authoring guide with two assistants,** one on a free plan, following `docs/verification/ai-authoring.md` (about an hour, stage O).
   - Look for: what each assistant invented or changed, and how many slides were built without fixes.
   - The Interactive scenario slide comes in as a video slide, and the assistants leave it as it is (stage AE).
2. **Claude Desktop on a Free account** (stage P).
   1. Open Help › AI assistants…, turn it on and read the warning, then click Add to Claude Desktop and confirm in Claude.
   2. Ask Claude to read the guide, export the open course, then check and import an outline. Then ask it to start a new project from an outline.
   - Look for:
     - whether a Free account can install the extension at all;
     - that Haoua asks once, by the name Claude gives;
     - that nothing changes before you click Build;
     - that New project opens filled in and waits for you.
   - Then: turn off "AI assistants allowed" in the project's client profile, and ask again. Claude should get the plain refusal.
3. **LM Studio** (stage P).
   - Click Add to LM Studio, or copy the setup into its `mcp.json`, and confirm. Ask the model to check and import an outline.
   - Look for: it works with the PC offline (nothing leaves it), and the model can't put text on a slide that isn't in the script.

### Sitting 4: real media (about 2.5 hours; after the voice studio and video team reply)

You need the studio's recordings, the long recording, the video team's MOV, one of our MP4 videos with an Arabic version and captions in both languages (one as `.srt`), the largest videos we have, and speakers or headphones.

1. **Real recordings** (stage N).
   - The studio's recordings, named from the recording list sent with the reviewed script: open the list in Excel, then import the folder.
   - Look for: the clips' lengths, points entering with their segments in both languages, the captions' timing, and a language switch mid-slide.
2. **Converting** (stage Z) on a colleague's PC.
   - Add the MOV and the long recording, watch the progress, and press Cancel once.
   - Listen to two recordings from different sessions one after the other.
   - Look for: even loudness, and Cancel leaves nothing half-added.
3. **Video** (stage Y).
   - The MP4 with its Arabic version and captions. In the preview, play, pause, move the seekbar and switch language. Add a video started by a button.
   - Then: Edit… the Arabic captions, move one caption's start and end to the speech with Start here and End here, and Export as .srt…; open the file in the video team's subtitle tool, or in Notepad.
   - Look for: each caption shows when its words are spoken, and the .srt's Arabic reads correctly outside Haoua.
4. **Music, volume and seekbar** (stage U).
   - Music under a real voiceover (it should duck), and mute kept after resume.
   - On a slide with a voiceover, the seekbar read-only, then free.
5. **Pausing** (stage X).
   - Pause and play a slide with a voiceover, music and a looping icon. Press Space with focus on the slide and on a button.
   - Look for: a slide that moves on by itself waits while paused.
6. **Publish with the largest videos,** and note the time it takes (stage Z).

Add these slides to the rollout course and publish it again.

### Sitting 5: SCORM Cloud (about 2 hours)

You need a SCORM Cloud account, and the rollout course in all three standards. Play it in Chrome, Edge and Firefox, in English and Arabic.

Look for, in each:
1. **Animations:** fade, fly and float from each side, points one by one, a cue-point trigger, and a layer's timeline end. Motion paths and effects, and emphasis.
2. **Reduced motion:** with Windows' "Show animations" off, nothing moves. Paths jump to their end, effects fade, and only emphasis's colour pulse plays.
3. **Icons and illustrations:** an icon and a placeholder illustration show, and the zip has `licences/phosphor-icons.txt`.
4. **Media:** the Start overlay when the course opens without a click, sound, video with captions, the WebVTT files in the zip, music and the seekbar.
5. **Quizzes:** the Interactions report, for both standards. Phase 5's new kinds, the drawn questions (each by its own ID) and the attempt limit; SCORM 1.2's single-character answers (`a.1,b.2`) for matching.
6. **States, background and scrolling panel:** the policy panel enables the button and Next at its end, and in Arabic its scroll bar is on the left in each browser. Close the course mid-way, and it resumes on the right slide with the right states.
7. **The sample's scenarios** in `docs/verification/scorm-checkpoint.md`.
8. **cmi5** (Phase 4): the cmi5 package, which SCORM Cloud plays too.
   - Pass; then, as a new learner, fail, close the tab without passing, and launch again to pass. Reload once mid-course.
   - Look for: SCORM Cloud records completed and passed; the fail is recorded for the first session, closed tab and all; the reload asks, in both languages, to open the course again from the LMS; there is no Exit course unless SCORM Cloud gives a return address.

### Sitting 6: our real LMS (about 4 hours; after the test account arrives, and for items 6 and 7 after our Moodle team has installed cmi5)

The same rollout course and the client copy from sitting 2, in Chrome, Edge and Firefox, in English and Arabic.

1. **The package passes** in both languages, and an admin report shows the Arabic correctly.
2. **The client copy** publishes as a course of its own, with the client's name.
3. **Everything from sitting 5,** again on the real LMS. Add these:
   - **Phase 5's quizzes:** leave a timed quiz half-way, come back later, and check the time left is what it was; republish the course with one question's choices reordered, and check a returning learner meets that quiz again, without using an attempt, while the LMS keeps what it had.
   - **Conditions:** resume part-way through a slide with "every point visited".
   - **Navigation:** the resume slide and the reset slide, left and revisited.
   - **Converted media:** the converted video and recording from sitting 4 play.
4. **Expiry** (stage U), after the date set in sitting 2.
   - A learner with progress opens the course.
   - Look for: the message in both languages, nothing closes, and the learner's status, score and resume data are unchanged afterwards. Note what the LMS shows for a course that never called Initialize.
5. **Animations and pausing** in each browser, with "Show animations" on and off.
6. **cmi5** (Phase 4), the cmi5 package from sitting 2, through the cmi5 plugin.
   - Take it in English and Arabic. Pass; fail, close the tab, and pass in a new session; leave with Exit course.
   - Look for: the plugin shows the AU satisfied with the grade; the LRS has the statements, every question named in both languages and the fail before its session's terminated; Exit course goes back to Moodle.
   - Look for: each statement's learner is the Moodle username on our Moodle's address, with no name or email (`docs/guides/moodle-cmi5.md`). If the plugin's "custom account homepage" wasn't set, they show as `https://moodle.com`.
7. **Detailed tracking to an LRS** (stage 4E), the SCORM 2004 package from sitting 2, if a client has given a write-only key, or with our own test LRS.
   - Take it with one learner whose username is an email address, with pseudonyms off and then on.
   - Look for: the LRS has the statements and the copies of the result, as the username with pseudonyms off, and as the pseudonym Find pseudonyms gave with them on. Moodle's own record is unchanged. The key can't read anything.

### Sitting 7: accessibility (about 3 hours, with the WCAG reviewer for the last hour)

You need NVDA, the rollout course on the real LMS, and a tablet for touch.

1. **Screen readers** (stage X). NVDA with Chrome and Edge, in both languages, through the sample and the quiz with review.
   - Look for: each slide announced by number and title.
   - Look for: where focus lands after Next, after a slide's own button, and after closing a layer and a feedback layer.
   - Look for: the bar, menu, choices, seekbar and volume read with their names and states.
2. **NVDA elsewhere.**
   - Read the trigger builder's sentences aloud (stage T).
   - The visited tick (stage Q).
   - The quiz review in both languages (stage V).
   - The scrolling policy, read through, scrolled by keyboard, and by touch on the tablet (stage S).
   - The cmi5 package (Phase 4): Exit course at the end of the menu, in both languages, and the message after a reload.
3. **Zoom** (stage X) to 200% and 400% on the real LMS, in Chrome, Edge and Firefox.
   - Look for: slide text gets larger, and nothing needed is cut off.
4. **WCAG review:** go through `docs/verification/wcag-2.2.md` with the reviewer. Note each criterion they disagree with.
   - The accessibility statement in the player's menu (ADR 0042) says each course "is designed to meet" WCAG 2.2 AA. Only once the review passes, ask Claude Code to change the player label `statementAim` to say the course meets it, in both languages.

### Sitting 8: two machines and OneDrive (about 20 minutes)

You need a second PC signed in to the same OneDrive. Follow `docs/verification/two-machines.md`.

Look for: the project opens on the second PC with every slide, picture and recording, and changes made there come back.

### Sitting 9: Apple devices (about 2 hours)

You need a Mac with Safari, and an iPhone or iPad, with the rollout course on SCORM Cloud or the real LMS.

1. Draw-on and blink.
2. The nine course fonts, with Arabic letters joining in Tajawal, Cairo and IBM Plex Sans Arabic.
3. VoiceOver in both languages, as in sitting 7.
4. The scrolling panel's scroll bar side in Arabic.
5. Sound, music and the volume control.
6. Video on the Mac and on the iPhone or iPad (our tests can't play MP4 in WebKit).
7. Pausing.
8. Zooming on the Mac (the slide should keep fitting the window), and pinch zoom on the iPad.

Look for: anything that differs from Chrome. Note it with the device and iOS or macOS version.

### Sitting 10: colleagues (about 45 to 75 minutes per colleague, 2 or 3 colleagues)

Watch without helping, and write down the times and where each person got stuck. The test scripts:
- `docs/verification/phase-1-usability.md` (Phase 1's five tasks);
- `docs/verification/phase-1.5-usability.md`;
- `docs/verification/phase-2-usability.md` (a policy panel, a quiz with review, the client's look, movement and sound, reusing another course);
- `docs/verification/phase-3-usability.md` (a captioned video, recordings at even loudness with Cancel, emphasis, a course everyone can use, a format Haoua can't read);
- `docs/verification/phase-4-usability.md` (publishing as cmi5, explaining to a client what is reported, a client profile for cmi5 and Detailed, scenario slides, detailed tracking to a client's LRS).

- **Phase 5's five tasks,** below (everyday editing, question banks, attempts and time limits, and the new kinds of question).
- **Stage AD's five tasks,** below (building from our usual scripts: the import, the studio's list, a question Haoua missed, a change after recording, an assistant's question).

That's 35 tasks in all, too many for one session. Give each colleague two of the scripts, so each script is done by at least two people.

#### Phase 5's tasks

Have ready: Haoua Studio with Phase 5 on the colleague's machine; a course from a script with a content slide of three warning signs, a quiz of eight questions and a result slide, and a client profile with a `{PolicyURL}` detail. Give one card at a time; stop a task after 15 minutes. Don't explain the features first.

1. **Tidy a slide.** "On the warning-signs slide, make the three signs appear together as one, line them up with even gaps, give the other two the first one's look, and add a small table of who to call for each sign."
   - Watch: grouping (Ctrl+G or right-click), Align in Properties, the format painter, Insert › Table and writing in its cells; then F8 to see Arabic.
   - Done when: the group plays as one, the signs are evenly spaced in both languages, and the table has text in both languages.
2. **Links and a renamed team.** "The words 'our policy' should open the client's policy page, in each language. And the client now calls the helpdesk the service desk: change it everywhere."
   - Watch: Ctrl+K or the link button, choosing `{PolicyURL}`; the Find tab, both languages, Replace all, and whether they think of the translation table and the script.
   - Done when: the preview opens the policy in a new window, and no "helpdesk" is left on any slide in either language.
3. **A different quiz each try.** "Learners should get five of the eight questions, picked at random, and a new five if they try again."
   - Watch: the Question banks tab, moving questions in, More kinds of slide › Questions from a bank, the Draw tab, the result slide still scoring.
   - Done when: the preview asks five questions, and Try again asks a different set.
4. **Two attempts, ten minutes.** "Learners get two attempts at the quiz and ten minutes for it. One learner needs more time: make sure they can have it. Then tell me how you'd make a timed test where more time isn't allowed."
   - Watch: the Result tab's Attempts allowed and time limit; whether they leave "Let learners ask for more time" on; what they write as the reason; whether they find the Accessibility item in the preview's menu.
   - Done when: the preview shows the time in the bar, offers more time near the end, and says no attempts are left after the second fail.
5. **New kinds of question.** "Make a question where learners sort four emails into 'Report' and 'Delete', and one where they type the word for this kind of attack, in English or Arabic. Try both in the preview using only the keyboard."
   - Watch: More kinds of slide, the Question tab's places and items, the right answers in both languages; in the preview, Space to pick up, the arrows, Space to put down, and typing Arabic in an English course.
   - Done when: both questions report the right answer in the preview's LMS log, answered without the mouse.

#### Stage AD's tasks: building from our usual scripts

Have ready: Haoua Studio 0.7.0 on the colleague's machine; one of our usual two-column scripts, with no markers, that has a question without a "Correct answer" line; an AI assistant they may use. Give one card at a time; stop a task after 15 minutes. Don't explain the features first.

- [ ] **1. Start from our script.** "Start a new course from this script. Tell me what Haoua read, and what it wants you to check."
  - Watch: New project from a Word script; whether they read the import's summary and its list; Go to.
  - Done when: they can say how many questions came with their right answer, and name one thing the list asks them to check.
- [ ] **2. The list for the studio.** "The script has just been reviewed. Get the voice studio what it needs, and tell me what they should call the English recording of the first part of Slide 4."
  - Watch: Project › Export recording list…, the list in Excel, the "In the script" column.
  - Done when: they read the file name off the list (`S04_01_en.mp3`).
- [ ] **3. A question Haoua missed.** "This slide should be a question. Make it one, with the right answer the script gives."
  - Watch: the role menus in the Script tab, Make a question…, the preview, ticking the right answer, the Question tab afterwards.
  - Done when: the preview of the course marks the script's right answer right, in both languages.
- [ ] **4. A change after recording.** "The studio has recorded this slide, and now the writer has changed one sentence. Make the change, and tell me what needs recording again."
  - Watch: Edit or Pair in the Script tab, the code that stays fixed, and whether Haoua tells them which part needs recording again (Pair does; Edit doesn't yet).
  - Done when: they name the part to record again, and the other parts keep their codes.
- [ ] **5. An assistant marks a question.** "Ask the assistant to make this slide a question from its script, and build what it sends back."
  - Watch: Export as outline…, the guide, Import outline…, the "Right answers to confirm" list, the tick before Build.
  - Done when: the slide is a question in the script's words, and they checked its right answer before building.

Look for: the top issues each script brings up, sent to Claude Code to fix.

### Sitting 11: the Storyline benchmark (half a day to a day)

Rebuild one existing course in Haoua, timed part by part the way `docs/verification/value-check.md` describes, and compare it with the time it took in Storyline.

Look for: where the time went, part by part, and which steps were slower than in Storyline.

## Part 3: only if the code is ever shared

1. **A fresh copy without its history** (about 30 minutes). Do this if the repository is ever shared outside the company (a sale, a portfolio, open source). Two pushed commit messages from stage AC quote fragments of the company's scripts, and pushed history is never rewritten.
   - Look for: the shared copy has one commit. `private/` and real course content are not in it, and the company-text check (`scripts/check-company-text.mjs`) passes on every file.
