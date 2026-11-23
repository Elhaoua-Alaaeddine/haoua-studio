# Architecture decision records

Short records of design decisions that `docs/DECISIONS.md` does not already settle. Every ADR also gets a one-line row in [DECISIONS.md](../DECISIONS.md).

## Writing one

- Name the file `NNNN-short-title.md`, numbered in order, for example `0001-repo-layout.md`.
- Keep it to one page. Copy the template below.
- Don't rewrite a decided ADR. Write a new one that supersedes it, and link the two to each other.

## Template

```markdown
# NNNN. Title

Date: YYYY-MM-DD
Status: Proposed | Decided | Superseded by NNNN

## Context

What prompted the decision and which constraints matter.

## Decision

What we will do.

## Consequences

What gets easier, what gets harder, and what to watch.
```

## Index

- [0001. Repo layout and package boundaries](0001-repo-layout.md)
- [0002. Tauri security model](0002-tauri-security.md)
- [0003. Course document model in Yjs](0003-course-document-model.md)
- [0004. Versioning, migrations and the course.json format](0004-versioning-and-course-json.md)
- [0005. Project storage: update logs, snapshots and compaction](0005-project-storage.md)
- [0006. LMS session, resume data and exit](0006-lms-session-and-resume.md)
- [0007. Quiz questions and feedback in the player](0007-quiz-feedback.md)
- [0008. Player chrome](0008-player-chrome.md)
- [0009. Editing both languages](0009-bilingual-editing.md)
- [0010. Preview](0010-preview.md)
- [0011. Quiz authoring](0011-quiz-authoring.md)
- [0012. Publishing and the pre-publish check](0012-publishing.md) (standard choice extended by 0039)
- [0013. Translation table and Excel round trip](0013-translation-table.md)
- [0014. Starter course and slide templates](0014-starter-and-slide-templates.md)
- [0015. Brand kits and colour roles](0015-brand-kits-and-colour-roles.md) (superseded by 0035)
- [0016. The course-outline format](0016-course-outline-format.md)
- [0017. Scripts, segments and the script importer](0017-scripts-and-segments.md)
- [0018. The timeline, entrances and exits, presets and layouts](0018-timeline-animations-layouts.md)
- [0019. Icons, illustrations and their motion](0019-icons-and-illustrations.md)
- [0020. Voiceovers and captions](0020-voiceovers-and-captions.md)
- [0021. States, layer settings and the course background](0021-states-layers-and-course-background.md)
- [0022. Motion paths, more effects and slide transitions](0022-motion-paths-effects-transitions.md)
- [0023. Scrolling panels and the scrolling policy](0023-scrolling-panels.md)
- [0024. Conditions on states, all or any, and "a variable changes"](0024-conditions-and-variable-events.md)
- [0025. Background music, volume, the seekbar and the expiry date](0025-music-seekbar-expiry.md)
- [0026. Quiz review, several result slides, multiple response and graded slides](0026-quiz-review-results-graded.md)
- [0027. Per-slide navigation, and copy and paste between projects](0027-navigation-and-paste-between-projects.md)
- [0028. Rollout: installer, updates, error log, notices and releases](0028-rollout-installer-updates-diagnostics.md)
- [0029. Accessibility: automatic checks, focus, names and contrast while editing](0029-accessibility-audit-and-focus.md)
- [0030. Video with captions](0030-video-with-captions.md)
- [0031. Our own FFmpeg build, converting video and sound as they come in](0031-ffmpeg-sidecar.md)
- [0032. Emphasis animations](0032-emphasis.md)
- [0033. Windows without its media encoders](0033-windows-without-media-encoders.md)
- [0034. Missing translations block Publish, and one-language courses](0034-missing-translations-block-publish.md)
- [0035. Client profiles (supersedes ADR 0015)](0035-client-profiles.md)
- [0036. A video never covers text](0036-videos-never-cover-text.md)
- [0037. Haoua for AI assistants: a local MCP server](0037-mcp-server.md)
- [0038. Local verification while CI is paused, and fewer CI minutes](0038-local-verification-and-ci-minutes.md)
- [0039. cmi5 and xAPI (Phase 4)](0039-cmi5-and-xapi.md)
