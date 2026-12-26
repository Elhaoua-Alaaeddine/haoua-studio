# 0005. Project storage: update logs, snapshots and compaction

Date: 2026-10-15
Status: Decided

## Context

A project is a folder that authors keep in OneDrive or SharePoint, opened from two or more machines. A synced folder is safe only if no file ever has two writers. A save must survive a crash or a power cut, and a machine that was offline for days must still be able to merge. The course is a Yjs document (ADR 0003), so updates from different machines merge in any order, and applying an update twice changes nothing. Decision 13 asked for each device to compact only its own logs, with snapshots named by content hash. The user asked for one log file per device per session, and for replaced logs to be kept 14 days.

## Decision

**Layout.**

```
<Name>/
  <Name>.haoua                               manifest: written at creation and on migration only
  updates/<deviceId>/<session>-NNN.ylog      this device's update logs, one per session (rotated)
  updates/<deviceId>/compaction.json         this device's record of what its snapshots replaced
  snapshots/<deviceId>/<sha256>.ysnap        whole-course snapshots, named by content hash
  assets/<sha256>.<ext>                      imported media, named by content hash
```

**One writer per file.**
- Each installation gets a device ID once (stored in the app's data folder) and writes only under its own `updates/<deviceId>` and `snapshots/<deviceId>`.
- The app runs one copy per profile folder, so one device never runs two writers. A copy on a profile of its own keeps its own device ID (ADR 0064).
- The manifest is written only at creation and when a migration raises the schema version.
- Assets are content-addressed: two machines importing the same file write identical bytes to the same name.

**Update logs (the user's preference; I agree).**
- One append-only file per device per editing session, rotated at about 1 MB. Each record is a 4-byte length, a CRC-32 of the payload, and the payload (one Yjs update).
- Every append is synced to disk before it returns. The editor batches edits and appends about a second after the author stops, or at once on Ctrl+S, blur or close.
- Reading stops at the first incomplete or damaged record. A crash mid-append, or a copy OneDrive hasn't finished syncing, loses at most that record.
- I agree with this layout rather than one file per flush. A day of editing makes a handful of files instead of thousands, which is what OneDrive struggles with. Rotation keeps each re-upload of a growing file small.
- The cost is that another machine may see a log mid-write. The checksums and torn-tail rule turn that into "not synced yet" rather than corruption.

**Loading.**
- Every snapshot whose content still matches its SHA-256 name.
- Every log record from every device, up to any torn tail.
- Applied in any order. Overlap between a snapshot and the logs it replaced is harmless.
- What is skipped (half-synced files, conflict copies) is noted, never fatal.

**Compaction (decision 13 plus the user's retention rule).**
1. On opening a project whose logs hold 200 or more updates, the device writes a snapshot of the whole course to `snapshots/<deviceId>/<sha256>.ysnap`. Identical content gives the same name and no new file.
2. In its `compaction.json` it records which of its own log files the snapshot replaces. The log it is still writing is excluded.
3. **Replaced logs are kept for 14 days after the snapshot that replaces them was written, then deleted.**
4. An older snapshot of the device's own is deleted 14 days after a newer one superseded it. The newest snapshot is never deleted.
5. Temporary files a crash left in the device's own folders are removed.

A device never deletes or rewrites another device's files.

**Why 14 days.** Sync delivers files in no particular order. A machine could receive the deletion of a log before the snapshot that replaced it, and lose updates. Fourteen days covers a laptop away for two weeks.

**Crash recovery** is simply reopening. Everything flushed is in a log, so a crash costs at most the last second of typing. There is no recovery dialog.

## Consequences

- A project folder grows until the 14 days pass. A busy author's own logs stay small because rotation and compaction keep them in check.
- A machine that never opens the project again leaves its own folder behind, because other devices never delete it. A later "remove old devices" tool can fold such folders into a snapshot after asking.
- Deletion uses the machine's clock. A clock far in the future would delete early. That risk is accepted; the newest snapshot is never deleted, so the course itself survives.
- OneDrive conflict copies of a device's own log (`…-DESKTOP-ABC.ylog`) are read like any log, harmlessly, and are retired by that device's next compaction.
- Phase 1 has one author per project, but nothing here needs to change for live collaboration or a sync server: they exchange the same Yjs updates.
