# After Phase 2: what comes next

Status: Proposed, 4 Nov 2026. Waiting for the user's review.

Phase 2 is built (stages Q to W). Three candidates follow. Effort is rough, in working days, and includes tests and docs.

## 1. Rollout preparation (about 12 to 15 days): recommended next

Colleagues can't run the usability tests or most of "Before team rollout" until they can install Haoua and keep it up to date. Most of the open checks wait for this, not for features.

| Item | Effort | Needs from the user |
| --- | --- | --- |
| Installer: per-user, so no admin rights; Start menu; registers `.haoua` and `.haouapkg`; uninstalling keeps projects | 2 | Confirm per-user install |
| Auto-update: signed update manifests, checked at launch, installed when the author agrees | 3 | Where updates are hosted (the GitHub repo is private): a SharePoint or file-share URL, or a small static host. Approve `tauri-plugin-updater` (MIT/Apache) |
| Code signing in the release workflow | 1 to 2 | A certificate: Azure Trusted Signing (monthly fee, company identity check) or an OV certificate. Buying one can take days to weeks, so it is worth starting now |
| Third-party notices generated from the lockfiles (Rust and JavaScript, with the MPL-2.0 source notice), shipped with the installer | 1.5 | None: our own script, no new dependency |
| Local error log in %LOCALAPPDATA%, and "Copy diagnostics" for bug reports (no telemetry) | 1.5 | None |
| User guide for the team, in English | 3 to 4 | A reviewer from the team |
| First versioned release (0.1.0) and the release checklist run end to end | 1 | Approve the release |

## 2. Phase 3: accessibility and media (about 26 to 32 days)

| Item | Effort | Notes |
| --- | --- | --- |
| WCAG 2.2 AA audit of the player in both languages, and the fixes | 5 | An automated checker in the tests would help. axe-core is MPL-2.0, so it would need approval, as a test-only exception |
| Focus on slide change and on layers opening and closing; accessible names for every control in both languages | 3 | |
| Contrast checker in the editor | 1 to 2 | The pre-publish check already tests text contrast; this brings it to the stage while editing |
| Video object with controls, captions (WebVTT per language), timeline and outline support | 7 | |
| FFmpeg as an LGPL sidecar for the editor (probe, transcode, normalise audio), and an H.264 path within licensing (OpenH264 or Windows' own encoder) | 6 to 8 | A licence decision: LGPL is outside the approved list even for the editor |
| Emphasis animations (1 of 5 courses) | 2 | |
| Pre-publish check for missing captions per language | 1 | |
| Screen reader passes: NVDA with Chrome and Edge, VoiceOver with Safari, in both languages | | Manual, by the user or a screen reader user |

## 3. Stage P: the MCP server (about 6 to 8 days)

An MCP server that an AI app on the same computer starts, talking to the running Haoua over a local connection with a per-session token. Its tools:
- read the open course as an outline, and the guide;
- check an outline (Haoua's messages, nothing changed);
- apply it, through Haoua's review and undo.

| Item | Effort | Notes |
| --- | --- | --- |
| Local bridge from the app, with a token per session, refusing everything off the machine | 2 | |
| The MCP server and its tools | 3 to 4 | Approve an MCP SDK: `rmcp` (Rust, MIT/Apache) or `@modelcontextprotocol/sdk` (MIT) |
| Each apply confirmed in Haoua, with the review screen | 1 | |
| Setup help for Claude Desktop and others | 1 | |

The outline file already works with any AI. "Test the AI authoring guide with two assistants" (Before team rollout) will show whether copying and pasting is the real friction, so stage P is best decided after that test.

## Recommendation

1. Rollout preparation. Start the code-signing certificate and decide where updates are hosted now, since both take time outside the code.
2. Phase 3, as accessibility is a requirement for compliance training. The FFmpeg licence decision can be taken during rollout preparation.
3. Stage P after the guide has been tested with two assistants.
