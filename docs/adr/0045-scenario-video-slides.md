# 0045. Scenario video slides

Date: 2026-12-07
Status: Decided (user, 7 Dec 2026)

## Context

Each of our scripts has an "Interactive scenario" slide. In the course it is usually a video of the scenario, not a slide with text. The importer read it as an interactive scenario, because the script lists the options ("Option A", "Option B") and what happens after each. It built the scenario template: a situation, a button per option and an outcome layer each. In all three scripts of the dry run, that slide had to be taken apart again.

## Decision

The user's brief (7 Dec):
- **A slide titled "Interactive scenario" imports as a scenario video**, in either language. The English is matched without regard to capitals; the Arabic matches السيناريو التفاعلي and سيناريو تفاعلي, with or without the article.
  - It gets an empty video place, for the video team's file.
  - It gets no text objects, options or outcome layers.
- **Its script stays in the Script tab** as the video's script. Its parts keep their kinds (situation, options, outcomes), so it can still become an interactive scenario.
  - The video's Properties offer it as the starting text of the captions in each language once the video is in. The captions are timed across the video by their length, for the author to adjust or replace with a caption file.
- **It is left out of the recording list by default.** A switch on the slide, "The studio records its voices", puts it back. While it is off, the recordings import doesn't list the slide's parts as still without a recording.
- **The import's summary says "Scenario video: add the video"** for each such slide, and counts scenario videos among the slides.
- **The check before publishing flags a scenario video with no video yet,** as an error, once per slide, in place of the general "video missing".
- **An author can turn it into an interactive scenario.** "Make it an interactive scenario" on the slide builds the scenario template on the same slide from its script, in one undo step. Its empty video place goes; a video with a file stays.
- **Outlines treat it the same way.** An exported scenario video is marked `"scenarioVideo": true`, is read only, and the AI guide says to leave it as it is. The window-free MCP check passes over it too.

## Consequences

- No schema change. The mark is a new optional slide field, and course.json carries it for the check; the player ignores it. An older version sees a slide with an empty video, which its own check already stops at Publish.
- Courses imported before this change keep their interactive scenario slides.
- `final-checks.md` sitting 3 checks that the slide comes in as a video slide.
