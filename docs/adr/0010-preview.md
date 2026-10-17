# 0010. Preview

Date: 2026-10-17
Status: Proposed

## Context

Authors need to try a course as learners get it, from any slide and in either language, without publishing (stage F16). The plan says the preview runs the published player in a sandboxed iframe, with the mock LMS log beside it. ADR 0002 keeps the editor window's Rust commands away from course content.

A fully sandboxed frame (`sandbox="allow-scripts"` only) gets an opaque origin, and then it can't load the player:
- The editor's scripts are ES modules, and those load with CORS. Neither Tauri's asset server nor the Vite dev server answers a request from a `null` origin.
- Pictures the editor shows by `blob:` URL (in tests) belong to the editor's origin.

## Decision

**Same-origin frame with sandbox flags.** The preview is a page of the editor itself, `preview.html`, loaded in an iframe with `sandbox="allow-scripts allow-same-origin"`:
- It plays the course with `@haoua/player` and `MockAdapter`, as a published package does, and keeps `<html lang dir>` in step.
- The sandbox still blocks top-level navigation, pop-ups, forms, `alert` and downloads.
- The player never runs course content as code. Text is built with DOM calls, SVG shows as `<img>`, and the CSP allows no inline script. So the same origin gives course content nothing to run with. The editor's stage already draws the same content with the same renderers in the editor's own page.

**Messages, not shared state.** The editor waits for the frame's `load` event, then posts a `start` message with:
- the course JSON as it is at that moment;
- the start slide and language;
- a URL for each picture;
- any resume data.

The frame posts back:
- every LMS call, with the resume data and its problems;
- the slide on screen;
- any link the course tries to open;
- F5 and Escape.

Both sides accept only messages from the other window on the editor's origin. The editor also ignores frames from earlier runs.

**One page per run.** Restart, From the first slide, a new start language and "As a returning learner" each make a new frame. So every run starts as a fresh browser page with a fresh LMS session, and the old page's `terminate` can't mix into the new log.

**Links aren't followed.** An "open URL" action is logged ("Link: …") instead of opened. Opening the system browser from the editor needs a new permission (ADR 0002), left for later.

**LMS log.**
- It lists every call in words, with the method name and the seconds since the run started.
- It shows status, score and resume data size. Answers show their ASCII reporting IDs and the language they were given in, never the choice text.
- The resume data limit is SCORM 1.2's 4,096 characters, the stricter of the two standards Haoua publishes. The log warns when the data is longer.

**Keys.** F5 previews from the first slide, Shift+F5 from the current one (PowerPoint's keys), and the toolbar button previews from the current slide. In the preview, F5 and Shift+F5 restart from the first slide and from the start slide, and Escape closes the preview unless the player's own menu or question is open. Editing keys (Ctrl+Z and the rest) are off while the preview is open.

## Consequences

- The preview is exactly the player learners get, rebuilt by Vite from the same source, so a fix shows in both at once.
- `preview.html` is a second entry in the editor's Vite build.
- Restarting reloads the player page, about a tenth of a second on this machine. That is the price of a clean session each time.
- If the player ever renders untrusted HTML or runs course scripts (decision 16 keeps JavaScript out until Phase 4), the frame must move to an opaque origin. That needs a classic-script bundle and asset URLs the frame can load.
