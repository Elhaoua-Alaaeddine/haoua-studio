# 0008. Player chrome

Date: 2026-10-15
Status: Decided. One exception, ADR 0039 (user, 23 Nov 2026): a cmi5 course shows "Exit course" in the menu when the LMS gives a return address.

## Context

Decision 27 chose option B for the player chrome: one bar under the slide, never covering content. The current courses show English, left-to-right chrome to Arabic learners. Haoua's chrome must mirror fully in Arabic, be keyboard operable, and leave room for the seekbar, captions, volume and music-mute controls that arrive in Phases 2 and 3.

## Decision

**Bar.** A `<nav>` under the slide, labelled per language ("Course controls"). In reading order:
1. Menu button
2. Language switch, showing the other language's own name with its `lang`, so one press switches
3. Progress bar (`role="progressbar"`, position "Slide 2 of 5")
4. A visible counter
5. An empty slot reserved for the media controls
6. Previous, Submit (only when a trigger on the slide handles it) and Next

Next is disabled when no live trigger handles it. Previous goes back by default, as in Storyline.

**Menu.** A modal `<dialog>`: focus moves to the current slide, Escape or a backdrop click closes it, and focus returns to the menu button. It is a side panel anchored to the inline-start side and slides in from there. The course logo (an optional `MediaRef`, so it has per-language variants) and the title sit at the top. With restricted navigation, slides not yet visited are disabled.

**Mirroring.**
- Every chrome style is logical (`inline`/`block` properties). `scripts/check-logical-css.mjs` fails the lint on any physical property.
- The few direction-dependent visuals are chosen per direction instead:
  - chevrons, picked by JS so Previous points to the reading start
  - the menu's slide-in offset, a CSS variable set by `dir`

**Text and numbers.**
- Labels come from `DEFAULT_PLAYER_LABELS` in `@haoua/course-format` (English and Arabic), and each course can override any of them per language.
- Numbers in the chrome use the course numerals for Arabic, with the same isolate rule as number variables: Western digits read `2 / 5` left to right, Arabic-Indic `٢ / ٥` right to left.

**Motion.** Under `prefers-reduced-motion`, transitions and animations are off. Focus is always visible (3 px outline).

**Tests.**
- Unit tests cover labels, overrides, button states, progress, the menu and restricted navigation.
- Playwright checks mirroring by measuring positions in all three browsers.
- Screenshot baselines of the bar in both languages are kept for Chromium on Windows, the team's platform.

## Consequences

- Media controls (Phase 3) go into `.haoua-bar-media`, not a new bar.
- The built-in Arabic labels needed the same native review as the sample text. (15 Oct 2026: reviewed and approved as they are.)
- Screenshot baselines must be regenerated when the chrome changes on purpose (`--update-snapshots`). CI on another Windows image may differ slightly, so diffs up to 2% of pixels pass.
