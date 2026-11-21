# Stage P: Haoua for AI assistants (MCP)

Proposed 21 November 2026, for the user's answer. Nothing is built yet. The decision is drafted as [ADR 0037](../adr/0037-mcp-server.md) (Proposed).

## Why now

Stage P waited for a test with two assistants. The stage AB and AC dry runs built course C by the AI path with one assistant, using only the AI authoring guide, and the outline was accepted as written. The user decided on 21 Nov that stage P no longer waits for the two-assistant test, which stays in "Before team rollout".

Today the AI path is manual. The author exports an outline, pastes it and the guide into an AI app, copies the reply back into Haoua, checks it, and pastes Haoua's messages back if there are any. With MCP the AI app asks Haoua directly, and the author confirms each change in Haoua.

## 1. Which AI apps, on which plans, and setting up from Haoua

MCP servers are either **local** (the AI app starts a program on the same PC and talks to it over its input and output) or **remote** (a web address). Stage P is local only (section 2), so it works with the apps that can start a local server.

Checked on 21 Nov 2026. Plans and features change often, so each row says how sure we are. The rows marked "to check" go into "Before team rollout" as manual checks on a real PC.

| AI app | Local servers | Plans | How sure | Setting up from Haoua |
| --- | --- | --- | --- | --- |
| **Claude Desktop** (Windows) | Yes, as a desktop extension (`.mcpb`) or in its settings file | Anthropic's help pages say desktop extensions are open to everyone on Claude Desktop, Free included. One admin-focused page lists them for Team and Enterprise | Fairly sure; to check on a Free account | **Add to Claude Desktop**: Haoua writes a `.mcpb` file and opens it, and Claude asks the author to confirm. Two clicks |
| **VS Code with GitHub Copilot** | Yes | GitHub Copilot has a free plan; MCP servers are configured in VS Code | Sure for VS Code; Free plan to check | **Add to VS Code**: VS Code's own install link opens its confirmation |
| **LM Studio** (local models) | Yes | Free | To check | **Add to LM Studio**, or copy the settings. Nothing leaves the PC, which suits confidential scripts best |
| **ChatGPT desktop app** | Recent guides say yes, through its Codex settings; older ones say no | Not documented by OpenAI for local servers | To check | Copy the settings, if it works |
| Cursor, Windsurf, Gemini CLI and other developer tools | Yes | Most have a free tier | Sure | Copy the settings |
| ChatGPT on the web, the Gemini app, Microsoft Copilot (Windows and 365) | No: they take remote servers only | | Sure | Not supported: the outline file stays the way for them |

**In Haoua:** Settings › AI assistants (Home and the editor's Help menu lead there):
1. **Let AI apps on this PC use Haoua**: off until the author turns it on, after the confidentiality warning (section 5);
2. one button per app installed on this PC (Haoua looks for them), plus **Copy the settings** for any other app;
3. a list of the apps that have connected, with **Disconnect**.

## 2. Local only

- **Started by the AI app.** The AI app starts `Haoua Studio.exe --mcp`, a mode with no window that speaks MCP over its standard input and output. Nothing listens for connections.
- **No network port.** The `--mcp` process reaches the open Haoua window through a Windows named pipe that only this Windows user can open. Haoua creates the pipe only while the setting is on and a project is open.
- **Off until the author turns it on.** With the setting off, `--mcp` answers every request with "Turned off in Haoua: Settings › AI assistants" and does nothing else.
- **Haoua must be open.** If it isn't, the tools say "Open Haoua Studio and a project first". Starting Haoua by itself is left out (question 2 below).
- Turning the setting off closes the pipe at once.

## 3. The tools

The tools use the same code as the outline path (stage O, ADR 0016), so an AI app gets exactly what an author pasting files would. The author confirms every change in Haoua.

| Tool | What it does | Changes anything? |
| --- | --- | --- |
| `get_authoring_guide` | The AI authoring guide, generated from the code as today. It holds the outline format, the rules and the confidentiality note | No |
| `get_course_outline` | The open project as an outline: each slide's ID, its script (each part's code and words in both languages), its title and what is on it now | No |
| `check_outline` | Haoua's checks on an outline, with the same messages the Import outline dialog shows | No |
| `import_outline` | Opens Haoua's Import outline review with this outline: each text beside the script passage it came from. The author clicks **Build**, and the slides are built as one undo step. The tool returns what was built and what was left out | Yes, after the author's click |
| `new_project_from_outline` | Opens New project with the outline waiting. The author chooses the name, the client profile and the Word script in Haoua's own dialogs. The outline is checked against that script and reviewed as above | Yes, after the author's choices |

**What it can never do**, whatever an AI app asks. No such tool exists, so no request can reach it:
- delete or overwrite a project, or close one without saving;
- publish, or export anything;
- read or write files outside the open project. A script or file is only ever chosen by the author, in Haoua's own dialogs. The tools take no file paths;
- generate, import or change audio or video;
- change course settings, client profiles or company details;
- reach the network.

## 4. The verbatim rule, enforced by Haoua

The AI app never writes text onto a slide. The rule is the one in ADR 0016, applied by the same builder:
- each on-screen text in an outline is looked up in its slide's script (or its title). What lands on the slide is the script's own span, never the AI's string;
- a text that matches nothing is left out, and reported with the closest passage;
- the review shows every text beside its source before the author builds.

An assistant that ignores the guide can't put invented or reworded text on a slide. All it gets back is the list of what was left out.

## 5. The confidentiality warning

Shown when the author turns the setting on, with **Turn on** and **Cancel**. **Turn on** can't be clicked until the author ticks "I understand":

> **Before you let AI apps use Haoua**
>
> An AI app connected to Haoua can read the open project's script and slides, and sends what it reads to its AI service. A cloud AI service may keep it.
>
> - Use only AI apps and plans your company has approved for client material.
> - Scripts use company-detail placeholders such as `{ClientName}`. Keep client names out of what you type to the AI as well.
> - An app that runs its AI on this PC (such as LM Studio with a local model) sends nothing out.
>
> Haoua shows every change before it is made, and an AI app can never publish, delete or reach files outside the open project.

The warning comes back when a new AI app connects for the first time. Haoua shows the app's name, and the author allows or refuses it.

## 6. Libraries and licences

**Recommended: no new library for the protocol.** Local MCP is JSON-RPC 2.0 messages over standard input and output. Haoua needs four messages (`initialize`, `tools/list`, `tools/call`, `ping`), written in Rust with `serde_json`, which the app already uses. The `.mcpb` file is a zip with a `manifest.json`, written with the `zip` crate the store already uses.

**Asked for approval** (none is added until you say so):

| Library | Licence | Where | Why |
| --- | --- | --- | --- |
| `windows-sys` (as a direct dependency of the editor's Rust code, with only the named-pipe features) | MIT or Apache-2.0 | Editor only, never in a course | Creating a named pipe that only the current Windows user can open. It is already in our dependency tree through Tauri, at the version Tauri uses, so nothing new is downloaded |

**Considered and not recommended:**
- the official Rust SDK, `rmcp`. It brings an async runtime and schema crates for four messages. Its licence is in its repository's LICENSE file, which my search couldn't confirm, so it would need checking before it could be asked for;
- the official TypeScript SDK, `@modelcontextprotocol/sdk` (MIT, with `zod`). The `--mcp` process is the Rust executable, and Haoua ships no Node.js.

## 7. Building it

| Step | What | Days |
| --- | --- | --- |
| P1 | `--mcp` mode: the four messages, the tool list, "turned off" answers; unit tests | 2 |
| P2 | The named pipe between `--mcp` and the open window, current user only; the window's side of each tool, using the outline code | 2 |
| P3 | Settings › AI assistants: the switch, the warning, connected apps, Disconnect | 1.5 |
| P4 | Setting up: the `.mcpb` for Claude Desktop, VS Code's install link, LM Studio, Copy the settings | 1.5 |
| P5 | Tests: a test client in `pnpm test:app` that starts `--mcp`, calls every tool, and checks the refusals and that nothing changes without the author's click; the user guide; the AI guide's section on MCP | 2 |

About 9 days. Real AI apps (Claude Desktop on a Free account, VS Code with Copilot Free, LM Studio) are tried by hand. Those checks go into "Before team rollout" with the two-assistant test.

## Questions for you

1. **The apps to set up with one click:** Claude Desktop, VS Code and LM Studio, with Copy the settings for the rest? Or another set?
2. **When Haoua isn't open:** the tools say "Open Haoua Studio" (proposed). Or may `--mcp` start Haoua itself, still needing the author to open a project?
3. **New projects:** offer `new_project_from_outline` (the author still picks the script and the name in Haoua)? Or only the open project for now?
4. **The library:** may I add `windows-sys` as a direct dependency for the named pipe (MIT or Apache-2.0, already in our tree through Tauri)?
5. **Each new AI app asks once** (proposed). Or does the one switch cover every app?

Sources checked on 21 Nov 2026: [Anthropic: Use connectors](https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities), [Claude: desktop extensions](https://claude.com/docs/connectors/custom/desktop-extensions), [Claude: add a connector that isn't in the directory](https://claude.com/docs/connectors/custom/add-unlisted), [Anthropic: Desktop Extensions](https://www.anthropic.com/engineering/desktop-extensions), [VS Code: MCP servers](https://code.visualstudio.com/docs/agent-customization/mcp-servers), [MCP TypeScript SDK](https://ts.sdk.modelcontextprotocol.io/), [rmcp on docs.rs](https://docs.rs/crate/rmcp), and secondary guides on ChatGPT, Gemini and Copilot that disagree with each other ([Peliqan](https://peliqan.io/blog/chatgpt-mcp/), [Fastero](https://fastero.com/blog/chatgpt-mcp), [usecarly](https://www.usecarly.com/blog/gemini-mcp/), [eSEOspace](https://eseospace.com/blog/ai-apps-that-support-mcp/)).
