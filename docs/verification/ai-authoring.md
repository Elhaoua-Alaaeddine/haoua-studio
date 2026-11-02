# Testing the AI authoring guide with two assistants

This checks that the guide Haoua generates (stage O, ADR 0016) works with real AI assistants: one on a free plan and one other. It takes about an hour. Record what you find at the end.

Only use material your company allows in AI services it has approved. Use a synthetic script, such as `samples/sample-course.md` written up as a Word script, or one approved for this test.

## What you need

- Haoua Studio on Windows, and a throwaway project in a temp folder.
- A Word script with at least three content slides, one with several points, both languages filled in.
- Two different assistants, for example two different companies' chat apps. One must be on a free plan.

## Steps

Do steps 1 to 9 with the first assistant, then again with the second, in a new copy of the project.

1. **Make the course.** New project › From a Word script, and import the script. Check the slides and their Script tabs.
2. **Save the guide.** Project › AI authoring guide…. Check that the note on confidential material is at the top, and that the colours listed are the course's. Choose Copy.
3. **Export the course.** Project › Export as outline…. Choose Copy, or Save as a file….
4. **Ask the assistant.** In a new chat:
   - paste the guide;
   - then paste the outline;
   - then paste the prompt at the end of the guide ("A prompt to paste").

   Note whether the guide and outline fit in one message. On the free plan, note whether the chat ran out of room.
5. **Import the reply.** Project › Import outline…: paste the assistant's whole reply, then Check.
   - If Haoua lists problems, choose "Copy the messages for the assistant", paste them into the chat, and import the new reply.
   - Note how many rounds it took to get an outline with no problems.
6. **Build.** Choose Build. In the review:
   - every text should show its script passage, with the words used marked;
   - every text the assistant made up should say "Not in the script: left out".

   Note any text the assistant changed that Haoua still found: the slide must show the script's words, not the assistant's.
7. **Look at the slides** in both languages:
   - the layouts and illustrations;
   - the icons and their colours;
   - points one by one;
   - the reveal buttons and their layers, with Close.

   Note anything that looks wrong.
8. **Undo once.** The whole outline should go, in one step.
9. **Revise.** Redo, export as outline again, and ask the assistant to change one slide's layout and add a reveal layer. Import and build the reply. Only those changes should happen.

## Record

| | First assistant | Second assistant (free plan) |
| --- | --- | --- |
| Which assistant and plan | | |
| Guide and outline fit in one message | | |
| Rounds until no problems | | |
| Texts the assistant made up (left out) | | |
| Texts it changed that Haoua corrected to the script | | |
| Layouts, icons, layers as asked | | |
| Anything confusing in the guide or the messages | | |

Send the table, with any messages that confused an assistant, to Claude Code. The guide and the messages are generated from the code, so a fix there reaches the next guide.
