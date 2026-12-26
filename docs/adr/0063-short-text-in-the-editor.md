# 0063. Short text in the editor

Date: 2026-12-26
Status: Decided

## Context

Each feature had added a paragraph to its dialog. Authors skip paragraphs, so the words that mattered were lost among those that didn't. The user set length rules for every kind of text (26 Dec 2026).

## Decision

- The rules are in [docs/guides/ui-writing.md](../guides/ui-writing.md), and CLAUDE.md points to them.
- **Tooltips, not removal.** What a label can't say is behind an ⓘ beside it: a real button, so it works with the keyboard, touch and a screen reader, which a `title` attribute doesn't.
- **A message is one string:** a short line, an empty line, then details. The empty line is a convention shared by `en.json`, the schema's errors and Rust's, so an error needs no second field on its way to the screen.
- A test on `en.json` holds new text to the rules, with a named list of exceptions.
- The player's labels, text sent to AI assistants and text that goes into a course are left out.

## Consequences

- Screens show less, and one more Tab stop for each ⓘ.
- Tests find a field by its role and exact label: an ⓘ is named after its field ("About File word"), so a loose match finds both.
