# 0037. Haoua for AI assistants: a local MCP server

Date: 2026-11-21
Status: Decided (user, 22 Nov 2026, with the answers to `docs/proposals/stage-p.md`)

## Context

The AI path (stage O, ADR 0016) works with any AI through files: the author exports an outline, pastes it and the guide into an AI app, and pastes the reply back. The dry runs built a course this way with one assistant, and the user decided on 21 Nov that stage P (MCP) no longer waits for a two-assistant test. Courses are built from client scripts, so confidentiality and the verbatim rule matter more than convenience.

## Decision

**Local only.**
- An AI app on the same PC starts `Haoua Studio.exe --mcp`, a mode with no window that speaks MCP over standard input and output.
- It reaches the open Haoua window through a named pipe that only the current Windows user can open: its access list names the pipe's owner and the system, it refuses other computers, and its first instance must be Haoua's, so no other program can take the name first.
- No network port is opened, and nothing on the AI side ever starts Haoua.

**Off until the author turns it on.**
- Help › AI assistants…: "Let AI apps on this PC use Haoua", behind a confidentiality warning the author confirms with "I understand". Turning it off closes the pipe at once.
- Each new AI app asks once, showing the name it reports. The page lists the apps the author allowed or refused, each with Remove.
- **Client profiles** have "AI assistants allowed", on by default. When it is off, every tool refuses that client's projects with a plain message, and the AI guide tells assistants to stop there. A new project from an outline can't take such a profile.

**The tools.**
- `get_authoring_guide` and `check_outline` work without the window, for apps the author has allowed. Without a project, the check covers the format, the names (layouts, icons, illustrations, generated from the code with the guide) and each on-screen text against the script the outline carries, found with the same normalisation as the window's.
- `get_course_outline` needs the window and a project.
- `import_outline` sends back the check's messages when the outline has problems or text not found in the script. Otherwise it opens Haoua's own review, and nothing changes until the author clicks Build (one undo step).
- `new_project_from_outline` opens Haoua's New project dialog, filled in. The author confirms the name, folder and client profile. The outline's own script becomes the project's script, and the outline is reviewed as above.
- The tools that need the window say "Open Haoua Studio and your project, then ask again."

**Never:** deleting or overwriting projects, publishing or exporting, reading or writing files outside the open project (the tools take no paths; files are chosen by the author in Haoua's dialogs), audio or video, settings, profiles or company details, the network.

**The verbatim rule is Haoua's.** Each on-screen text is looked up in the script, and the script's own span is what lands on the slide, by the same builder as the outline import.

**Setting up.**
- Buttons for Claude Desktop (a `.mcpb` desktop extension Haoua writes and opens) and LM Studio (its own install link).
- "Copy setup for another app" copies the settings text, with a short help.

**Libraries.**
- No protocol library: JSON-RPC over standard input and output is handled with `serde_json`.
- `windows-sys` (MIT or Apache-2.0, already in the tree through Tauri) is a direct dependency of one new crate, `haoua-pipe`, with only the features the pipe needs (approved 22 Nov).
- `haoua-pipe` is the one crate allowed `unsafe` code, for the Windows calls that create the pipe. Each call carries a safety note. The rest of the workspace still forbids it.

## Consequences

- Authors using Claude Desktop, LM Studio or a developer tool skip the copy and paste. Everyone else keeps the outline file, which doesn't change.
- An assistant can't put text on a slide that isn't in the script, publish, or touch other files, because no tool does those things.
- AI apps that take only remote servers (ChatGPT on the web, the Gemini app, Microsoft Copilot) aren't supported.
- The check without the window is a pre-check: the window checks again against the project's own script before anything is built.
- Plans and features of AI apps change. The setup buttons and the guide must be checked against them at each release ("Before team rollout").
