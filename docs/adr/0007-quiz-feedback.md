# 0007. Quiz questions and feedback in the player

Date: 2026-10-16
Status: Decided

## Context

Stage D added a minimal quiz path for the SCORM checkpoint: a choice list, Submit, correct and incorrect feedback layers, interactions, a result slide and retry. The checkpoint in SCORM Cloud (16 Oct) found two problems in both languages:
- The feedback layer was drawn under the choice list. Only Continue showed properly, and the choices underneath could still be clicked.
- The selected choice was green, so a wrong answer looked right before and after Submit.

## Decision

**Questions.** The question's data lives on its slide. Reporting IDs are ASCII and generated (`Q01`, `Q01_A`). The choices are one choice-list object: native radio buttons in a `<fieldset>` whose hidden legend is the question, so arrow keys, screen readers and right-to-left layout work without extra code. Submit grades the picked choice once and locks it until a retry.

**Layers stack as layers (decision 29).** Each layer is its own stacking context with a z-index matching its order on the slide. An object's z-index then only competes inside its own layer, so a layer is always drawn above everything on the layers before it.

**Feedback layers keep the learner inside (decision 29).** While a question's correct or incorrect feedback layer is open:
- The rest of the slide and the player bar's buttons are `inert`: they can't be clicked or focused, and screen readers skip them. The bar's buttons are shown dimmed.
- The language switch stays usable (decision 7: switch any time). Switching redraws the layer in the other language, still open, modal and on top, and keeps focus on the switch.
- The layer becomes a modal dialog (`role="dialog"`, `aria-modal`), named by its text objects.
- Focus moves to the layer's first control, usually Continue. Tab and Shift+Tab go round the layer's controls and the language switch, so focus never escapes to the LMS page around the course frame.
- This lasts until a trigger hides the layer or leaves the slide.

**Answer marks (decision 28).**
- Selecting a choice uses the neutral accent colour (blue), never green or red.
- After Submit, the learner's answer shows ✓ (correct) or ✗ (incorrect) as an icon, with a green or red border and tint. Colour is never the only signal. The icon carries words for screen readers ("Correct answer", "إجابة صحيحة"), which are player labels each course can override.
- The right answer is not revealed when the learner is wrong.
- Per-question setting "Show correct/incorrect on choices" (`showResultOnChoices`), on by default. Questions saved before the setting existed read as on.

## Consequences

- Phase 2's modal layers can reuse this mechanism, with feedback layers modal by default.
- The rest of the bar is unavailable while feedback is open; the language switch is the one exception. Continue is always one Tab or click away.
- 17 Oct 2026: the language switch was first inert with the rest of the bar. At the user's request it now stays usable, so decision 7 holds without exception.
- Focus after a layer closes without leaving the slide is Phase 3 work (focus management on layer open and close).
- The unit tests run without layout, so they could not see the stacking bug. Playwright now checks with `document.elementFromPoint` that each feedback layer's panel, text and button are drawn on top, in both languages and all three browsers. Screenshot baselines cover each feedback layer open in both languages.
- Playwright's default per-pixel tolerance lets a teal-to-blue change pass unnoticed, so colour rules are asserted with computed styles, not only screenshots.
