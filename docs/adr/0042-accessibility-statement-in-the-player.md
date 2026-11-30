# 0042. The accessibility statement is in the player

Date: 2026-11-30
Status: Decided (user, 30 Nov 2026: "In the player")

## Context

ADR 0041's answer 6: "Let learners ask for more time" is on by default for a quiz's time limit (WCAG 2.2, 2.2.1 Timing Adjustable), and if an author turns it off, the accessibility statement says why. Haoua had no accessibility statement, in the player or in the package.

Two places were offered:
- **in the player:** an Accessibility item in the menu of every published course, in the learner's language;
- **a file in the package:** a bilingual page for the client's LMS team to publish, which learners wouldn't see in the course.

## Decision

In the player, as an extension of decision 27 (the chrome), like cmi5's Exit course:
- **The menu ends with Accessibility,** above Exit course when that shows. It opens a dialog in the learner's language, with its own title.
- **What it says:**
  - the course aims to meet WCAG 2.2 at level AA;
  - how to use it: the keyboard, captions, pause, the language switch and zoom, as the course has them;
  - for each timed quiz: that learners can ask for more time before it runs out, or, when the author turned that off, the reason the author gave;
  - to contact their administrator if something doesn't work for them.
- **Its fixed words are player labels,** which a course can override (decision 18) and the native speaker checks. Only the author's reasons come from the course.
- **The reason is typed in both languages** in the Result tab, next to the switch. Publish stops a course with a time limit, more time turned off and no reason in one of its languages.
- **With the menu turned off** (Course settings › Player), learners can't reach the statement. Publish warns when such a course has a time limit that can't be extended, since its reason would go unread.

## As built, and the follow-up (30 Nov)

- **Not claiming more than was checked** (user, 30 Nov): until the WCAG review in `docs/verification/final-checks.md` is done, the statement says the course "is designed to meet" WCAG 2.2 AA, not that it conforms. Changing the player label `statementAim` is a step of that review.
- **Whom to contact** is the company detail `AccessibilityContact`, in each language, which a client profile can carry. Publish asks for it when it is missing, as it does for the tracking domain, and won't publish without it. The export writes it into course.json as `accessibilityContact`; a course without one (the preview) names "your administrator".

## Consequences

- Every published course gets the statement, timed or not; nothing to set up.
- Decision 27 gains a second exception, written in its row.
- New player labels for the native-speaker check.
- No new dependency. The statement is built from the course when the dialog opens, so it always matches what was published.
