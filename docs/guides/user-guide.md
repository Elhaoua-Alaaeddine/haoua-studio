# Haoua Studio user guide

Haoua Studio builds our security-awareness courses in English and Arabic, and publishes them for the LMS as SCORM packages. If you know Storyline, most of it will feel familiar: slides, layers, triggers, states, a timeline and a player, with Arabic built in rather than added on.

This guide is for version 0.8.12. To install it, see "Installing Haoua Studio". Hover over an ⓘ, or Tab to it, for more about a field or a message. For keys, press the keyboard button at the start of the editor's top bar, after Help (Keyboard shortcuts).

## 1. Projects

A project is a folder with your course in it, in `Documents\Haoua Studio` unless you choose another. It saves as you work: there is no Save button to remember. Ctrl+S saves at once and shows "All changes saved".

The home screen offers:
- **New project…**, started from:
  - the **Security-awareness starter**, with six slides in both languages;
  - a **Blank course**;
  - **Word script**, a two-column English | Arabic script that Haoua turns into slides. The course's Arabic title comes from the script's cover when it has one; our covers give the English title only, so New project asks you to type the Arabic title before it starts.
  If the folder already has a project by the name you type, New project says so and offers to open it, or to make yours as "… 2". The folder takes the new name; the course title stays as you typed it.
- **Open…**, for a project's `.haoua` file or a single-file export (`.haouapkg`). You can also double-click either in File Explorer.
- **Open sample course**, to look around safely.
- **Client profiles**, for each client's colours, logos and details (section 11).

**Sharing a project.** A project folder can live in a OneDrive or SharePoint folder that syncs. Two people can work on it, one after the other or at the same time, and their changes join up. To send a project by email or keep a backup, use **Project › Export single file…**. Opening that file makes a new project from it.

## 2. The editor at a glance

- **Top bar:**
  - **At its start:** the menus, **Project**, **Course settings**, **Translations**, **Variables**, **Help** and Keyboard shortcuts.
  - **Next:** Undo and Redo, and the course's name.
  - **At its end:** **Preview**, **Publish**, the language switch (**EN | ع**) and **Compare**.
- **Left:** the slides, in course order. The **Course background** sits at the top (section 10).
- **Middle:** the **stage**, the slide as learners see it. Above it, in one row:
  - **Insert**;
  - the format painter, the animation painter and **Mirror for Arabic**, as icons: hover over one for its name;
  - with a picture selected, its tools.
- **Right:**
  - **Properties** for the selected object, or for the slide when nothing is selected;
  - **Triggers**;
  - **Question** or **Result** on quiz slides;
  - **Script**, the slide's narration and on-screen text from the script.
- **Bottom:** the slide's **Layers**, and its **Timeline**.

**Making room.**
- **Resizing:** drag the edge of the slide list, of the panel on the right or of the timeline to make it wider, narrower, taller or shorter. You can also Tab to the edge and use the arrow keys.
- **Back to the first size:** double-click the edge.
- **Remembered:** Haoua keeps the sizes on this computer.
- **Tabs:** a panel never gets narrower than its tabs, so their words always show whole.

Right-click the stage, a slide or a layer for its commands. The usual Windows keys work: Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+D, Ctrl+Z, Ctrl+Y and Delete.

## 3. Two languages

Every text has an English and an Arabic version.
- **EN | ع**, or F8, switches the language you are editing and previewing. Arabic slides mirror: what is on the left in English is on the right in Arabic.
- **Compare** shows the other language beside the stage, so you can check one against the other.
- **Missing translations** are marked on the slide and in the slide list until both languages have the text.
- **Translations** opens the translation table: every text of the course in two columns. Export it to Excel for a translator, then import it back.
- **Text direction:** a paragraph can be right-to-left or left-to-right (Right or Left Ctrl+Shift), for example an English email address inside Arabic text.
- **Numerals:** Course settings › Text chooses Western or Arabic-Indic digits for numbers the player shows, such as the score.
- **A course in one language:** Course settings › Languages › Main languages sets English only or Arabic only. The player then has no language switch, the language-choice slide's other button disappears, and Publish doesn't ask for the other language. Text already written in it stays in the project.

## 4. Slides and objects

**New slide** adds a blank slide after the current one (Ctrl+M). **More slide types** adds a ready-made one:
- Click to reveal, with or without "Next after every point";
- Scrolling policy;
- Multiple choice, Multiple response and True/false questions;
- a Result slide.

**Insert**, above the stage, adds:
- a Text box, a Rectangle or an Ellipse, a Button or a Hotspot;
- a Picture…, also by dragging files in from File Explorer;
- a Video… (MP4), the same way;
- an Icon… or an Illustration… from the libraries. The illustrations are a starter set of sixteen, each saying what it is for: phishing, passwords, public Wi-Fi, a found USB stick and more. They show devices and objects, never people, and they take the client's colours, with near-black outlines; red, in most clients' colours, only marks a warning. Their parts move gently while they show, and stay still for learners who turn animations off. Each comes with alt text in both languages for when you untick **Decorative**;
- the Client logo or Our logo, which show the logos from the client's profile;
- a Scrolling panel;
- a Table.

**Tables.** **Insert › Table** adds a table of three rows and three columns.
- **Writing in it:** double-click a cell to write in it, in the language you are editing. Esc leaves the cell.
- **Rows and columns:** Properties sets how many (up to 20 rows and 8 columns), whether the first row and the first column are headers, the headers' fill, and each column's share of the width.
- **Two languages:** rows and columns are the same in both languages; each cell's text is per language. In Arabic the first column is on the right.
- **For learners:** it is a real table, so screen readers read each cell with its header.
- **Everywhere text goes:** each cell has its own row in the translation table, find and replace searches cells, and publishing reports a cell written in one language only.
- **From an outline:** an AI assistant can put a table in the place for points, each cell copied from the script.

**Groups.** Select two or more objects and press **Ctrl+G** (or right-click › Group).
- **Together:** the group moves, resizes, shows, hides and animates as one. Triggers can show or hide it, and it has its own row on the timeline, with an entrance and an exit.
- **One member:** a click on a member selects the whole group. Double-click a member to select it on its own, for example to edit its text.
- **Ungrouping:** **Ctrl+Shift+G** ungroups, and the objects stay where they are.
- **What can't be grouped:** a group can't hold another group, a scrolling panel, or what is in one.
- **In Arabic:** "Mirror layout for Arabic" mirrors a group with what is in it.

**Align and distribute.** With objects selected, Properties shows **Align**:
- **Start, centre and end, across:** "start" is the left edge in English and the right edge in Arabic.
- **Top, middle and bottom, down.**
- **What they align to:** one object aligns to the slide; two or more align to the edges of the ones selected.
- **Distribute across or down:** three or more objects get even gaps between them, the first and last staying where they are.
- **Per language:** everything happens in the language you are editing, as other position changes do.

**Format painter and animation painter.** Select an object, then click a painter (the brush or the wand beside Insert), and click the object to paint.
- **The format painter** gives that object's look: fill, border, corners, opacity, text size and colour, states, and in each language its text's formatting and alignment. Colour roles stay roles. Links stay with their words.
- **The animation painter** gives its entrance, exit and emphasis.
- **Painting more than one:** double-click a painter to keep painting; Esc, or a click on empty space, stops.
- **Inside a text box:** the text toolbar's painter picks up the formatting where the caret is, and gives it to the next words you select.

**Properties** shows the selected object's position and size, look and colours, animations and alt text. Give every picture, video, icon and hotspot alt text in both languages, or mark it decorative: screen readers read it to learners.

**Links in text.** Select words in a text box and press **Ctrl+K** (or the link button in the text toolbar).
- **What a link can be:** a web page (`https://…`), an email (`mailto:…`), or a company detail such as `{PolicyURL}`, so each client's copy links to its own page.
- **Per language:** each language has its own links, so the Arabic text can go to an Arabic page.
- **For learners:** links open in a new window, never inside the LMS, and screen readers hear "(opens in a new window)" in the learner's language.
- **On the stage:** links show underlined but don't open.
- **Publishing checks them:** a link with no address, or one that isn't a web page or an email, stops publishing. These are warnings:
  - an `http://` address;
  - fewer links in one language than in the other;
  - a link in a button, or in text the learner clicks, where it shows as plain text.
- **From a Word script:** the script's own links come in with it.
- **In the translation table's Excel file:** linked words are blue and underlined, and their addresses are in a hidden "Links" column. Translators can change the words; the links stay on them.

**Fonts.** You can use any font, as in Storyline: the fonts Haoua comes with, any font installed on your computer, or a font file a client sends you.
- **The font menu.** It is in the text toolbar, in **Course settings › Text** for English and Arabic, and next to each added language's name. It lists:
  - **Course fonts:** the fonts Haoua comes with, then those you added;
  - **On this computer:** Windows' fonts and the ones you installed yourself;
  - **Missing Arabic letters** (or English, or Urdu…): fonts that can't show all of that language's letters, listed apart so you don't pick one by mistake;
  - **Add font file…:** a .ttf, .otf, .ttc, .woff or .woff2 file.

  Type a font's first letters to jump to it.
- **The course keeps its own copy.** Picking a font from your computer or a file copies it into the course, every weight and style. This takes a second or two. The course then looks the same on a computer without that font, in the preview, in every package and in client copies.
- **For one piece of text.** Select words in a text box and pick a font in the text toolbar. It changes only the language you are editing: picking a font for the English text doesn't change the Arabic text. Letters that font lacks come from the box's font.
- **Bold and italic** use the font's own bold and italic when it has them. Haoua makes them only for a font that has none. Variable fonts keep all their weights.
- **What a package carries.** Only the fonts its slides use, and of each only the weights and styles its text needs: a font used for plain and bold text goes in as its regular and bold, not its italics. They are compressed as WOFF2 with their letters unchanged. If the fonts you added make a package more than 5 MB larger (a Chinese font can be 15 MB or more), Publish says so, with each font's size. You can still publish; the course just takes longer to open.
- **Licences.** Haoua doesn't check a font's licence. Make sure the font's licence lets it go into your courses.
- **What Haoua can't read:** a WOFF2 file holding several fonts. Haoua says so, and you can use the font's .ttc or .ttf file instead.

**Find and replace.** **Ctrl+F** opens the **Find** tab beside the stage, and **Ctrl+H** puts the caret in its replace field.
- **Where it looks:** course and slide titles, text on slides and layers, alt text, answer choices, and the script.
- **Choices:** the whole course or this slide; English, Arabic or both; match case; whole words only.
- **Arabic** is found whatever its diacritics and tatweel, and أ إ آ ا, ة ه and ى ي count as the same letter. **Exact Arabic** turns that off.
- **Results:** click one to go to its slide, object and language.
- **Replacing:** **Replace** changes one result, and **Replace all** changes every one in a single step that Ctrl+Z undoes. New words take the formatting of the words they replace. Variables and company details in the text are never changed.
- **The script** is found but never replaced, since slides are held to its words.
- **The translation table** has its own find box: it shows only the rows with your words, and **Replace in list** changes those.

**Text that doesn't fit its box** has a dashed red outline on the slide, in the language you are editing (English and Arabic texts differ in length, so check both with F8). Properties says in which language it doesn't fit and offers three fixes: **Shrink to fit** makes the text smaller until it fits in every language, down to 12 px; **Move to reveal** keeps what fits and puts the rest on a layer that a "More" button on the slide opens; **Move to slide** puts the rest on a copy of the slide right after it. Publishing warns about each box that doesn't fit, in each language.

**Video.** Haoua plays MP4 video (H.264 with AAC sound). A video you add never covers the slide's text: it takes the layout's picture place, or a free spot, and on a layout with no picture place the slide changes to one that has it. The notice bar says so, with Undo. MOV, AVI, WMV and MKV files with H.264 inside are made MP4 as you add them, with a progress bar and Cancel; Haoua tells you when a file is in a format it can't read yet. In Properties:
- **The file:** the same video in every language, or a version for the language you are editing. Any other language can have its own; one based on another plays that language's until it does.
- **Plays:** with the slide, from its place on the timeline, or when a trigger plays it (the trigger actions "Play a video" and "Stop a video").
- **No sound** for silent video.
- **Captions:** a row for every language in the course. Import a WebVTT (.vtt) or SubRip (.srt) file for each. Publishing lists any language whose video or captions are missing. **Edit…** beside a language's captions fixes their timing to the speech: type each caption's start and end in seconds, or pause the video where a caption should start or end and press **Start here** or **End here**; the play button beside a caption plays just that caption. You can also change a caption's words, add one or remove one. **Export .srt…** saves them as a SubRip file for the video team, whose timed file you can import back.

**Emphasis** draws the eye to something already on the slide: Properties › Emphasis offers pulse, grow and return, spin, teeter and colour pulse, played a set time after the object appears or when a trigger plays it ("Emphasise an object", for example at a cue point). Learners who turn off animations in Windows see only the colour pulse.

**Recordings and music** are converted as you import them: recordings to AAC (M4A) in mono at the course's quality, 48 kbit/s unless you change it in Course settings › Music and seekbar, and music in stereo at twice it. Their loudness is evened out, so one recording isn't louder than the next. Publishing warns you when a video with sound has no captions in a language.

**On Windows N editions** (sold in Europe and Korea without Windows' media encoders), Haoua can't convert until the Media Feature Pack is installed: Settings › System › Optional features › View features (on Windows 10, Settings › Apps › Optional features › Add a feature), then restart the computer. Until then, recordings and music go in as they came, without the course's quality or even loudness, and Haoua says so; an MP4 video that browsers play goes in as usual, and any other video is refused with the same instructions. Everything else works.

**Colours** come from the course's colour roles (Primary, Secondary, Accent…), set in Course settings › Colours or by a client profile. Change a role and everything using it changes.

**States.** Buttons and shapes have states: Normal, Hover, Pressed, Selected, Visited and Disabled. Hover and pressed looks are automatic. A button that opens a layer shows a tick once it is visited.

## 5. Layers and triggers

**Layers** are parts of a slide shown on top of it, such as feedback, a pop-up or a reveal. **New layer** adds one. A layer can:
- hide the others when it opens (on by default);
- be the only part of the slide the learner can use while it shows (modal);
- pause the slide's timeline.

**Triggers** say what happens. Each reads as a sentence built from menus, for example "When the learner clicks Why button, show layer Why it matters".
- Triggers can jump to a slide, show or hide layers and objects, change states, set variables, move objects along a path, open a web page and run the quiz.
- **Conditions.** "Only if" adds conditions on variables or objects' states, all or any of them, such as "Next works only when every point is Visited".
- **Variables** (header › Variables) hold values that triggers set and test, and text can show them.

## 6. Timeline and animation

The **Timeline** shows when each object appears and disappears. Drag the bars, or use the arrow keys, to change timing. Play the timeline on the stage with the playhead. Cue points let triggers wait for a moment in the slide.

In Properties:
- **Animations:** entrances and exits (fade, fly, float, zoom, grow, wipe, split, bounce, swivel), and motion while an object shows.
- **Motion paths:** a line or an arc an object moves along, started on the timeline, at a cue point or by a trigger.
- **Slide transitions:** a fade into the slide.

All of them mirror for Arabic where it matters. Learners who have asked Windows for less motion see everything without movement.

## 7. Scripts, recordings and captions

- **Our scripts.** Writers write in Word, in our usual two-column format (English on the left, Arabic on the right, a heading row for each slide), with no markers. Import one with **Project › Import script…**, or start a project from one. Haoua reads it by its shape:
  - a point written as a heading over its explanation gets its heading in bold, and a paragraph after a plain list ends the list;
  - directions to the builder ("Narration:", "Prompt on screen:", "User Interaction Moment") are left out, and the import's list says where; a speaker's name in front of what they say stays;
  - a question comes with its answers and its right answer, from a "Correct answer" line or the Arabic answers written in green; a question headed only "Q2" is named after its question. Answers lose the letters or numbers in front of them ("A.", "أ-", "1."), so they can be shuffled;
  - a scenario comes with its options, each outcome on its own layer, and the results slide with the pass mark;
  - the slide titled "Interactive scenario" (السيناريو التفاعلي) comes in as a scenario video instead: see below.

  Nothing is dropped silently: a line it can't place, such as feedback after a question's answers, stays in the slide's script and is listed. The import's summary says what it read and what to check.

  Word often puts no-break spaces between words, which keep the words together on a slide so a line can't wrap there. The import makes them ordinary spaces and its summary says how many. One after a number, as in "24 hours", stays. In a course imported before 0.8.7, the Script tab says how many there are and **Make ordinary** changes them all, in the script and on the slides, as one undo. The check before publishing reminds you of them.
- **The Script tab** shows each slide's script, split into parts with codes. The codes follow the script's own numbers: "Slide 4" gives S04_01, S04_02…, and "Q2" gives Q02_01…, whatever slides you add in front. **Put on slide** places a part's words on the slide: only what the slide needs goes on screen, and every part is still heard and captioned. When the English and Arabic don't split the same way, **Pair** lets you mark where each part starts, down to single lines.
- **A question the import didn't recognise.** In the Script tab, give its parts their roles in each part's menu: Question, Answer, Right answer, Place or match, Typed answer, Feedback if right, Feedback if wrong. Then **Make question…** shows the question they make, in both languages. Choose its kind, tick the right answers and, for drag and drop or matching, say where each item goes. Building makes the slide that question, keeping its script and recordings; feedback goes on its Correct and Incorrect layers and is heard there. One undo takes it back. An assistant's outline can mark a question too, when you ask it to: if neither the script nor you named the right answer, you choose it in the outline's review before **Build**.
- **Scenario videos.** Our scripts' "Interactive scenario" slide is usually a video of the scenario. It comes in with an empty video place and no text, and the import's summary says "Scenario video: add the video". When the video team's file arrives, select the video and choose **Replace…** in Properties. The slide's script stays in the Script tab as what the video says: beside each language's captions, **From script** makes captions from it, timed across the video by length: they won't match the speech until you fix them with **Edit…**, or send them as an .srt file to the video team to time. The check before publishing stops a scenario video that has no video yet. In the slide's Properties:
  - **Studio records voices** puts its script in the recording list; it is off at first, as the video usually has its own voices;
  - **Make interactive** builds the scenario template on the slide instead, from its script: a button for each option and each outcome on its own layer.
- **Recordings.** Our audio is recorded from the script before Haoua has it. **Project › Import audio…** reads each file's slide and language from its name, such as "Slide 4 - ENG", "Q2 AR" or "Slide Intro - Arabic": spacing, hyphens and capitals don't matter, and the rest of the name, such as a speaker or "narrator 2", is a label. A table then shows each file's slide, language and place on the slide. Change any of them, and assign the files it couldn't match. Click **×** on a row to leave a file out: Haoua remembers it, and importing the folder again doesn't offer it. **Show removed** lists them, each with **Bring back**. On a click-to-reveal slide, a reveal's own recording can go to its layer: choose the layer under "where it plays", and its file plays when the reveal opens, with the parts of the script heard there. Slides with audio in only one language are flagged. Files for a scenario video aren't shown at all, unless the slide's **Studio records voices** is on. Nothing changes until **Place**, which converts the files (AAC, loudness evened out) and places them, as one undo.
  - **Versions.** When two files are for the same slide and language and their names differ only by a version ("v2", "v3", "final", "new", "updated"), Haoua keeps the newest: final, then new or updated, then the highest number. The others are left out, under **Show removed**, with "Older version, replaced by …". **Bring back** keeps one for good. If the older file was placed before, the newer one replaces it and keeps its timing.
  - **Several files on a slide** play one after another in the order shown, numbered ones first. The slide's script is spread across them by length, in each language. Then each part's start moves to the nearest pause in the voice, within a second and a half, so its text boxes and captions start with it. The report says how many marks found a pause. A mark with no pause close stays where the length put it. Drag the marks on the timeline to fit the rest, and use **Edit captions…** on a recording to fit its captions.
  - **On the timeline**, right-click a recording to **Replace audio…** (or drop a sound file on it), **Edit captions…** or **Remove** it, and drag it to move it. A replacement keeps the slide's timing where it can: the recordings after it move by the difference, and Haoua says what moved.
  - **Cutting a recording.** With one recording per slide, a reveal can still have its own narration. Right-click the recording:
    - **Split at playhead** cuts where the playhead is, or at a pause within half a second of it. Click anywhere on the timeline (the ruler, a track or a recording), then press **S** or **Ctrl+B** to do the same to the selected recording (the one you last clicked), or to the one under the playhead;
    - **Split at pauses…** offers cut points at the pauses where the script's parts start, or at the longer pauses if it has one part; untick any you don't want, then **Split**.

    Each part is then a recording of its own: drag it along to add space, or use **Move to layer…** to play it when a reveal opens, its script parts, marks and captions going with it. **Join with next** puts two parts back together. Each is one undo. Cutting never changes the file, and each language is cut on its own. **Replace audio…** on a part replaces the whole recording: the cuts move to the same places in the new file, to a pause where there is one, and Haoua lists the parts whose start you should check.
  - **Importing the folder again**, as when a client asks for different words, offers to replace only the files that changed. The matches you corrected are remembered for next time.
  - **Add audio…**, on the timeline, is the plain way in. Nothing is matched or checked: the file goes on the slide or layer you are editing, in the language you are editing, at the playhead. Dropping sound files from File Explorer onto the timeline, away from any recording, does the same. Write its captions with **Edit captions…**.
  - **Export recording list…** is for a studio that records after Haoua has the script: an Excel list with a file name for each part of the script. Once it is saved its codes are fixed: they can't be renamed, and pairing again keeps each with its own words. Files named that way go to their parts.
- **Markers (optional).** **Help › Script markers…** gives writers who want them a Word template whose first page explains the markers. A marked script imports exactly as written.
- **Captions** are made from the script's own words. Learners turn them on with CC.
- **More languages.** Beyond English and Arabic, a course can have as many languages as you like: Urdu, Hindi or French, or a regional one such as Arabic (United Arab Emirates). They are in **Course settings › Languages**: the list shows each language the course has, and **Add language**, below it, adds one.
  - **Adding a language.** Type in **Find a language** and pick it from the list: Haoua fills in its code (such as ur), direction, digits, its **File word** (the word that marks its audio files, such as URD) and its **Learner name** (the name learners see, in the language itself). Change any of them. For one that isn't listed, choose **Custom…** and type its name and code. **Player labels** sets whether the player's own buttons are in English (the default) or Arabic for it: they aren't translated.
  - **Based on.** A language can be based on another of the course's languages. It then uses that language's words and recordings until it has its own, and always its player labels, fonts, digits and direction. Picking a regional version of a course language fills in **Based on** for you: Arabic (United Arab Emirates) is based on Arabic. Its code starts with the other language's (ar-AE). A regional English or Arabic is always based on English or Arabic. Choose **None** for a language with its own of everything.
  - **On the language choice slide,** a button for it is added to the language choice slide, in the style of the others; with many languages they wrap onto a second row. The English and Arabic buttons need no words in it: in every language they show "English" and "العربية". The slide's title shows a line in each language, one under another, the same whichever language is shown, since learners read it before they choose: type the new language's line on the stage while you edit in it, or in **Translations**. Until then it is the slide's one missing text, and the other lines still show. The title grows upward to hold the new line. When there are too many lines to fit (six languages, say), they all get smaller by the same amount, down to 24 px, and stay clear of the buttons. If they still don't fit, Publish says so: shorten the lines, or make the title box wider.
  - **A language based on none** never shows another language's words: until you give it some, it has none, and Publish says what's missing. A right-to-left language uses the Arabic layout, a left-to-right one the English layout. If its text needs more room, **Shrink to fit** gives it its own text size without changing the others.
  - **Its font.** Haoua comes with Noto fonts, regular and bold, for many scripts: Urdu, Devanagari (Hindi, Marathi, Nepali), Bengali, Malayalam, Tamil, Telugu, Kannada, Gujarati, Gurmukhi (Punjabi), Sinhala, Thai, Burmese, Ethiopic (Amharic), Hebrew, Arabic (Persian, Pashto), and Noto Sans for Russian, Greek and Vietnamese. Adding a language picks the one for its script, and **Font** next to its name changes it. Urdu is in **Noto Nastaliq Urdu**, with taller lines so its letters don't overlap; **Noto Sans Arabic** is its plain choice. On any slide, letters a language's font lacks come from the course font, then from the fonts of the package's other languages: an Arabic word on an English slide is drawn in the Arabic course font. A package carries only the fonts of its languages, so an English-only copy has no Arabic font, and Publish lists such a word's letters. On the language choice slide and in the player's language button and menu, each language's name is drawn in its own font: اردو in Nastaliq, العربية in the Arabic course font.
  - **A font of your own.** For Chinese, Japanese and Korean, or any font you like, pick one from your computer or **Add font file…** in the language's font menu (see **Fonts** in section 4). Publish lists any letters that no font in the package can show, so nothing appears as empty boxes in the LMS. A font file chosen for a language in an earlier version stays until you remove it or pick another font.
  - **Recordings.** **Import audio…** knows each language's files by its file word. The recording list has a column for each language based on none. The text of a language based on another is timed by its own words where it has them, else by the other's.
  - **Words.** Type them on the stage while you edit in the language, or in **Translations**, which has a column for each. A language based on another shows that language's words in grey until it has its own; emptying a cell goes back to them. One based on none is marked **Missing** until it has words. On a language choice button it shows the language's name in grey instead, and isn't missing. The Excel file has the same columns.
  - **Scripts.** **Project › Import language script…** reads a language's column in your script (headed with its name, code or file word, such as "Urdu") or a script of its own, matched by slide numbers (Slide 4, Q2). Recording codes never change; what can't be matched is listed. A script with such a column also fills it in when you import it. In the **Script** tab, each part shows its words in the language you're editing.
  - **Editing.** The language menu at the end of the top bar lists every language; F8 goes to the next, Shift+F8 back. **Compare** shows any other one beside the stage. In the slide list, a slide missing words in a language shows that language's short name, such as **UR**.
  - **Publishing.** **Publish** asks which languages go into the package, as many as you like, but only one of a language and those based on it: for example English with Emirati Arabic for one client, English, Arabic and Urdu for another. **Copy for a client** asks the same. Learners can choose only those: with two, the player's language button switches between them; with three or more, it opens a menu; with one, there is no language button and the language choice slide is skipped. Each plays under its own code (ur, ar-AE) for the LMS. The check before publishing lists missing words and recordings in each language, and letters a font can't show.

## 8. Quizzes

- **Questions:**
  - **Multiple choice** and **True/false**: one right answer.
  - **Multiple response**: learners tick boxes. The answer is right only with every right box ticked and no other.
  - **Graded slides**: any slide, such as one with checkboxes or buttons, becomes a question with **Properties › Grade as question**. Its right answer is a set of conditions, and Next grades it.

  - **Drag and drop** (Phase 5): learners drag items onto places, such as emails onto "Report" and "Delete". Several items can share a place; an item that goes nowhere is a distractor. Each item and place can have an icon or picture beside its words (**Icon…** or **Picture…** in the Question tab), as design: the words stay, and are what screen readers say.
  - **Matching:** learners match each item with one of a second list, by dragging, or with a drop-down beside each item (the author's choice per question).
  - **Sequence:** learners put items in order. You write them in the right order; learners get them shuffled.
  - **Text entry:** learners type the answer. It is checked against every right answer in both languages, ignoring case, spaces, Arabic diacritics and tatweel, the alef forms, taa marbuta and haa, yaa and alef maksura, and Arabic-Indic digits, unless the question asks for the exact answer.
  - **Numeric:** learners type a number, in Western or Arabic digits; the right answer is a number or a range (10 ± 0.5 is 9.5 to 10.5). Anything that isn't a number gets "Type a number", never a mark.

  All of these are all or nothing, answerable from the keyboard alone (Space or Enter picks an item up, Tab or the arrows move it, Space or Enter puts it down, Escape puts it back), and mirrored in Arabic. They come from **More slide types**, or from a Word script (`[TYPE]`).

  The **Question** tab sets the right answer, the feedback layers, points and the reporting IDs the LMS sees.
- **Result slides** score the questions since the result slide before them, or the ones you tick in the **Result** tab. A course can have several. Only one sends the score to the LMS: the last, unless Course settings › Quiz chooses another. Learners who fail can **Try again**, if the course allows it.
- **Attempts allowed.** The **Result** tab can limit the attempts at a quiz, from 1 to 10 (as many as learners like by default).
  - **After the last failed attempt,** Try again gives way to "You have no attempts left." in the learner's language, and the LMS hears the fail at once.
  - **Across visits:** attempts count within the LMS's attempt. Closing and reopening the course doesn't give them back; a new attempt in the LMS (Moodle's "Number of attempts", for example) starts the count again.
  - **From a Word script:** `[ATTEMPTS] 2` on the results slide.
- **Time limits.** In the **Result** tab, **Limit the time** sets the minutes, from 1 to 120.
  - **For learners:** the clock starts at the quiz's first question and shows in the bar ("Time left 4:59"). Screen readers hear the time left at 5 minutes and at 1 minute.
  - **More time:** "Offer more time" is on unless you turn it off. 20 seconds before the end, learners are offered ten times the limit, as WCAG 2.2 asks. Turn it off only where the limit is the point, such as a timed test, and say why in both languages: the reason goes in the course's accessibility statement, and Publish stops a course without it.
  - **Closing the course** stops the clock; coming back, learners have the time that was left. A crash or a dropped connection never costs them time.
  - **When time runs out,** questions not answered count as wrong, and learners go to the result slide, which says time ran out. Try again starts a new clock.
  - **From a Word script:** `[TIME] 10` on the results slide.
- **Republishing a course learners have started.** A quiz you change (its choices' order, a right answer, a bank) starts again for a learner who comes back, without using one of their attempts; what the LMS already holds, such as a pass, stays. Changing only the words doesn't restart anything.
- **Resume data in SCORM 1.2** is limited to 4,096 characters. Publish warns when a course could come close. Past the limit, a learner who leaves and comes back first loses words typed but not yet submitted, never their place, results or attempts.
- **The accessibility statement.** Every published course has **Accessibility** at the end of the player's menu: the standard the course is designed to meet (WCAG 2.2 AA; it doesn't claim the course meets it until our WCAG review is done), how to use it from the keyboard, captions, the language switch and zoom, each timed quiz's extra time or your reason it has none, and whom to contact. Whom to contact is the company detail **AccessibilityContact**: Publish asks for it when the course has none, and a client profile can carry it. With the menu turned off, learners can't open it; Publish warns when that hides a reason.
- **Review quiz** on a result slide takes learners back through their answers. Course settings › Quiz › "Show right answers" also marks the right answers they missed.
- **Question banks.** The **Question banks** tab beside the slide list holds banks of questions kept out of the slide list.
  - **Making one:** **New bank**, then add questions to it. Edit a bank's questions on the stage like any slide. A question in the slide list moves into a bank with right-click › Move to the bank; the arrow beside a bank's question moves it back to the slide list.
  - **Asking them:** **More slide types › Bank questions** adds a draw slide where the questions go. Its **Draw** tab sets how many come from each bank (or all of them), from one bank or several, and whether they are shuffled.
  - **For learners:** each attempt draws again; a returning learner, or one who switches language, keeps the same questions. No question is asked twice in one attempt.
  - **Scoring:** a result slide scores the drawn questions as if they were in the draw slide's place. The LMS hears about the questions asked only, each by its own reporting ID.
  - **Publishing checks:** a draw asking a bank for more questions than it has, or a draw with no bank, stops publishing; an empty bank is a warning.
  - **Copying:** **Copy bank**, then **Paste as bank**, also in another project. **Paste here** pastes copied questions into a bank.
  - **From a Word script:** `[BANK] Phishing basics, draw 5` on a question puts it in that bank, and learners get 5 of the bank's questions where its first question was.

## 9. Navigation and the player

Players show a bar under the slide with the menu, the language switch, progress, play/pause, a seekbar, volume, captions and Previous and Next. **Course settings › Player** sets the bar's options.
- **Restricted navigation** lets learners go only to slides they have seen.
- **The resume question** asks returning learners whether to continue.
- **Video** on a slide has no controls of its own: play/pause, the seekbar, the volume and CC work it.
- **Play/pause** holds the slide, its narration, the music and anything moving, and carries on from the same place. Learners can also press Space. A slide that moves on by itself waits while paused.
- **Zoom:** when a learner zooms the browser in, the slide gets larger than the window and scrolls.
- **The seekbar** is read-only until a slide has played through once, unless you make it free.

**Per slide.** Under **Properties › Navigation**, with nothing selected, a slide can:
- resume as the learner left it, or reset, when they come back to it;
- hide Previous, Next or Submit;
- stay out of the menu.

## 10. The whole course

- **Course background.** Its objects show behind every slide, such as a logo and a brand bar. A slide can hide it.
- **Course settings:**
  - **General:** titles, default language, slide size, and the course's **last day**. After that day the course says it is no longer available, in the languages of its player labels (English only in an English-only copy), and leaves the LMS's records alone.
  - **Languages:** the course's languages, and **Add language** (section 7).
  - **Text:** the English and Arabic fonts (any font, see **Fonts** in section 4), text direction for each language, and numerals.
  - **Colours:** the colour roles.
  - **Quiz:** pass mark, retries, review, and the reported result.
  - **Player:** the bar's options and accent colour.
  - **Music and seekbar:** background music, which goes quieter while narration plays, and how the seekbar works.
  - **Labels:** the player's own words, in each language.

## 11. Clients

- **Client profiles** hold a client's colours, logos, fonts, LMS standard (SCORM 2004, SCORM 1.2 or cmi5), reporting level (Standard or Detailed), company details, and an LRS for detailed tracking if the client has one (see **Send to LRS**, in section 14). To use one:
  - **Project › Apply client profile…** rebrands the course, with a preview first and a report after;
  - **Project › Copy for a client…** makes a new project for that client and leaves the original as it is.
  - **A brand font.** With a course open, a profile's fonts can come from your computer or a font file, like any font (see **Fonts** in section 4). The profile keeps its own copy, so applying it, or making a client copy, puts the font into the course, even on a computer without it.
  - **A brand font an older Haoua dropped.** Haoua 0.8.9 saves a profile without its brand font, keeping only the font's name. Wherever you use such a profile (Client profiles, Apply client profile, Copy for a client), Haoua names the font. **Pick it again** copies it from your computer in one click; **Add font file…** takes it from a file when your computer doesn't have it. Either one saves the profile with the font back in it.
  - Profiles are `.haouakit` files in the **Client profiles** folder: `Documents\Haoua Studio\Client profiles`, or a shared folder (OneDrive or SharePoint) chosen in the Client profiles dialog. A folder still called "Brand kits" from an earlier version is renamed for you the first time it is opened.
- **Company details** (header › Variables › Company details) are values like the client's name or the IT support email. Insert one into text like a variable, or write `{ClientName}` in a title or an answer, and each client's copy fills it in.

## 12. Working with an AI assistant

1. **Project › AI authoring guide…** gives the rules an assistant needs.
2. **Project › Export as outline…** gives the course as an outline, with every slide's script, and its question slides in full.
3. The assistant designs slides from the script's own words.
4. **Project › Import outline…** checks its reply, builds the slides, and shows each text next to the script it came from.

**What an assistant does by default, and what you can ask for.** Unless you ask for something else, an assistant copies the script's words onto the slides, leaves quiz and result slides as they are, and keeps the same slides in the same order. You can ask it for more:
- other words, such as a corrected typo;
- a content slide made a question, or a question slide made a content slide, and a question's choices, right answers and feedback changed;
- a result's pass mark, attempts, time limit or Review quiz button;
- slides added, removed or put in another order.

Haoua checks every reply. **Changes to approve** lists each change beyond the defaults in plain words, such as "Words not from the script", "Slide removed" or "Right answer changed", and **Build** waits until you tick each one. Words you asked the assistant to change, such as a missing space, come marked as edited, so Haoua shows them as a change beside the script's words instead of putting the script's words back. Other words that differ from the script only a little (spacing, punctuation, diacritics) are listed under **Words that differ from the script**: the script's words go on the slide unless you choose **Outline’s words**. If you didn't ask for one, don't build: **Copy messages** and paste them into the chat. Where a question's right answer was named by no one, **Choose the right answers** asks you. What Haoua won't build, such as a slide set to be a question with no question in it, is listed by slide, with what the assistant should send instead.

**How a layout places the words.** A layout replaces the boxes the script import put on the slide, so a slide never shows two titles; what you added yourself stays. Each point gets the room its text needs, in English and in Arabic, and text that doesn't fit shrinks, down to 16 px for points and 24 px for titles. What still doesn't fit is listed before **Build**, slide by slide and language by language, in words you can paste to the assistant.

**When an assistant drifts.** **Copy messages** always starts by asking it to change only what the messages say, and to keep every id, script and title as it was. Haoua checks the words against your course's own script, never the copy inside the outline: if an assistant rewrites that copy or a slide's title, **Haoua noticed** says on which slides, and that it was ignored. It also says when a reveal button's words are repeated as a point on its slide. An icon or illustration name Haoua doesn't know comes with the closest real one ("settings": did you mean "gear"?), and every unknown name is listed at once.

**After Build.** **Review the text** shows each text the outline placed. What you already approved before Build is ticked there. When an outline changes the words of a slide's title, the slide's own title in Properties and the course menu changes too, unless you had given the slide a title of its own. All the points on a slide shrink together, so both columns end up the same size.

**Sending an outline back.** **Export as outline…** describes each slide as it is: its layout, both columns, and each point's icon and colour. Slides an outline sends back unchanged aren't built again, so what you moved by hand stays where you put it. The AI guide names each illustration and what to use it for, and asks for a different one on every slide where one fits.

Paste only what your company allows into AI services it has approved. Each **Copy** button reads "Copied ✓" for a moment when it has worked.

**Connecting an AI app.** AI apps on this PC that can start a local server, such as Claude Desktop or LM Studio, can use Haoua directly, without copying and pasting:
1. **Help › AI assistants…** (or **Use an AI app…** in Import outline), then turn on **Allow AI apps** and read the warning.
2. **Add to Claude Desktop** or **Add to LM Studio**, and confirm in that app. For another app, **Copy setup** and paste it where the app adds an MCP server.
3. The first time an app asks, Haoua asks you whether to allow it, by the name it gives. Allowed and refused apps are listed in AI assistants, each with **Remove**.

The app can read the authoring guide and the open course's script, check outlines, and offer them to you. Nothing changes until you click **Build** in Haoua's review, and a new project only starts when you confirm New project. An AI app can never publish, delete or reach other files. Haoua opens no network port. A client profile with **Allow AI assistants** turned off keeps AI apps out of that client's courses.

## 13. Copy and paste, also between projects

Copy objects, slides or layers, open another project, and paste:
- Pictures, recordings, the script and triggers come along.
- Colours take the new course's colour roles.
- Variables and company details join those of the same name.
- A question's reporting ID changes only if the course already uses it.

After the paste, a report lists anything that couldn't come along, such as a trigger that jumped to a slide the new course doesn't have.

## 14. Preview and publish

- **Preview** (F5 from the first slide, Shift+F5 from this one) plays the course as learners see it, in either language. Its **LMS log** shows what an LMS would receive, and **Returning learner** tests resume.
- **Publish…** first runs the pre-publish check, which lists missing alt text, broken triggers, slides no learner can reach and more, each with a Fix link. In a course in both languages, any text missing in one of them stops publishing: its Fix link opens the translation table at that text. Preview still works meanwhile. It then makes the package, in the standard chosen under **Advanced**:
  - **SCORM 2004** is recommended, and reports each answer with its question text in the learner's language;
  - **SCORM 1.2** suits LMSs that report it better;
  - **cmi5** is for LMSs that play it, such as our Moodle with its cmi5 plugin. It reports completion, the score and each answer, with every question and choice in English and Arabic.

  A client profile's LMS standard sets the choice for that client's courses. Upload the zip to the LMS as usual.

**Publishing as cmi5.**
- **Your company's web domain.** The first time, Publish asks for it, for example `training.example.com`. cmi5 names the course, its slides and its questions with web addresses on it. Nothing has to be published there. It is kept as the company detail `TrackingDomain`, so a client profile can carry it.
- **New window** (under Advanced) asks the LMS to open the course in a window of its own. Otherwise the LMS decides.
- **Exit course.** When the LMS gives the course a return address, learners find **Exit course** at the end of the menu. It saves their place and takes them back to the LMS.
- **Opening it again.** If a learner reloads the page, the course asks them to open it again from the LMS, and they continue where they left off.

**How much a cmi5 course reports.** Under Advanced, choose **Standard** (the default) or **Detailed**. A client profile sets the default for that client's courses, and Publish shows the list for the level chosen. Learners are our clients' employees, so this list can go to a client as it is.

Standard sends, about each learner:
- who they are, exactly as the LMS identifies them to the course (see **Who the learner is**, below);
- when each visit started and ended, and how long it lasted;
- whether they completed the course, passed or failed, and their score;
- each quiz answer: the choice, whether it was right, and how long it took;
- the language they were using.

Detailed also sends:
- each slide they saw, and how long they spent on it;
- each option they chose in a scenario;
- how much of each video they watched, and where they paused or skipped;
- whether a timed quiz ran out of time before they finished it.

Never sent, at either level: names or email addresses beyond the identity the LMS gives, text the learner types, and device or location details beyond what cmi5 itself requires. The one exception is the answer to a text entry question: it goes to the LMS (SCORM or cmi5), cut to 250 characters (255 in SCORM 1.2), as every LMS records a typed answer, and never to an LRS beyond the LMS, which hears only whether it was right.

**Who the learner is.** Haoua never adds a name or an email address of its own. The identity comes from the LMS:
- **In cmi5,** the LMS tells the course who the learner is, and cmi5 requires the course to use that as it is. ADL's cmi5 plugin for Moodle gives the learner's **Moodle username**, as an account on the address set as the plugin's "custom account homepage". It gives no name, and no email address even with its "Identify by email" setting on. Where Moodle usernames are email addresses, the username is an email address. Another LMS may identify learners differently.

Questions and choices are named in English and Arabic. **Scenario slides** made from the scenario template, or from a script's scenario, are marked already. In the slide's properties, **Scenario slide** marks or unmarks any slide. A click on one of its buttons that opens a layer is then the learner's choice.

**Send to LRS.** For a client whose LMS only plays SCORM but who wants the detail. Under Advanced, turn on **Send to LRS**:
- **What still happens:** the package stays SCORM (or cmi5), and the LMS still gets completion and score as before.
- **What else is sent:** as the learner takes the course, the client's LRS gets each quiz answer, the language, the slides they saw, their scenario choices, their video progress and whether a timed quiz ran out of time. It also gets copies of completion, pass or fail and score, each marked as a copy (the category "Copy of the LMS record"), so the client's LRS holds everything in one place. The LMS keeps the record. Visits stay with the LMS. Publish shows the list.
- **Who the learner is:** the learner ID the LMS gives the course, as an account on the LMS's address. Haoua adds no name or email. Moodle gives the **username**, for SCORM 1.2 and 2004 alike. Where usernames are email addresses, the LRS gets email addresses, unless the client's profile sends pseudonyms (below).
- **Pseudonyms instead of learner IDs.** In the client's profile, under **LRS**, turn on **Send pseudonyms**. The LRS then gets 32 characters for each learner, made from their learner ID with a secret the profile keeps. They are always the same for that learner and that client, so a learner's records stay together, but they don't show who it is. What that means for matching records back to employees:
  - Only someone with the profile can do it. Under **Find pseudonyms**, paste learner IDs exactly as the LMS has them (Moodle usernames), and each gets its pseudonym. **Copy table** gives a list to match the LRS's records against.
  - The secret goes in every package published with the profile, as the key does. Someone with a package and an employee's learner ID could work out their pseudonym too. Pseudonyms keep names and email addresses out of the LRS and its reports, but the records are still personal data.
  - Records sent before pseudonyms were turned on keep the learner ID. Turning them off and on again keeps the same secret, so the pseudonyms don't change.
- **Where it is set:**
  - Normally in the client's profile, under **LRS**: the LRS address, a write-only key and its secret, and the LMS's address. Ask the client for a *write-only* key, one that can only add statements, because anyone who opens the package can find it. Each client has its own key.
  - A course without a profile can have its own under Advanced.
- **When the LRS can't be reached:** the course carries on and the LMS is never affected. What the LRS missed is kept in the learner's browser (at most 500 statements, for up to 30 days) and sent on their next visit. Where the browser doesn't allow storage, it is simply not kept.

## 15. When something goes wrong

- **Help › Copy diagnostics** copies the version, your Windows and the latest problems Haoua met. Paste them into your message to whoever supports Haoua Studio. Nothing is sent anywhere by itself.
- **The log** is in `%LOCALAPPDATA%\com.elhaoua.studio\logs`.
- **Your work** is saved as you go. If Haoua closes unexpectedly, opening the project again brings back everything except, at most, the last second of typing.
- **Help › Check for updates…** says whether a newer version is available. In this first version, updates are off: ask whoever gave you Haoua Studio for new installers.
