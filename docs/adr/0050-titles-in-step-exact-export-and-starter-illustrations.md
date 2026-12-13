# 0050. Titles in step, an exact export, and a starter set of illustrations

Date: 2026-12-12
Status: Decided (user, 12 Dec 2026: Session 3 AI tests on 0.8.3)

## Context

The user's Session 3 tests of AI assistants on 0.8.3 went well: one title per slide, short points, nothing cut off, and both kinds of change were listed. They found eight more things:

1. **Titles out of step.** An outline changed the words of a slide's title on the slide. The slide's own title, in Properties and the course menu, kept the old words.
2. **Approving twice.** A change approved before Build had to be accepted again in "Check the text against the script".
3. **A question in one part.** In the test script, one question's script doesn't say which answer is right. Without a right answer, the importer reads the slide as content. Its short answer lines grouped differently in the two languages, so the question and its four answers came in as one unpaired part.
4. **Columns in different sizes.** Each column shrank on its own, so two columns could end up at different text sizes.
5. **A course title ending in "&".** Haoua's log shows New project refused the name first, because a project of that name already existed. The project was then created with the "&" added. The name becomes the course title, so Haoua didn't add it and there is nothing to fix.
6. **The export didn't match the slides.** After building, the exported outline:
   - gave one point's icon to another, because it paired icons with points by height alone, across both columns;
   - left out every icon's colour;
   - read the two columns as one list, ordered by position; a second column without icons was left out altogether.
7. **The placeholder frame.** The placeholders' dashed frame is part of their drawing, so it showed in Preview and in published courses.
8. **One light bulb everywhere.** Only two placeholders exist, so assistants put the same light bulb on every slide, and its rays move only once.

## Decision

### Slide titles in step

When an outline changes the words of the title on a slide, the slide's own title follows, in each language where the two matched before the build. A title the author set apart from the words on the slide stays as it is. This holds for layouts and for custom slides' title boxes.

### Approved once

What the author approved before Build counts as accepted in "Check the text against the script":
- words not from the script, whose change the author ticked;
- words that differed from the script, where the author chose the outline's.

### A question without its right answer

A slide whose script has a question line, then lettered answers on their own lines in both languages (the same number), but no right answer:
- comes in as a content slide;
- the question is one part of its script (role Question), and each answer is its own part (role Answer);
- the import lists it: "the script doesn't say which answer is right… use Make a question in the Script tab".

Make a question then builds it, and the author ticks the right answer in its preview.

### One text size for the points on a layer

Every group of points on a layer (one column or two) shrinks together, two pixels at a time down to 16 px. They stop at the size at which the group that needs it most fits, in English and in Arabic. A text box has one size for both languages, so the points are the same size everywhere on the layer. Reveal layers fit on their own.

### The export describes each slide exactly

- **Columns.** "secondColumn" is exported on its own. Each box and row of the second column is marked as such when it is built. Slides built earlier are read by where each box starts.
- **Icons.** Each icon is linked to its point when it is built. The export reads that link, and the icon's colour role ("colour", left out when it is primary). Slides built earlier take the nearest unused icon beside each row.
- **Presets.** The points' preset is kept on its rows, since "pointsOneByOne" and "floatUp" build rows the same way.
- **Unchanged slides stay.** A slide sent back exactly as Haoua would export it now isn't built again. This would otherwise undo what the author moved by hand since. "script" and "slideTitle" are left out of the comparison, since they are read only. An outline sent back unchanged says there is nothing to build.
- **The round-trip test.** Build two columns with icons and colours, export, send the outline back unchanged: nothing changes. Change one point: only that slide is built again, and it exports as asked.

### Placeholders without a frame

The dashed frame is taken out of both placeholders' drawings. Courses that already have one lose its frame when they are previewed or published. In the editor, Properties says it is a placeholder, as it already did, and the picker's badge says so too.

### A starter set of illustrations

- **Our own.** Haoua gets a starter set of 16 animated illustrations of our own, made to `docs/guides/illustration-spec.md` so that the designer's later work slots in beside them or replaces them.
- **Not placeholders.** They are finished artwork in our flat style, so the check before publishing doesn't flag them.
- **The placeholders.** They stay in the picker with their badge, for courses that use them. They leave the AI guide.
- **Topics.** Cybersecurity and devices: a phone receiving a file from a stranger, pairing headphones, a phishing email with a hook, a password and a lock, a shield over a laptop, malware in a device, public Wi-Fi in a café, a USB stick found on the floor, scanning a QR code, a suspicious notification, an urgent email from "the boss" asking for money, files leaving a device, a stranger nearby with a phone, a suspicious phone call, a software update, and a sign-in code on a phone.
- **Generic devices.** No company logos: generic phones and laptops.
- **Motion.** Each has motion where its meaningful part moves, with the spec's presets:
  - rays and waves pulse in turn;
  - a file travels between phones by swaying around a pivot far below it;
  - lines draw on.

  Everything is still under reduced motion.
- **Colours.**
  - Every colour comes from the six colour roles, so applying a client profile recolours them, as it does icons.
  - Exceptions (user, 12 Dec):
    - skin and hair keep natural colours, from a short fixed list;
    - outlines are near-black.
  - The spec lists the fixed colours, and the importer reports any other fixed colour except white.
  - This amends decision 44's colour rule.
- **The AI guide.**
  - It names each illustration with a "use it for" line.
  - It says not to use the same illustration on more than two slides unless the author asks.
- **Order of work.** The first six are made, then shown to the user in two client profiles' colours, playing, in the picker and on a slide, before the other ten.

**Amended 12 Dec 2026 (user, after the first six):**
- **Style.** The first six were approved in style. Every illustration is kept very simple: few shapes, no fine detail.
- **No hands.** A person is a simple head-and-shoulders figure, with the phone or laptop beside them, not held. "Pairing headphones" and "A file from a stranger" were redrawn to follow this.
- **Dress.** Where people appear, the set includes Gulf office dress (kandura and ghutra, abaya and shayla) as well as everyday office clothes. Their white and black stay as they are, like skin and hair.
- **Confirmed:** the starter set counts as finished work; the placeholders go last and leave the AI guide; alt text in both languages.
- **Review.** Each illustration's Arabic alt text is in `docs/verification/arabic-labels.html`, so it is reviewed with the player's labels.

**Amended 13 Dec 2026 (user, after the sixteen):**
- **No people.** No illustration shows a person, so the dress rule and the skin and hair colours go. The three that had people are drawn with devices and objects only:
  - "A file from a stranger": an unknown phone, with a "?" where its owner's picture would be, sends a file to yours;
  - "An urgent email from the boss": an email marked urgent, its sender shown as a tie, and a money sign;
  - "A stranger nearby with a phone": your laptop, and an unknown phone ("?") close by, reaching for it.
- **Red only means a warning.** The accent colour, red in most profiles, is used only for warnings: a warning sign or badge, or the threat itself.
  - The sparkles on "A password and a lock" and "A USB stick found on the floor" are gone; the USB stick's light blinks instead.
  - The headphones' signals, the QR code's scan line, the call's rings and buttons, and the tick and key badges moved to the main colours, with near-black outlines where a light main colour would fade.
- **The spec, the importer and the labels page** follow: only white and near-black are fixed colours, and the redrawn three have new alt text.

### New project and a name already taken

When New project finds a project of the same name in the folder, it says so and offers to open that project, or to use the first free name ("… 2", "… 3"). The author no longer has to invent one, which is how the "&" got into a course title. The course title keeps the name as typed.

## Consequences

- **New marks on built objects.** Objects an outline builds carry three more marks: the second column, an icon's point, and the points' preset. They are kept with the object, like the role the outline gave it. Copying an object keeps them too.
- **No rebuild for unchanged slides.** An assistant's outline now rebuilds only the slides it changed.
- **A new import message:** `questionNoAnswer`.
- **The spec.** `docs/guides/illustration-spec.md` gets the fixed colours for skin, hair and outlines.
- **Licences.** `docs/licences.md` records the starter set as our own work.
