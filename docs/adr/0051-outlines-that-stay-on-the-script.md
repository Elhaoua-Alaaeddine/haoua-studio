# 0051. Outlines that stay on the script, and launching the app only in the harness

Date: 2026-12-13
Status: Decided (user, 13 Dec 2026: Session 3 findings for 0.8.6)

## Context

More Session 3 findings, for 0.8.6:

1. **The app was started outside the test harness.** While keeping a copy of a build, Claude ran `haoua-editor.exe --version`. That opens the real app, on the user's own settings.
2. **AI fix rounds drift.** On its second try, an assistant:
   - invented slide ids;
   - rewrote the "script" text inside the outline, so its own wording would look like the script's;
   - changed Arabic slide titles;
   - used icon names that don't exist ("settings", "eye-off", "user-x").
3. **Reveal buttons repeated as points.** On a slide with click-to-reveal layers, a layer's button words also appeared as a point on the slide.
4. **Illustrations repeated** where others would have fitted.

## Decision

### Launching the app

- **Only in the harness.** Haoua Studio is started only by the test harness: `pnpm test:app`, `pnpm verify` and `scripts/measure-startup.mjs`. Each launch uses a throwaway WebView2 profile and projects folder in temp, never the user's settings or Documents. CLAUDE.md says so.
- **Versions without running it.** A version is read from the build files (`tauri.conf.json`) or from the exe's file details, which Windows reads from the file (`scripts/app-version.mjs`).
- **Checking the build.** `pnpm release` checks that the build's file details give the version it is releasing.
- **Kept builds.** `pnpm release` keeps a copy of each build in `out/builds/<version>/`. `measure-startup.mjs --against <version>` alternates with that kept build, so comparing two releases needs nothing improvised.

### The script stays the course's

- **Matching.** The verbatim check always matches the outline's on-screen text against the course's own script, never against the "script" the outline carries. This is already how it works, and a test now holds it.
- **Changed copies.** Where an outline's "script" or "slideTitle" differs from the course's, Haoua ignores it and tells the author by slide: "The assistant changed the script on slides 4, 5 and 6; Haoua ignored it." The same line goes to the assistant.
- **The messages for the assistant** start with: "Change only what these messages say. Keep every other line exactly as it was, including every id, script and title."
- **Unknown names.** An icon or illustration name Haoua doesn't know comes with the closest real one:
  - "settings": did you mean "gear"?
  - known names from other icon sets map to ours, for example settings → gear and eye-off → eye-slash;
  - otherwise the closest name by spelling.

  Every unknown name is reported in one pass, including on slides refused for another reason, so a second round doesn't find more.
- **Invented slide ids** were already refused, by slide.

### Reveal buttons aren't points too

- **In the guide.** On a slide with click-to-reveal layers, a layer's button words must not also be a point on that slide.
- **In the review.** If an outline does it anyway, the review lists it by slide, in words for the assistant. It doesn't stop Build.

### Illustration variety

The AI guide says to prefer a different illustration on every slide, and to use one twice only when no other fits that slide's topic. This replaces "at most two slides unless the author asks" (decision 76).

## Consequences

- **CLAUDE.md** has the launching rule. `docs/verification/release.md` describes the comparison against the kept build.
- **The outline plan** gets a list of warnings, shown in the review and copied to the assistant, which doesn't block Build. It holds the changed script copies and the reveal buttons repeated as points.
- **The check without the window** (`crates/mcp`) suggests names the same way for icons and illustrations.
