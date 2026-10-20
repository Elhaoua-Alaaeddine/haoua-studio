# 0002. Tauri security model

Date: 2026-10-14
Status: Decided

## Context

The editor renders course content that authors import: text, images, SVG, and later Storyline files and media from colleagues. Its window can call Rust commands that read and write files. If any of that content could run script, it would get file access. The kickoff brief asks for a strict CSP, only the commands we need, and file access limited to the open project folder.

## Decision

**Content Security Policy** (`tauri.conf.json`):

| Directive | Value | Why |
| --- | --- | --- |
| `default-src` | `'self'` | Nothing loads from the network |
| `script-src` | `'self'` | No inline script, no `eval`. Tauri adds hashes for its own bootstrap scripts |
| `style-src` | `'self' 'unsafe-inline'` | ProseMirror/TipTap and Radix set `style` attributes. Inline styles can't run code |
| `img-src`, `media-src` | `'self' asset: http://asset.localhost blob:` (+ `data:` for images) | Project media is served through Tauri's asset protocol |
| `connect-src` | `ipc: http://ipc.localhost` | Only Tauri IPC. The dev CSP adds the Vite websocket |
| `object-src`, `base-uri`, `form-action` | `'none'` | Not used |

`freezePrototype` is on, so content can't pollute `Object.prototype` to reach the IPC layer.

**Command allowlist.**
- `src-tauri/permissions/default.toml` defines the app's own permission set. Its existence switches on Tauri's access control for app commands. Without it, Tauri lets the local window call any registered command.
- Every command is listed in `build.rs` (`AppManifest::commands`), which generates `allow-<command>` permissions. The editor window gets only the ones granted in `default.toml`.
- Built-in permissions are trimmed to `core:app`, `core:event` and `core:window` defaults. There is no generic filesystem, shell or HTTP plugin.

**File access.**
- Every command that touches files takes a project-relative path and resolves it with `haoua_store::paths::resolve_in_project`. That refuses:
  - `..` segments, absolute, drive-relative and UNC paths
  - Windows device names, forbidden characters and NTFS alternate data streams
  - names ending in a dot or space
  - symlinks or junctions that lead outside the project
- Images and media will reach the webview through the asset protocol, scoped at runtime to the open project folder only. It stays disabled until image import needs it.

**Navigation.** A navigation guard keeps the window on `http://tauri.localhost` (and the Vite dev server in debug builds). A link in course content can't take the window, and its command access, elsewhere.

## Consequences

- Each new command needs three edits: the handler, `build.rs` and `default.toml`. A forgotten grant fails loudly at runtime instead of leaving a command open.
- Opening a web link (help pages, a course's "open URL" action in preview) needs an explicit route to the system browser. That's a new permission, decided when it comes up.
- `'unsafe-inline'` for styles is the one relaxation. Revisit it if TipTap and Radix stop needing it.
- The junction test in `haoua-store` creates a real junction, so the escape check is exercised on every Windows CI run without admin rights.
- 16 Oct 2026 (stage F1): two built-in grants added. `dialog:allow-open` lets the editor show the Windows open dialog for project files and folders; the dialog returns a path the author picked, and the store still checks it. `core:window:allow-destroy` lets the window close itself after saving the last edits.
- 17 Oct 2026 (preview, ADR 0010): a second protocol, `haoua-preview`, serves the preview page, the player, its fonts and the open project's pictures, each response sandboxed by its own CSP. The editor's `frame-src` allows that origin only. WebView2 runs Tauri's injected scripts in frames too; the preview's CSP and Tauri's frame handling keep them from reaching any command, and `pnpm test:app` checks it in the real app.
- 20 Oct 2026 (publishing, ADR 0012): `dialog:allow-save` lets the editor show the Windows save dialog, and `publish_package` writes the SCORM zip only at the path the author picked there. It reads only the open project's assets folder and the bundled player and fonts.
