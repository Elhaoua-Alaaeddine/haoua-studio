# 0037. Haoua for AI assistants: a local MCP server

Date: 2026-11-21
Status: Proposed (waiting for the user's answer to `docs/proposals/stage-p.md`)

## Context

The AI path (stage O, ADR 0016) works with any AI through files: the author exports an outline, pastes it and the guide into an AI app, and pastes the reply back. The dry runs built a course this way with one assistant, and the user decided on 21 Nov that stage P (MCP) no longer waits for a two-assistant test. Courses are built from client scripts, so confidentiality and the verbatim rule matter more than convenience.

## Decision (proposed)

- **Local only.** An AI app on the same PC starts `Haoua Studio.exe --mcp`, a mode with no window that speaks MCP over standard input and output. It reaches the open Haoua window through a named pipe that only the current Windows user can open. No network port is opened. Remote MCP is out of scope.
- **Off by default.** The author turns it on in Settings › AI assistants, after a confidentiality warning. Each new AI app asks once. Turning it off closes the pipe.
- **Tools:**
  - `get_authoring_guide`, `get_course_outline` and `check_outline` change nothing;
  - `import_outline` and `new_project_from_outline` open Haoua's own review or New project, and change nothing until the author confirms. Building is one undo step.
- **Never:** deleting or overwriting projects, publishing or exporting, reading or writing files outside the open project (the tools take no paths; files are chosen by the author in Haoua's dialogs), audio or video, settings, profiles or company details, the network.
- **The verbatim rule is Haoua's.** Each on-screen text is looked up in the script, and the script's own span is what lands on the slide, by the same builder as the outline import. Text that matches nothing is left out and reported.
- **Setting up:** one button each for Claude Desktop (a `.mcpb` desktop extension), VS Code and LM Studio, and Copy the settings for other apps.
- **No new protocol library.** JSON-RPC over standard input and output is handled with `serde_json`. A direct dependency on `windows-sys` for the named pipe is asked for. It is already in the tree through Tauri.

## Consequences

- Authors using Claude Desktop, VS Code with Copilot, LM Studio or a developer tool skip the copy and paste. Everyone else keeps the outline file, which doesn't change.
- An assistant can't put text on a slide that isn't in the script, publish, or touch other files, because no tool does those things.
- AI apps that take only remote servers (ChatGPT on the web, the Gemini app, Microsoft Copilot) aren't supported.
- Plans and features of AI apps change. The settings page and the guide must be checked against them at each release.
