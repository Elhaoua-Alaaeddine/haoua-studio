# 0034. Missing translations block Publish, and one-language courses

Date: 2026-11-20
Status: Decided (user, 20 Nov 2026)

## Context

Decision 37 made text missing in one language a warning at Publish: the player shows the other language instead. In the dry run (stage AB) a script left one slide untranslated, and the course published with English text, buttons and outcomes in its Arabic version. Nothing pointed the author to the translation table, which is where the fix belongs.

Every Haoua course has held both languages ("every course holds both languages", ADR 0001). The user decided on 20 Nov that missing Arabic should block Publish in a bilingual course and not affect a course set to one language. Asked how a course is set to one language, the user chose a setting in Course settings over leaving every course bilingual.

## Decision

- **Course languages.** Course settings › General has "Languages": English and Arabic (the default, and what every existing course is), English only, or Arabic only. It is stored as `settings.languages` (`'both' | 'en' | 'ar'`, absent meaning both), schema 16.
- **At Publish, in a bilingual course,** learner-facing text missing in either language is an **error**, which replaces decision 37's warning for this case. That covers slide titles, text, buttons, choices, feedback, alt text and the course title. Each issue's Fix opens the translation table at that item. Missing in both languages stays an error, as before.
- **Preview still works** with missing text, showing the other language as the player always has.
- **A one-language course:**
  - the check asks only for its language;
  - the player starts in that language and shows no language switch;
  - a language-choice slide's other-language button is hidden;
  - the editor hides Compare, the EN | ع toggle and the translation table, and edits that language.
- **Switching** a bilingual course to one language keeps the other language's text in the project (nothing is deleted), so switching back restores it.

## Consequences

- An untranslated slide can't reach learners in a bilingual course.
- Courses made in one language for a client no longer carry warnings about the other.
- The SCORM package of a one-language course has the same structure. The course simply never offers the other language.
