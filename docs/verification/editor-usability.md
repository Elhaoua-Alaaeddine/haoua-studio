# Editor usability test (end of stage F)

Five real tasks for 2 or 3 teammates who build courses in Storyline today (decision 19). Each session takes about 45 minutes. The facilitator watches and takes notes, and doesn't help unless someone is stuck for more than 3 minutes.

## Before each session

- Install the latest build on the teammate's own Windows 11 machine, with the Arabic keyboard layout added (Settings > Time & language > Language & region).
- Give everyone a fresh sample: delete `Documents\Haoua Studio\Phishing basics (sample)`, then use "Open the sample course" on the home screen. On a new install, the first launch opens it.
- Put two pictures in `Downloads`: a PNG or JPEG screenshot of an inbox, and a logo or icon as SVG.
- Say: "We're testing the tool, not you. Think aloud. There are no wrong moves."

## For every task, write down

- Time to finish, or the point where they gave up.
- Where they hesitated, what they looked for and didn't find, and any error message they saw.
- What they said, word for word, when something surprised them.
- Their answer to "How easy was that, from 1 (very hard) to 7 (very easy)?"

## Tasks

### 1. Start a course in both languages

"Create a new course called Password safety. Learners should start in Arabic unless their LMS says otherwise. On the first slide, put the title 'Strong passwords' in English and 'كلمات مرور قوية' in Arabic."

Done when Course settings has Arabic as the default language, the slide shows the English title, and after switching to Arabic (EN | ع or F8) it shows the Arabic title, right to left.

Watch: do they find Course settings and the language switch? Do they type Arabic in the same box? Do they try Right Ctrl+Shift?

### 2. Add a picture and fix the Arabic layout

"In the sample course, on slide 3 'Three warning signs', drag the inbox screenshot in from Downloads, crop it to the top half, then make the Arabic layout mirror the English one. Check the Arabic version without leaving English."

Done when the picture is on the slide and cropped, "Mirror for Arabic" has run, and they looked at the Arabic side with Compare.

Watch: dragging from Explorer, finding Crop, and whether Mirror's result is what they expected.

### 3. Build a click-to-reveal

"On slide 2, add a button 'Show me an example' (Arabic: 'أرني مثالاً'). When the learner clicks it, a layer with one sentence of text should appear, with a Close button that hides the layer."

Done when the Preview shows the layer on click and Close hides it, in both languages.

Watch: making the layer, switching between layers, building the two triggers from the dropdowns. Compare their steps with how they do it in Storyline.

### 4. Reorganise with the keyboard and right-click

"Duplicate slide 2, move the copy so it comes right after slide 3, and copy the 'Why it matters' button from slide 2 onto the question slide. Then undo the last change. Keep the Arabic keyboard layout on for this task."

Done when the slide order and the copied button are right, and the undo removed only the last change.

Watch: do they use Ctrl+D, Alt+↑/↓, right-click menus or drag? Does Ctrl+C/Ctrl+V work for them with the Arabic layout on?

### 5. Build a question and check it like a learner

"After slide 3 of the sample, add a multiple-choice question: 'What should you do with an unexpected attachment?', with three answers, in English and Arabic, and mark the right one. Change the feedback so the Incorrect layer explains why, in both languages. Then preview the question in Arabic, give a wrong answer, check what an LMS would record, and go straight back to edit the slide."

Done when:
- the question, its three answers and both feedback messages exist in both languages, and one answer is marked right;
- they answered wrongly in the Arabic preview and saw the ✗ and their own Incorrect message;
- they found the incorrect answer (`Q02_…, incorrect`) in the LMS log and used "Edit this slide".

Watch: do they find "New slide ▾" and the Question tab? Do they type the question on the slide or look for it in the form? Do they find the feedback layers? Do they understand the LMS log?

## After the session

Ask:
- What was the hardest part, compared with Storyline?
- What did you look for that wasn't there?
- Would you build your next course in this? What would stop you?

Send the notes and the 1 to 7 scores back. Anything that took more than twice as long as in Storyline goes on the stage I polish list.
