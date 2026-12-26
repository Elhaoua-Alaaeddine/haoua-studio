# 0064. One copy of Haoua per profile folder

Date: 2026-12-26
Status: Decided

Amends [ADR 0005](0005-project-storage.md) (what "one device" means).

## Context

Haoua allowed one copy per Windows user. The real-app tests run on a throwaway profile, but they met the user's open Haoua all the same: the test copy handed over to it, brought it to the front and ended. The tests could only run with Haoua closed. The user asked for the lock to belong to the profile folder (26 Dec 2026).

`tauri-plugin-single-instance` names its lock after the app's identifier, and it can't be given another name.

## Decision

- **The lock is named after the profile folder:** the WebView2 user data folder, which is the author's own, or the one `WEBVIEW2_USER_DATA_FOLDER` names. The name is a hash of the folder's real path, so every way of writing one folder gives one name.
- **The lock is a named pipe** (`crates/pipe`, ADR 0037), in place of the plugin. Windows lets one process create its first instance, and frees the name when that process ends, even in a crash. Only the same Windows user can open it.
- **Same profile:** a second launch gives its file to the running window, which comes to the front and opens it. The second launch then ends. If the running copy is closing, the second launch waits for it, then opens as usual.
- **Another profile:** the two never meet. Each opens its own window and its own files.
- **A profile is a device.** A copy on a profile of its own keeps its device ID in that profile folder, so no device has two writers (ADR 0005). The author's device ID stays where it was.
- **The pipe's server keeps the name taken between requests.** It opens the next instance before the last one closes, so no other process can take the name in between. The AI assistants' pipe gains this too.

## Consequences

- `pnpm test:app` and `pnpm verify` run while the user's Haoua is open.
- One dependency fewer. No new one, and no new Windows feature in `crates/pipe`.
- 0.8.12 and earlier keep the old lock. `pnpm test:older` and `measure-startup.mjs --against` start such a build, so they need Haoua closed if it is 0.8.12 or earlier, until the release they compare with has the new lock.
- 0.8.12 or earlier and a later version don't see each other's lock. Installing a new version replaces the old one, so authors have only one.
- If the lock can't be taken and nobody answers for five seconds, Haoua opens anyway: the author always gets a window.
- The error log is still one file per Windows user, for every profile.
