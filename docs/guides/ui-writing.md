# Writing text in the editor

Rules for every word the editor shows (user, 26 Dec 2026; ADR 0063). They are for the editor only: the player's labels are approved in Arabic and don't change without the user.

## The rules

| Where | Rule | Example |
| --- | --- | --- |
| Labels and buttons | 1 to 3 words | "Add language", "File word" |
| Under a field | Nothing, or one line of up to 8 words | "Empty: the course title." |
| More about a field | A tooltip on an ⓘ beside the label | ⓘ "About File word" |
| Dialogs and panels | No intro paragraph; at most one short sentence | "Ready to publish." |
| Messages and warnings | What happened and what to do, in about 12 words | "Windows' media encoders aren't installed." |
| More about a message | A tooltip, or under "Details" | ⓘ "Details" |

- **Don't repeat the label.** "The name of the language" says nothing under "Name".
- **Menus:** group related items, with a separator between groups.
- **Settings panels:** a clear heading for each section, with space or a line between sections.
- **One word for one thing.** Say "language", never "dialect"; "client profile", never "brand kit".
- **Everyday words,** British spelling, sentence case, curly quotes (’ “ ”). "…" at the end of a button that opens a dialog or a file picker.

## How to build it

- **A tooltip on a field:** the field's `tip` prop, or `InfoTip` and `WithTip` (`components/ui/info-tip.tsx`). The ⓘ is a button beside the label, not in it, so the field's name stays the label. It opens on hover, on keyboard focus and on a click, Escape closes it, and screen readers read its text as the button's description.
- **A message:** put the short line first, then an empty line (`\n\n`), then the details. `<Message>` and the notice bar show the line, with the details behind an ⓘ named "Details". Errors from Rust and from `packages/schema` use the same empty line.
- **Several messages together:** `joinMessages` (`lib/message.ts`) puts the short lines first and the details after them.
- **A section:** `SectionHeading`.
- **Keys in `en.json`:** a tooltip's key ends in `Help`, `Hint` or `Tip`; everything else is held to the lengths above.

`apps/editor/src/i18n/ui-writing.test.ts` checks the lengths. Its short list of exceptions gives a reason for each: add to it only with one.

## What the rules don't cover

- Text for AI assistants: the authoring guide, the MCP server's answers, and the messages an author copies into a chat. An assistant needs the whole sentence.
- Text that goes into a course: templates, placeholders and the player's labels.
- Text only screen readers hear, such as how to move an object with the keys.
- The sentences the trigger builder writes, which are as long as what they describe.
