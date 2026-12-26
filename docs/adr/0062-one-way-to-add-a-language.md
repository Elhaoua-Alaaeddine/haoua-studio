# 0062. One way to add a language

Date: 2026-12-26
Status: Decided

Amends [ADR 0053](0053-more-languages.md) (its settings and its words, not its course file).

## Context

Course settings had two forms side by side: one to add a language, one to add a dialect. An author had to know which they needed before starting, and "dialect" is not a word our authors use for Arabic (United Arab Emirates). The user asked for one form (26 Dec 2026).

## Decision

- **One form.** Course settings › Languages lists every language of the course, then "Add language": pick one from the list, regional ones included, or "Custom…" to type its name and code.
- **"Based on"** is None or one of the course's languages. A language based on another does what a dialect did: it uses that language's words until its own are typed, and its labels, fonts, digits and direction. The form then doesn't ask for those.
- **Picking or typing a regional version** of a course language (`ar-AE` where the course has `ar`) fills in "Based on". The author can change it.
- **The course file is unchanged.** A language based on another is still in `settings.variants`, one based on none in `settings.addedLanguages`. Existing courses open as they were, and 0.8.11 opens a course made by this version.
- **The words.** The app, the guide and the checklist say "language". The code, the course file, the outline's `"dialects"` list and older ADRs keep their names: they are read by programs, earlier versions and assistants, not authors.

## Consequences

- Two limits of the course file stay, and the form says so in words. A regional English or Arabic is always based on English or Arabic. A language based on another has a code that starts with the other's, and can't be the base of a third.
- "Based on" is chosen when a language is added. To change it later, remove the language and add it again.
