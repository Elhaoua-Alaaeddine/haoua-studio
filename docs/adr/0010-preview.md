# 0010. Preview

Date: 2026-10-17
Status: Decided (17 Oct 2026; replaces a first version that shared the editor's origin)

## Context

Authors need to try a course as learners get it, from any slide and in either language, without publishing (stage F16). The plan says the preview runs the published player in a sandboxed iframe, with the mock LMS log beside it.

The first version loaded the preview from the editor's own origin (`sandbox="allow-scripts allow-same-origin"`), which gives the frame the same reach as the editor. The user rejected it. The preview will play content from other people's `.haouapkg` files and imported `.story` files. So it must not reach the editor's commands, even if the player one day had a bug that ran content as code. ADR 0002 keeps those commands to the editor window.

## Decision

**An origin of its own.** A Tauri protocol, `haoua-preview` (`http://haoua-preview.localhost/` on Windows), serves only these files (the list is in `haoua_packager::preview`):
- `index.html`: a package's index.html with the player started in preview mode (`data-lms="preview"`).
- `haoua-player.js`, `haoua-player.css` and `fonts/`: the same files a package ships. Debug builds read them from `packages/player`; release builds from the resources bundled by `pnpm build:app` (`tauri.release.conf.json`).
- `assets/<sha256>.<ext>`: the open project's pictures, nothing else from it.

**Fully sandboxed.**
- The frame has `sandbox="allow-scripts"`, and nothing more.
- Every response, errors included, carries `Content-Security-Policy: sandbox allow-scripts; default-src 'none'; … connect-src 'none' …`. So the page has an opaque origin even when loaded outside the frame.
- It can't reach the editor's page or storage, and it can't send requests. It also can't navigate the editor or open pop-ups, forms or downloads.
- Font requests from an opaque origin use CORS, so font responses alone allow any origin.
- The editor's CSP allows frames from the preview origin only.

**What Tauri leaves in the frame.** WebView2 runs the scripts Tauri injects in every frame, so the preview frame does have `__TAURI_INTERNALS__` and `window.ipc`. They give it nothing:
- Tauri's command channel (requests to `http://ipc.localhost`) is blocked by `connect-src 'none'`.
- Tauri doesn't handle what a frame sends through WebView2's message channel, so an `invoke` from the frame never gets an answer.
- `pnpm test:app` shows this in the real app. From the preview frame it tries to create a project in all three ways, and no project appears. As a control, the same call from the editor window creates one.

**Messages, not shared state.**
- When the frame has loaded, the editor posts a `start` message with the course JSON as it is then, the start slide and language, and any resume data. The editor can't name an opaque origin, so it posts to `*`.
- The frame accepts the course only from its parent window, and sends everything back to the origin the course came from.
- The editor accepts messages only from its current frame's window, and only with origin `null`. That keeps out frames from earlier runs, and anything not sandboxed.
- The frame posts back every LMS call (with the resume data and its problems), the slide on screen, any link the course tries to open, and the keys F5 and Escape.

**Pictures.** In the app, the protocol serves the open project's pictures. In the plain-browser tests there is no protocol, so the editor hands the pictures over as files (`Blob`) in the start message and the frame makes `blob:` URLs.

**One page per run.** Restart, From the first slide, a new start language and "As a returning learner" each make a new frame. So every run starts as a fresh page with a fresh LMS session, and the old page's `terminate` can't mix into the new log.

**Links aren't followed.** An "open URL" action is logged ("Link: …") instead of opened. Opening the system browser needs a new permission (ADR 0002), left for later.

**LMS log.**
- It lists every call in words, with the method name and the seconds since the run started.
- It shows the status, score and resume data size. Answers show their ASCII reporting IDs and the language they were given in, never the choice text.
- Resume data is checked against SCORM 1.2's 4,096 characters, the stricter of the two standards Haoua publishes.

**Keys.**
- In the editor, F5 previews from the first slide and Shift+F5 from the current one (PowerPoint's keys). The toolbar button previews from the current slide.
- In the preview, F5 and Shift+F5 restart. Escape closes the preview unless the player's own menu or question is open.
- Editing keys are off while the preview is open.

**Tests.**
- Rust: the route list, the headers on every answer, 404 and 405 answers, and path tricks.
- Playwright in Chromium: the same page and headers, served by the test LMS server from another origin (`haoua-preview` writes them). The frame's origin is opaque, the editor page and storage are out of reach, requests are refused, and fonts and pictures still load.
- `pnpm test:app` in the real app, as above. It uses a throwaway projects folder and WebView2 profile.

## Consequences

- The preview plays exactly the bundle learners get. Preview mode is a few hundred bytes in every package and stays dormant unless `data-lms="preview"`.
- Release builds must bundle the player and fonts (`pnpm build:app`). A plain `tauri build` would leave the preview without its player.
- Audio and video in the preview (Phase 3) need routes and CSP sources here.
- `pnpm test:app` needs the desktop app, so it isn't in CI or the pre-push hook. Run it after changing the preview, its protocol, the CSP or Tauri. A change in WebView2 or Tauri that let frame messages through would show up as a created project.
