# 0048. AI assistants change what the author asks for

Date: 2026-12-11
Status: Decided (user, 11 Dec 2026: Session 3 findings on 0.8.1)

## Context

More of the user's Session 3 findings, on 0.8.1:

- **"Ready to build 0 slides", and nothing else.** An assistant had changed a slide's "kind" to "question" without marking its question and choices. There was nothing to build, but Haoua didn't say so.
- **The verbatim rule was too strict for real work.** Until now the outline could only lay out what the script already said:
  - every on-screen word came from the script (decision 41, ADR 0016);
  - quiz and result slides were read only;
  - the slides stayed the same, in the same order.

  An author who asks an assistant to fix a typo, change a right answer, set the pass mark or split a slide had to do it by hand.
- **The AI guide's "Marking a question" section had problems:**
  - its example was one line long;
  - it told assistants to mark the right answer even where the script doesn't name one;
  - it described the Word markers ([Q], [A], [CORRECT]), which our scripts don't use.
- **The exported outline left things out:**
  - a question slide carried only its type, so an assistant asked the author for the question, the choices and the right answer, which Haoua already had;
  - the language choice slide wasn't marked, so assistants didn't know to leave it alone.
- **Choices kept their letters on screen** ("A. Report the email", "أ- الإبلاغ عن الرسالة"), which can't be shuffled.
- **The Arabic course title was empty** in a project started from a script.
- **The Copy buttons** said "Copied." in small text under the box, away from the button.
- **A Moodle test failed once on CI.** It was the time-limit test, failing at its login step, and it passed on a rerun.

## Decision

### The defaults, and what the author asks for

The assistant may change anything the author specifically asks for. Without a specific request it keeps today's defaults:

- on-screen words copied from the script;
- quiz and result slides as they are;
- the same slides in the same order.

With a request it does what was asked, including:

- **Question slides:**
  - turning a content slide into a question, or a question slide back into a content slide (changing "kind");
  - changing a question's type, choices, right answers and feedback.
- **Result slides:** the pass mark, the number of attempts, the time limit and the Review quiz button.
- **The slides themselves:** adding, removing and reordering them.
- **Words that aren't in the script,** such as a corrected typo.

### Haoua is the safeguard

Haoua can't know what the author asked for, so it lists every change beyond the defaults, whoever asked for it.

- **Changes to approve.** The outline review lists each change beyond the defaults on its own, in plain words, under its slide:
  - **Words:** "Words not from the script", with the script's closest passage beside them.
  - **Slides:** "Slide added", "Slide removed", "Slides in a new order".
  - **Questions:**
    - "Made into a question" and "Made into a content slide";
    - "Question type changed", "Question changed", "Choices changed";
    - "Right answer changed", or "Right answer the script doesn't give";
    - "Feedback changed".
  - **Results:** "Pass mark changed", "Attempts changed", "Time limit changed", "Review quiz button added" or "removed".
- **Ticks.** Each change has its own tick, and Build waits until every one is ticked. There is no "tick all": the point is that the author reads each one.
- **To refuse a change,** the author copies Haoua's messages back to the assistant. The messages list the changes too, with what to send instead.
- **A right answer Haoua doesn't know.** Where a question has no right answer marked, the review asks the author to choose it before Build. This happens when the script doesn't name one and the author didn't say. The assistant doesn't ask the author: Haoua does, on import.
- **Words not from the script are built as typed.** Before, they were left out. The review marks them as the assistant's words, not the script's. Empty text is still left out.
- **The script's stated right answer.** Where the script names a right answer ("Correct answer: B"), an outline that marks another is no longer a problem. It is a "Right answer changed" change, which says what the script says.

### The outline format

The format stays at version 1, and older outlines mean what they meant. The new parts are these.

- **Changing slides:**
  - **"kind"** can be changed between "content" and "question". "result" can't be given or taken away: result slides are made in Haoua.
  - **A slide with no "id" is a new slide,** at its place in the outline. Its words are looked for in every slide's script. A new slide needs at least a title or a question.
  - **"remove": true removes a slide** of the exported outline, with its script. It is explicit because assistants often send only the slides they changed: a slide the outline leaves out stays as it is.
  - **The order:** when the outline lists every slide of the course, its order is the course's. A new slide goes after the slide before it in the outline.
- **What the export now includes:**
  - **A question slide's "question" in full:** its prompt, choices with "right", places, typed answers or number, and feedback, each with its "source". An outline that leaves it as exported changes nothing.
  - **A result slide's "passMark".** It is the course's pass mark, so result slides that disagree are a problem.
  - **"languageChoice": true** on the language choice slide. It is read only, like "scenario", and kept as it is unless the author asks.
- **Haoua says what it won't build.** For each thing an outline asks for that Haoua won't build, it says which slide, why, and what to send instead. For example: a "kind" of "question" with no question marked, points on a result slide, or a new result slide. These are listed under "What Haoua won't build", which can be copied for the assistant. When nothing would change, the review says so in words, instead of "Ready to build 0 slides".

### The AI guide

- **Order:** the guide gives the defaults first, then "When the author asks".
- **"Marking a question":**
  - **The example:** a full, readable one, with a prompt and four choices, with sources, in both languages.
  - **The right answer:** mark "right" only where the script names it or the author says which. Otherwise leave it out, and don't ask: Haoua asks on import.
  - **The fields:** only the outline's own. The Word marker table is no longer in the AI guide.
- **ADR 0044 amended:** the marker guide is no longer the source of the AI guide's quiz rules.

### Choice labels

- **Stripped:** a choice's label comes off on import, in Make a question and in an outline's question, so choices can be shuffled. A label is:
  - a letter A to H, capital or small;
  - an Arabic letter أ ب ج د هـ و ز ح;
  - a number, in Western or Arabic-Indic digits;

  followed by ".", ")", "-", "–" or ":", or written in brackets, as in "(B)".
- **Verbatim:** the rest of the choice is still a span of the script, so the verbatim rule holds.

### The Arabic course title

- **Taken from the cover:** starting a project from a script takes the Arabic course title from the script's cover (the lines before the script's table) when it has Arabic.
- **Otherwise asked for:** New project asks for it, and won't start from that script without it.

### Copy buttons

- **On the button:** every Copy button shows that it worked on the button itself, which reads "Copied ✓" for two seconds, and screen readers announce it.
- **Which buttons:** the AI authoring guide, the course outline, the messages for the assistant, the AI app setup and the learner pseudonyms.
- **No line under the box:** the small "Copied." text is gone.

### The Moodle login in tests

- **The failure:** the CI failure was Moodle's login page not moving on. It wasn't the time limit.
- **The fix:** the login helper waits for Moodle to leave its login page. It tries again, once, only when Moodle shows its login page again with no error. Otherwise it fails with Moodle's own message.

## Consequences

- **Decision 41 is amended:** the verbatim rule is the default, not a limit. ADR 0016's rules 1 and 4 read "unless the author asks".
- **Decision 70 is amended:** the AI guide's quiz rules come from the outline's own fields.
- **Questions built from an outline:**
  - a question slide made from the script can now be changed by an outline in place: same type, same slide, its own design kept;
  - a change of type builds the question again from the question template.
- **Making a question slide a content slide:** it loses its question, its choices and its feedback layers. Result slides that listed it no longer score it.
- **The MCP server:**
  - `check_outline` lists the changes the author will be asked to approve;
  - `import_outline` opens the review for them, as for any outline;
  - the check without the window (`--mcp`) reads a slide with no "id" as new. It lists words not from the script as changes, not problems.
- **Documents updated:** the user guide's AI section and `final-checks.md` Session 3.
