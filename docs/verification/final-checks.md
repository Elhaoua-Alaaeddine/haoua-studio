# Final checks (Haoua 0.8.12)

**How this works**
- Do the sessions in order. Times are rough.
- When something's wrong, note the slide, the language and the browser, and take a screenshot. Keep going; don't stop to fix it.
- After each session, send your notes to Claude Code. It fixes them and ticks the checklist for you.

## 1. Ask other people (today)

These take days or weeks, so send them first.

- [ ] **Code-signing certificate:** order it (`docs/guides/code-signing.md`). Until then, Windows warns when installing.
- [ ] **Cloudflare R2,** for automatic updates (`docs/guides/updates.md`). Someone needs to set up billing.
- [ ] **Moodle team:** send them `docs/guides/moodle-cmi5.md` so they can set up cmi5.
- [ ] **Our real LMS:** a test course and a test learner account.
- [ ] **Video team:** which video formats they use, and one real MOV file.
- [ ] **Voice studio:** real English and Arabic recordings for one course, named as they usually name them, plus one long recording (30+ minutes).
- [ ] **Designer:** the first 12 illustrations, with copyright given to the company in writing.
- [ ] **Devices to borrow:** a clean Windows 11 PC, a second PC with OneDrive, a Mac, and an iPhone or iPad.
- [ ] **Accessibility reviewer** for one hour in session 8 (optional).
- [ ] **A client's LRS key,** only if a client wants detailed tracking.
- [ ] **Legal advice on video patents,** only before selling Haoua. Send them ADR 0031.

## 2. Your sessions

### Session 1: Arabic wording

- [x] Player labels: done on 1 Dec.
- [ ] The illustrations' Arabic alt text: open `docs/verification/arabic-labels.html`, section "Illustrations: alt text". Each sentence should describe its picture plainly.
- [x] The policy template's text: done on 2 Dec, kept as it is.

### Session 2: Install ✓ done

Done on 6 Dec on another Windows 11 PC.

- [x] Check the installer is genuine. In PowerShell, run `Get-FileHash "Haoua Studio_0.6.0_x64-setup.exe"`; the result must match `SHA256SUMS.txt`.
- [x] Install it, following `installing.html`. The Windows warning looks like the guide's picture.
- [x] Open the sample, preview it and publish it.
- [x] Double-click a `.haoua` file. Haoua opens it.
- [x] Use Help › Copy diagnostics and paste it somewhere. It's readable.
- [x] Uninstall. Your projects folder is still there.
- [x] Windows N: skipped, no Windows N PC to test on.

### Session 3: Build the test course (about 4.5 hours, split it up)

Build one course with everything below. Later sessions reuse it.
Try each part in English, then press F8 for Arabic. Do it once at 100% Windows display scaling and once at 150%.

**Start from one of your real scripts**
- [ ] Start a new project from one of your normal scripts. New project fills in the Arabic course title from the script's cover, or asks you to type it. Read the import summary: it lists anything it didn't place, and nothing should be missing without being listed.
- [ ] A question that came in as plain text: mark its question, choices and feedback in the Script tab, then use Make question…, tick the right answer and build it. One undo puts it back.
- [ ] Change a few words in one part, then pair the slide again. Haoua says which recordings need redoing.
- [ ] Project › Import audio… with a folder of your real audio files. Check each file's slide, language and order, and assign any it couldn't match. Place them: a slide's files play one after another. Send one file to a reveal's layer: it plays when the reveal opens. Right-click one recording and Replace audio…; then import the folder again: only the changed file is offered.
- [ ] In the same table, remove a file with ×. Import the folder again: it isn't offered. Show removed brings it back. Files for the scenario video don't show at all, and "Slide Intro" files go to the intro.
- [ ] On the timeline, Add audio… puts a file at the playhead, in the language you're editing. Dropping a sound file from Explorer onto the timeline does the same.
- [ ] Put "Slide 5 - ARB.wav" and "Slide 5 - ARB - v2.wav" in your audio folder and import it: only v2 is offered. The other is under Show removed, as an older version.
- [ ] A slide with one recording: after Import audio…, the marks on the timeline sit in the pauses of the voice, and the report says how many. Right-click the recording, Split at pauses…; then click a part, put the playhead in it and press S (or Ctrl+B), and send one part to a reveal with Move to layer…: it plays when the reveal opens, with its captions. Drag another part along, then Join with next. Undo each. Replace audio… on a part: Haoua says which parts to check.
- [ ] Menus are at the start of the top bar, and everything you can add is under Insert. Drag the edges of the slide list, the right panel and the timeline; double-click an edge to put it back. Close and reopen Haoua: the sizes stay. No tab's words are cut, and Arabic fields read right to left.
- [ ] Ask an AI to make a slide a question. If neither you nor the script says which answer is right, Haoua asks you to choose it. The choices show without their letters.
- [ ] Ask an AI for changes beyond the script: a corrected typo, a new right answer, a pass mark, a slide added and one removed. Each change is listed in plain words, and Build waits until you tick each one.
- [ ] Import an outline that changes nothing, then one that asks for something Haoua won't build. Each says so, and why.
- [ ] Copy the AI guide and the outline: each Copy button says "Copied ✓" on itself.
- [ ] Ask an AI to fix a word in an Arabic title, such as a missing space. The change is listed beside the script's words, and the slide gets the new words.
- [ ] Let an AI lay out slides from your script. No slide shows two titles, and in both languages no point runs out of its box or over the next one. If too much is asked of a slide, the review says which slide and language before you build.
- [ ] Let an AI change a slide's title: the slide list and the course menu show the new title too. What you ticked before Build is already ticked in the check after it. Both columns of points are the same size.
- [ ] Export the outline after building and import it back unchanged: Haoua says there's nothing to build. Its two columns, icons and icon colours are as they are on the slides.
- [ ] Insert › Illustration…: sixteen illustrations, each saying what it's for, with no people and red only on warnings. Apply a client profile: they take its colours, while outlines stay near-black. In Preview they move; with Windows animations off, they stay still.
- [ ] Ask an AI for a second round of fixes. The copied messages start with "Change only what these messages say". If it changes a slide's script or title in the outline, Haoua says on which slides and ignores it, and an icon name it invented comes with the closest real one.
- [ ] Import a script whose Arabic has narrow spaces between words: the summary says how many became ordinary spaces, and long lines wrap in both languages. In a course imported before, the Script tab offers Make ordinary. An AI outline that only changes the spacing gets no "changed the script" warning.
- [ ] Ask an AI for a slide with reveal buttons: no button's words are also a point on that slide, or Haoua says so. Most slides get a different illustration.
- [ ] New project with the name of a project already in that folder: Haoua offers to open it or to make yours as "… 2", and the course title stays as you typed it.
- [ ] The Interactive scenario slide comes in as an empty video slide, with its script kept. Publish stops until the video is in.

**A language based on another**
- [ ] In Course settings › Languages › Add language, pick Arabic (United Arab Emirates). Based on already says Arabic, and the file word is EMI. Add it, then Import audio… with files named "Slide 4 - EMI": they go to it, and Arabic's files stay Arabic.
- [ ] Press F8 until the language menu says Arabic (United Arab Emirates). In Translations, type its own words for one slide; everything else shows Arabic in grey. Compare shows Arabic beside it.
- [ ] Export Translations to Excel. Arabic (United Arab Emirates) has its own column with only its own words. Type Emirati words in one empty cell, empty another, import: the first slide gets its words, the other shows Arabic again.
- [ ] Publish twice: English with Arabic (United Arab Emirates), then English with Arabic. In each, the course offers only those two, the names are right, and the Emirati one plays its own recordings and words. Publish lists any slide still without an Emirati recording.

**A language of its own**
- [ ] In Course settings › Languages › Add language, pick Urdu (Based on: None) and choose a font file for it. Fill its words from the Excel file and publish English, Arabic and Urdu: in the LMS the language button opens a menu of all three, Urdu reads right to left in its font, and no letter shows as an empty box.
- [ ] Publish Urdu alone: the course starts in Urdu, with no language choice slide and no language button.
- [ ] Add Urdu without a font file: it is in Noto Nastaliq Urdu. In the LMS, Urdu text shows in Nastaliq, its lines don't overlap, and English words and digits in it still show. Switch it to Noto Sans Arabic (plain) and publish again.
- [ ] On a video slide, give Urdu its own video and its own captions. In the LMS, Urdu learners see that video with its captions; English and Arabic learners see their own.

**Slides and movement**
- [ ] Timeline: drag bars and cue points. The bar under the mouse is the one that moves.
- [ ] Motion paths (a line and an arc) and entrance and exit effects. In Arabic, the paths mirror.
- [ ] Emphasis effects on a button, a picture and an icon. Each plays once, when expected.
- [ ] Pick an icon with the keyboard only.
- [ ] Hover and pressed states on a dark button and a light button. Both stay readable.
- [ ] A background with a logo, hidden on one slide.

**Logic and reuse**
- [ ] A rule: "Next only when every point is visited". The sentence the builder writes makes sense.
- [ ] One slide that resumes and one that resets. Hide Next on a slide that has its own button.
- [ ] Copy a slide with a recording and a picture from another project. Both still play.
- [ ] A policy slide from the template, with a real policy pasted in.
- [ ] Make a client profile, apply it, undo, then apply it again.
- [ ] Use Project › Copy for a client… and publish the copy. The original is unchanged.

**Editing**
- [ ] Group three objects and animate the group. They move as one.
- [ ] Align them and space them evenly. "Start" is the left in English and the right in Arabic.
- [ ] Copy one object's look onto another with the format painter.
- [ ] Add a table and write in it. In Arabic, the columns run right to left.
- [ ] Link some words to `{PolicyURL}` with Ctrl+K. In the preview, the link opens in a new window.
- [ ] Find and replace a word in both languages, the translation table included.

**Quizzes**
- [ ] A multiple-response question, and a checkbox slide.
- [ ] Put four questions in a bank and draw two. Preview twice: different questions on each try, the same ones when you come back.
- [ ] Two attempts and a 2-minute limit. After two fails, you see "You have no attempts left." Let the time run out once, and ask for more time once.
- [ ] One of each new question type, answered with the keyboard only (Space picks up, the arrows move, Space drops, Esc cancels):
  - drag and drop, with an icon on one item;
  - matching with drop-downs;
  - sequence;
  - text entry with an Arabic answer;
  - numeric.

**AI**
- [ ] Export the outline, have any AI fill it in, import it, check the review and build it. Undo once: everything goes back.

**Publishing**
- [ ] Publish as cmi5. Give the company domain when asked. Switch between Standard and Detailed: the list of what's sent makes sense.
- [ ] In the client profile, turn on pseudonyms and try Find pseudonyms with three usernames, one of them an email. Each gets the same code every time.
- [ ] Publish without an accessibility contact; Publish asks for one. In the course menu, Accessibility says "designed to meet WCAG 2.2 AA" and shows your contact.
- [ ] Use a font you installed yourself (not one Haoua or Windows comes with, as the other device may have it too) for one English paragraph with a bold word in it. Publish, and open the package on another device; a phone works. It looks the same, bold included, and the Arabic text keeps its font.
- [ ] (only if someone on the team saved profiles in 0.8.9) Give a client profile a brand font from your PC, then open and save the profile in Haoua 0.8.9 on a computer that still has it. Back in 0.8.12, open the profile: it names the font. Click **Pick it again**, and apply the profile to a course: the course uses the font.

When it's done, publish four versions, with the expiry a few days ahead (for session 7):
- [ ] SCORM 2004
- [ ] SCORM 1.2
- [ ] cmi5
- [ ] SCORM 2004 with "Send to LRS" on

### Session 4: AI apps (1.5 hours)

- [ ] Give the AI guide and a script to two different AIs, one of them on a free plan. Note what each made up or changed, and how many slides needed no fixing.
- [ ] **Claude Desktop** on a free account: Help › AI assistants… › Add to Claude Desktop. Note whether a free account can install it. Haoua should ask once, and nothing changes until you click Build.
- [ ] Turn off "Allow AI assistants" in the client profile. Claude gets refused.
- [ ] **LM Studio,** with the PC offline. It works, and it can't add text that isn't in the script.

### Session 5: Real recordings and video (2 hours, once the studio and video team reply)

- [ ] Import the studio's folder with Import audio… Points line up with their recordings in both languages, captions match, and switching language mid-slide works.
- [ ] Add the MOV and the long recording. Watch the progress bar and press Cancel once: nothing is left half-added.
- [ ] Play two recordings from different sessions back to back. Same loudness.
- [ ] A video with an Arabic version and captions: play, pause, seek and switch language.
- [ ] Put the scenario video into its slide and use "From script" for its captions. Then Edit… them: time one caption with Start here and End here, and export the captions as .srt. The file opens in a video player with the Arabic showing correctly.
- [ ] Music under a voiceover gets quieter, and mute stays on after reopening.
- [ ] Pause: a slide that moves on by itself waits.
- [ ] Publish with your biggest videos, and note how long it takes.

### Session 6: SCORM Cloud (2 hours)

Play the course in Chrome, Edge and Firefox, in English and Arabic.

- [ ] Animations, paths and emphasis all play.
- [ ] With Windows' "Show animations" off, nothing moves except a gentle colour pulse.
- [ ] Sound, video with captions, and music work. If sound is blocked, a Start button appears.
- [ ] Quizzes show in the Interactions report, including the new question types and drawn questions.
- [ ] Policy panel: Next unlocks at the end, and in Arabic the scroll bar is on the left.
- [ ] Close halfway and reopen. It resumes on the right slide.
- [ ] cmi5: pass once. Then, as a new learner, fail, close the tab, reopen and pass. The fail is still recorded, and reloading asks you to reopen the course from the LMS.

### Session 7: Our real LMS (3 to 4 hours, once you have the test account)

- [ ] The course passes in both languages, and the admin report shows Arabic correctly.
- [ ] The client copy works as a course of its own.
- [ ] Repeat the session 6 list here.
- [ ] Leave a timed quiz halfway and come back later. The time left is the same.
- [ ] Republish with one question's choices reordered. A returning learner redoes that quiz without using up an attempt.
- [ ] After the expiry date, the course shows a message in both languages, and the learner's results don't change.
- [ ] **cmi5,** once the Moodle team has set it up: pass, fail then pass again, and leave with Exit course, which goes back to Moodle. In the LRS, learners show as their Moodle username, not moodle.com.
- [ ] **LRS tracking,** if you have a key: use a learner whose username is an email address. With pseudonyms off, the LRS shows the username; with them on, the code from Find pseudonyms. Moodle's own record doesn't change.

### Session 8: Accessibility (2 to 3 hours)

- [ ] NVDA with Chrome and Edge, in both languages:
  - each slide is read with its number and title;
  - after Next, or after closing a layer, focus lands somewhere sensible;
  - buttons, the menu and choices are read with their names.
- [ ] The policy panel by keyboard, and by touch on a tablet.
- [ ] Zoom the browser to 200% and 400%. Text gets bigger, and nothing important is cut off.
- [ ] If you have a reviewer, go through `docs/verification/wcag-2.2.md` together. If it passes, tell Claude Code to change "designed to meet" to "meets".

### Session 9: Two PCs with OneDrive (20 min)

- [ ] Follow `docs/verification/two-machines.md`. The project opens complete on the second PC, and changes made there come back.

### Session 10: Mac and iPhone or iPad (2 hours)

In Safari:
- [ ] Arabic letters join properly in Tajawal, Cairo and IBM Plex Sans Arabic.
- [ ] VoiceOver in both languages.
- [ ] The policy panel's scroll bar is on the correct side in Arabic.
- [ ] Sound, music, volume, video and pause.
- [ ] Zoom on the Mac and pinch on the iPad. The slide still fits.

Note anything that differs from Chrome, with the device and its version.

### Session 11: Storyline comparison (half a day)

- [ ] Rebuild one real course in Haoua, timing each part. Compare with how long it took in Storyline, and note which steps were slower.

## 3. Optional: a colleague's fresh eyes

By now you know Haoua too well to notice what confuses a newcomer. If you can, sit one or two colleagues down with the task cards in `docs/verification/phase-*-usability.md`. Watch without helping, and note where they get stuck.

## 4. Only if the code is ever shared

- [ ] Ask Claude Code for a fresh copy without the history.
