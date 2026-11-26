# 0040. Haoua never generates audio

Date: 2026-11-26
Status: Decided (user, 26 Nov 2026: "Haoua never generates audio; that's been our rule from the start")

## Context

The rule has held since the start but was never written down as a decision of its own. Voiceovers come from the voice studio, named by segment code and imported by folder (decision 45). Music is a file the author adds (decision 50). The AI connection may never touch audio (decision 62).

The Storyline comparison (`docs/storyline-comparison.md`, 25 Nov) listed Storyline's text-to-speech, AI narration and AI voice library as missing, and asked whether to add text-to-speech.

## Decision

Haoua never generates audio:
- no text-to-speech;
- no AI voices or AI narration;
- no generated sound of any kind;
- neither on the PC nor through a service.

Every sound in a course is a recording or a file the author brings. Haoua converts what comes in, evens out its loudness (decision 56), places it and captions it from the script (decision 45), but never makes it.

The tests' generated silence and tones are test fixtures, never part of a course or of the app.

## Consequences

- In the comparison, Storyline's text-to-speech, its captions, localised AI narration and the AI voice library are left out on purpose, with this decision.
- A course with no recordings yet has no narration until the studio's files are imported. The recording list for the studio (decision 45) is the way to get them.
- No speech dependency or voice service enters the editor or the player.
