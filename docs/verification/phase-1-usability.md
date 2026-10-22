# Phase 1 usability test (before team rollout)

Five real tasks for 2 or 3 colleagues who build courses in Storyline today (decision 19). They cover what Phase 1 added after the editor test (`editor-usability.md`): the starter course, the translation table, a full quiz, publishing and the single-file export. Each session takes about an hour. The facilitator watches and takes notes, and doesn't help unless someone is stuck for more than 3 minutes.

This is on the "Before team rollout" checklist.

## Before each session

- Install the latest build on the colleague's own Windows 11 machine, with the Arabic keyboard layout added and Microsoft Excel available.
- Close every project. Use a projects folder of their own, not a shared one.
- Have the local Moodle running (`pnpm moodle up 5.3`), or a SCORM Cloud account, for task 4.
- Say: "We're testing the tool, not you. Think aloud. There are no wrong moves."

## For every task, write down

- Time to finish, or the point where they gave up.
- Where they hesitated, what they looked for and didn't find, and any error message they saw.
- What they said, word for word, when something surprised them.
- Their answer to "How easy was that, from 1 (very hard) to 7 (very easy)?"

## Tasks

### 1. Start a course from the starter and make it publishable

"Create a new course called USB safety from the security-awareness starter. Write the course title and two learning objectives in English and Arabic. Then try to publish it, and do whatever the tool asks before it can be published, except writing the question."

Done when the intro slide has their title and objectives in both languages, and the Publish dialog lists only what is left: the question, and the starter's notes they chose not to do yet.

Watch:
- Do they notice the notes ("Write the course title", "اكتب عنوان الدورة") are instructions, not content?
- Do the Fix links take them to the right box in the right language?
- What do they do with the third objective they don't need?

### 2. Send the texts to a translator and bring them back

"In the sample course, export all the texts to Excel. In Excel, act as the translator: change the Arabic of one sentence and make one word bold. In another text, add a new paragraph. Save, import the file back, and check the changes before accepting them."

Done when the import summary listed exactly their changes, they accepted it, and the slides show the new Arabic, the bold word and the new paragraph. Then undo the import with one Ctrl+Z.

Watch:
- Do they find Translations?
- Do they understand the summary?
- Do they press Alt+Enter twice for a new paragraph? Note what they try.

### 3. Build a quiz end to end and check it like a learner

"In USB safety, write the question on the question slide (four answers, both languages, one right answer) and change the pass mark to 100%. Then preview the whole course in Arabic from the first slide: answer wrongly, try again, answer rightly, and check what an LMS would record."

Done when:
- the question is complete in both languages;
- the preview shows the failed result, then the passed one after Try again;
- they found both answers and the pass in the LMS log.

Watch:
- Finding the pass mark (Course settings).
- How they move between the Question tab and the slide.
- Whether the reporting ID they see makes sense to them (`Q01_…`).

### 4. Publish for a client whose LMS needs SCORM 1.2

"This client's LMS only takes SCORM 1.2. Publish USB safety for them and put the file on the desktop. Then upload it to the test LMS and play it once in Arabic."

Done when the zip is on the desktop, the Advanced setting says SCORM 1.2, and the course played in the test LMS in Arabic.

Watch:
- Do they find the standard under Advanced?
- Do they read the pre-publish list?
- Does the "Published to" message tell them enough?

### 5. Hand the project to a colleague

"Send USB safety to a colleague as one file they can open, as you would by email. Then, acting as the colleague, open that file."

Done when a `.haouapkg` exists and opening it made a new project, "USB safety (2)" when the original is in the same folder, and it opened with every slide.

Watch:
- Do they look for the export in the Project menu?
- Do they understand that opening makes a new project, not a link to the original?

## After the sessions

- Fix the top issues before the team switches (the checklist's "Before team rollout").
- Put the notes in `private/` if they name colleagues; only a summary goes into the repo.
