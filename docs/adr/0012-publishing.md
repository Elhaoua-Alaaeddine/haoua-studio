# 0012. Publishing and the pre-publish check

Date: 2026-10-20
Status: Decided (the standard choice and the check rules are the user's, 19–20 Oct 2026). Its standard choice is extended by ADR 0039 (decision 65 supersedes decision 37): cmi5 is a third standard.

## Context

Stage H7: one-click "Publish for LMS" with saved defaults, and a pre-publish check in plain language with a Fix link per issue (checklist, Phase 1 usability). Our LMS is Moodle 4.5, moving to 5.3 (decision 36). Moodle's Interactions report reads only SCORM 1.2 interactions, so the user asked for the standard to be a choice at Publish, defaulting to SCORM 2004. Decision 1 stays as it is.

## Decision

**Publish.** A Publish button next to Preview opens one dialog:
1. The check results: errors first, then warnings, each in a sentence with a Fix button.
2. "Advanced": the LMS standard, SCORM 2004 (recommended, the default) or SCORM 1.2, each with a line on what it means. The choice is stored with the course (`settings.publish`, not in course.json) and is the default next time.
3. "Publish…" asks where to save the zip (the Windows save dialog, suggesting `<course title> (SCORM 2004).zip` in the projects folder), then builds it.

The desktop command `publish_package` builds the zip with `haoua-packager`:
- from the course.json the editor exports;
- with the open project's pictures, JPEGs at quality 80 (stage H5);
- with the player and fonts the app bundles, the same files the preview serves.

Errors come back as sentences. The dialog stays open on a failure, and a success says where the package went.

**The check** (`checkCourse` in `@haoua/schema`, on course.json). Errors block publishing; warnings don't.

| Issue | Severity | Fix goes to |
| --- | --- | --- |
| No slides | Error | — |
| A question with no text in either language | Error | The slide, Question tab |
| A question with no right answer | Error | The slide, Question tab |
| An answer empty in both languages | Error | The slide, Question tab |
| A trigger pointing at a deleted object, layer, slide or variable | Error | The trigger's slide and layer |
| A question reporting ID an earlier question uses, or an answer ID another answer of the same question uses (two devices can both make Q03, ADR 0003). Added 21 Oct at the user's request | Error | The slide, Question tab |
| A template's instruction to the author left as it is ("Write the course title", "اكتب عنوان الدورة"), in either language. Added 21 Oct at the user's request; the instructions are `INSTRUCTIONS` in `templates.ts` | Error | The box, in that language |
| Text, a slide title, alt text, an answer or a picture missing in one language (the player shows the other) | Warning | The object, in the language that's missing |
| A picture or hotspot with no alt text in either language, and not decorative | Warning | The object |
| A picture over 2 MB or over 3840 pixels | Warning | — |
| A hotspot over a picture with an Arabic version (decision 26) | Warning | The hotspot, in Arabic |
| Questions but no result slide, so no score or pass is ever reported | Warning | — |

**Security.** The editor window gets two more grants, recorded in ADR 0002:
- `dialog:allow-save`, for the save dialog;
- `publish_package`, which writes only the zip at the path the author picked in that dialog, and reads only the open project's assets folder and the bundled player.

## Consequences

- One click once the course is clean; the standard is out of the way unless an admin asks for 1.2.
- The resume data budget isn't checked per course: the budget test shows a course bigger than any we have fits SCORM 1.2 (2922 of 4096 characters, ADR 0006). A course far beyond that could need a check later.
- The real app's save dialog can't be driven by tests. The browser tests cover the dialog and the check. A script check in the desktop app (20 Oct) called `publish_package` for both standards on a throwaway project; both zips were written, 24 files each.
- The local Moodle harness publishes the sample both ways, for the admins to compare (`docs/verification/moodle.md`).
