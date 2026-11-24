# Phase 4 usability test

Five real tasks for 2 or 3 colleagues who build our security-awareness courses, covering what Phase 4 added:
- publishing as cmi5;
- choosing how much a course reports about learners, and reading what it sends;
- scenario slides;
- detailed tracking to an LRS next to SCORM.

Watch without helping, note where they hesitate or go wrong, and time each task. Then fix the top issues before the team publishes cmi5 courses.

## Before you start

- **Haoua Studio** with Phase 4, installed on the colleague's own Windows machine.
- **A course** made from a script, with a quiz, a result slide and a scenario slide, and **a client profile** in the shared folder.
- **Two made-up LRS settings** for the client, on a card: an address starting with https://, a key, its secret, and an LMS address. They are never sent anywhere in this test.
- **Don't explain the features first.** Say only: "Think aloud; I can't help, but there are no wrong answers."

## The tasks

Give one card at a time. Stop a task after 15 minutes and note how far it got.

1. **A course for an LMS that plays cmi5.** "This client's LMS takes cmi5. Publish the course for it, so that it opens in a window of its own."
   - Watch:
     - Publish › Advanced: cmi5, and "Opens in a new window";
     - the domain Publish asks for, and what they type there;
     - the package's name.
   - Done when: a cmi5 zip is saved, with the window setting on.
2. **What it says about learners.** "The client asks what this course reports about their employees. Find out, and tell me in your own words."
   - Watch:
     - whether they find the list in Publish without hints;
     - whether they understand Standard and Detailed, and what is never sent;
     - whether they look in the user guide.
   - Done when: they can say what Standard sends, and what Detailed adds.
3. **Every client's courses report the same way.** "From now on, all this client's courses should be cmi5 with Detailed reporting. Set that up once."
   - Watch:
     - Client profiles: the LMS standard and Reporting;
     - applying the profile to the course, and Publish starting from it.
   - Done when: the profile says cmi5 and Detailed, and a new course from it publishes that way.
4. **A scenario's choices.** "With Detailed reporting, the client wants to see which option learners pick on slide 5. Make sure it does that. Then do the same for slide 6, which you built by hand."
   - Watch:
     - whether they find "A scenario: report the option chosen" in the slide's properties;
     - whether they see that slide 5, made from the template, is marked already;
     - what they think counts as a choice.
   - Done when: both slides are marked.
5. **Detail for a SCORM LMS.** "This client stays on SCORM, but wants detailed tracking in their LRS. Here are its settings. Set it up so it works for all their courses, and publish this one."
   - Watch:
     - whether they put the settings in the client profile or in the course;
     - "Also send detailed tracking to an LRS" under Advanced;
     - the help about write-only keys;
     - the list of what it sends.
   - Done when: the profile has the LRS, and a SCORM 2004 package is saved with the option on.

## Afterwards

Ask each colleague:
- What would you tell a client that this sends about their employees?
- Was anything about cmi5 or the LRS worded in a way you didn't understand?
- Where did you expect to find the scenario setting?

Send the times, where people got stuck, and these answers back, so the top issues can be fixed.
