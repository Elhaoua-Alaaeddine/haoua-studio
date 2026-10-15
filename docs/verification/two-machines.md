# Two machines through OneDrive

The manual half of the checklist item "project survives being copied into a OneDrive-synced folder and opened on a second machine". The automated half simulates sync with copies, partial uploads, conflict copies and early deletions (`crates/store/tests/onedrive.rs`, `apps/editor/src/project/onedrive.test.ts`). This checks the real thing.

**When:** once the editor can create and open projects (stage F, step 1). Until then there is nothing to click.

## You need

- Two Windows 11 machines signed in to the same OneDrive or SharePoint library, with Haoua Studio installed on both.
- About 20 minutes.

## Steps

| # | On | Do | Expect |
| --- | --- | --- | --- |
| 1 | Machine A | Create a project called "Sync test" inside the synced folder. Add two slides with English and Arabic text and one picture | Saves on its own; no save prompt |
| 2 | Machine B | Wait until OneDrive shows the folder as synced, then double-click `Sync test.haoua` | Haoua opens it with both slides, the picture and the Arabic text intact |
| 3 | Both | Turn Wi-Fi off on both. On A, add slide "From A". On B, add slide "From B". Close Haoua on both | Each machine keeps working offline |
| 4 | Both | Turn Wi-Fi back on and wait for OneDrive to finish syncing | No "conflict" copies of project files, or if OneDrive makes any, Haoua ignores them |
| 5 | Both | Open the project on each machine | Both show all four slides, in the same order |
| 6 | Machine A | Make a few edits, then pull the power plug (or end the task in Task Manager) mid-edit. Reopen | Everything except the last second of typing is there; no recovery dialog |
| 7 | Machine B | Open the project while A is still syncing a large picture | It opens; the picture appears once the upload finishes and the project is reopened |

## Send back

- For each step: OK, or what happened, with a screenshot.
- The contents of the project's `updates` and `snapshots` folders on one machine (file names only), so we can see the per-device layout survived sync.
