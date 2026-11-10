# Phase 3 proposal: accessibility and media

Status: Proposed, 10 Nov 2026. The user asked for the stages to be proposed and then built one at a time, stopping after each.

## What the user decided (10 Nov 2026)

- **FFmpeg is approved as an LGPL sidecar:** a separate, unmodified executable the app runs, never linked into it. Its licence and source location go in the third-party notices.
- **axe-core is approved as a test-only exception under MPL-2.0.** It must never reach the editor's or the player's shipped code, and the licence check enforces that.
- **Stage P** (the MCP server) waits for the two-assistant AI test.
- **The working rules** are as in Phase 2:
  - manual checks go to "Before team rollout";
  - each stage adds its features to the outline format and the AI guide where they belong;
  - each stage ends with a stop.

## What our courses use (`docs/INVENTORY.md`)

- **Narration:** audio in all five courses (202 objects, 193 MP3 files). It already plays, with captions from the script.
- **Video:** in 3 of 5 courses, 26 videos. Haoua has no video object yet, so these three courses can't be rebuilt.
- **Caption files:** 60, of which 59 are English and only 1 Arabic. Video needs captions in both languages, and the editor should say when one is missing.
- **Emphasis animations:** in 1 of 5 courses, 12 of them.
- **Accessibility:** a requirement for compliance training, which is what our courses are. Every slide, layer, quiz and control so far was built keyboard-first, with names in both languages. No one has yet audited it against WCAG 2.2 AA end to end.

## Proposed order

Stage letters continue after W; P stays reserved. Effort is rough, in working days, and includes tests, the outline vocabulary and docs.

| Stage | What | Why in this place | Effort |
| --- | --- | --- | --- |
| **X. Accessibility: audit, fixes, focus and names** | axe-core checks every slide of the sample and of the feature courses (layers, quizzes, review, panels, media controls), in both languages, in all three browsers, plus the editor's main screens. Fix what it finds. A WCAG 2.2 AA review of what axe can't check: focus order and focus not obscured, target size, reflow at 400%, dragging alternatives, timing, captions. Focus handling on slide change and on layers opening and closing, with the new slide's title announced. Accessible names for every control in both languages. A contrast warning while editing on the stage | First, so the checks guard everything built after it: video controls are born accessible instead of fixed later | about 9 |
| **Y. Video with captions** | A video object: MP4 (H.264/AAC), a per-language version, a poster, its own controls (keyboard, screen readers, mirrored in Arabic), on the timeline with the slide's seekbar. "Play media" and "stop media" actions, as Storyline has. WebVTT or SRT captions per language, imported and shown in the caption strip with CC. Music ducks under video. The pre-publish check flags missing captions per language, for video and narration. Outline and guide: video by asset name | The three video courses can be rebuilt once this exists | about 8 |
| **Z. The FFmpeg sidecar** | A pinned, unmodified LGPL build of FFmpeg and ffprobe, fetched at build time with a checksum and shipped beside the app. Probing on import (codec, length, size). Converting what browsers can't play to H.264/AAC MP4, with Windows' own H.264 encoder (Media Foundation) so no GPL or patent-encumbered encoder is used. Optional loudness normalisation of narration and video sound. Progress for long jobs. The notices give its licence and the exact source | Video works without it for files already in MP4, which most Storyline media is. FFmpeg makes any source usable and evens out loudness | about 6 |
| **AA. Emphasis animations** | Pulse, grow, spin, colour pulse and teeter on an object while it shows, started on the timeline, at a cue point or by a trigger. Still under reduced motion. Outline presets and guide | Used in one course; small, and built on the existing motion engine | about 3 |

**Total about 26 working days.**

**Manual checks** go to "Before team rollout":
- screen-reader passes with NVDA (Chrome and Edge) and VoiceOver (Safari) in both languages;
- video on the real LMS;
- a long recording through FFmpeg on a colleague's PC.

## Risks and open points

- **FFmpeg's size.** A static LGPL build of `ffmpeg.exe` and `ffprobe.exe` is about 90 to 160 MB, which takes the installer from 6 MB to roughly 40 to 60 MB. A build of our own with only the codecs we need would be far smaller, but needs a C toolchain in CI. Stage Z starts with the prebuilt LGPL binaries and measures; a slim build stays an option.
- **H.264 encoding.** The LGPL build has no x264 (GPL). Windows' Media Foundation encoder (`h264_mf`) is part of Windows, so we ship no encoder of our own. Cisco's OpenH264 is the fallback if a machine lacks it.
- **axe-core** finds about half of WCAG problems automatically. The rest is the manual review in stage X and the screen-reader passes.
