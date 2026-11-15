# After Phase 3: what comes next

Status: Proposed, 15 Nov 2026. Waiting for the user's review.

Phase 3 is built:
- stage X: accessibility, with pausing and zoom;
- stage Y: video with captions;
- stage Z: our own FFmpeg build and converting files as they come in;
- stage AA: emphasis animations.

The open checks in "Before team rollout" now outnumber the features left. Of the planned features, only stage P (waiting for the AI test) and Phase 4 (cmi5/xAPI) remain. Effort is rough, in working days.

## 1. Release 0.2.0 and let the team test it (about 2 days, then fixes as results come in): recommended next

0.1.0 predates stages Q to AA. No usability test has been run since Phase 1, and none of the "by hand" checks can be run without an installed app.

| Item | Effort | Needs from the user |
| --- | --- | --- |
| Release 0.2.0 with `pnpm release`: the installer with our FFmpeg build, its source next to it, the notices, the guides | 1 | Approve the release. Signed if the certificate has arrived, otherwise unsigned as 0.1.0 |
| Switch updates on, if Cloudflare R2 is ready (`docs/guides/updates.md`) | 0.5 | The R2 bucket and the signing key |
| Run the usability tests of Phases 1.5, 2 and 3 with 2 or 3 colleagues (`docs/verification/phase-*-usability.md`) | the team's time | Colleagues and real course files |
| A fix-up stage from the results: the top issues per test | 3 to 6, depending on results | The test notes |

## 2. Stage P: the MCP server (about 6 days)

AI apps on the same computer could edit an open project. This waits for the two-assistant AI test in "Before team rollout", as the user decided on 10 Nov.

## 3. Phase 4: cmi5/xAPI (about 8 to 10 days)

xAPI export with language maps, and statements for interactions in both languages. Whether it is needed depends on our real LMS, which hasn't been reached yet. So it is worth deciding after the first real-LMS check.

## 4. Smaller items in the backlog

| Item | Effort |
| --- | --- |
| .story salvage tool (decided after the timed benchmark) | about 7 |
| Looping video | about 1 |
| HEVC or VC-1 decoding, when the video team needs it and after legal advice | about 1 each, plus a new FFmpeg build |
| Question banks, lightbox slides | unused in our courses |

## "Before team rollout", by who does what

- **The user:**
  - order the code signing certificate;
  - set up Cloudflare R2 for updates;
  - get legal advice on decoding patents before Haoua is sold;
  - get a test course and learner on our real LMS;
  - tell Claude Code the voice studio's file naming;
  - ask the video team which formats their sources are in;
  - arrange the designer's 12 illustrations;
  - check a Windows N edition, if the company has any.
- **2 or 3 colleagues, with an installed Haoua:**
  - the usability tests of Phases 1 to 3;
  - the timed benchmark against Storyline;
  - the two-machine OneDrive test;
  - a review of the user guide;
  - the "by hand" checks of stages J2 and L to AA: timeline, icons, outlines, motion, panels, conditions, music, quizzes, navigation and paste, states, pausing, video, converting, emphasis;
  - installing on a clean PC.
- **Someone with access to the real LMS and SCORM Cloud:**
  - the package and its admin report in both languages;
  - animations, expiry, video and emphasis in published courses.
- **A native Arabic speaker:**
  - the script template's first page;
  - the policy template's instruction;
  - the player's newer labels (Start, Captions, Close, Mute music, Volume, Position in the slide, the expiry message, Pause, Play);
  - stage V's review lines.
- **An accessibility reviewer:**
  - NVDA (Chrome, Edge) and VoiceOver (Safari) passes in both languages;
  - a read of `docs/verification/wcag-2.2.md` with zoom at 200% and 400%.
- **Someone with an Apple device:** the fonts, draw-on and blink, video and zoom in Safari.
- **Two AI assistants, one on a free plan:** the authoring guide test, which also unlocks stage P.
