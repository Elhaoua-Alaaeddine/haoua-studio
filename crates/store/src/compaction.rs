//! Compaction (ADR 0005, decision 13): a device folds its own update logs into a snapshot of
//! the whole course, then retires them. Each device touches only its own files, so devices
//! sharing a synced folder never write or delete the same file.
//!
//! Replaced logs stay for 14 days after the snapshot that replaces them is written; an older
//! snapshot stays for 14 days after a newer one supersedes it. A machine that was offline or
//! slow to sync for up to two weeks still finds every update.

use std::collections::HashSet;
use std::fs;
use std::path::Path;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::device::is_device_id;
use crate::error::{Result, StoreError};
use crate::fs_util::{TEMP_EXTENSION, write_atomic};
use crate::log::LOG_EXTENSION;
use crate::manifest::{SNAPSHOTS_DIR, UPDATES_DIR};
use crate::read::{SNAPSHOT_EXTENSION, sha256_hex};

/// Each device's record of what its snapshots replaced, in its own updates folder.
pub const COMPACTION_INDEX: &str = "compaction.json";
pub const RETENTION: Duration = Duration::from_secs(14 * 24 * 60 * 60);
/// Temporary files older than this are leftovers from a crash.
const STALE_TEMP: Duration = Duration::from_secs(24 * 60 * 60);

#[derive(Debug, Default, Serialize, Deserialize)]
struct CompactionIndex {
    records: Vec<CompactionRecord>,
    /// ADR 0061: fields a newer Haoua wrote, kept when this version writes the file again.
    #[serde(flatten)]
    extra: serde_json::Map<String, serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CompactionRecord {
    /// SHA-256 of the snapshot, which is also its file name.
    snapshot: String,
    /// Seconds since 1970, when the snapshot was written.
    written_at: u64,
    /// This device's log files the snapshot replaces; emptied once they are deleted.
    replaces: Vec<String>,
    /// ADR 0061: fields a newer Haoua wrote, kept when this version writes the file again.
    #[serde(flatten)]
    extra: serde_json::Map<String, serde_json::Value>,
}

#[derive(Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompactionReport {
    pub snapshot: String,
    pub replaced: Vec<String>,
    pub deleted_logs: Vec<String>,
    pub deleted_snapshots: Vec<String>,
}

/// Writes `snapshot` (the whole course as one Yjs update) for `device_id`, marks the device's
/// older logs as replaced by it, and deletes what has been replaced for longer than 14 days.
/// `keep` names log files still being written this session.
pub fn compact(
    root: &Path,
    device_id: &str,
    snapshot: &[u8],
    keep: &[String],
    now: SystemTime,
) -> Result<CompactionReport> {
    if !is_device_id(device_id) {
        return Err(StoreError::InvalidName(device_id.to_owned()));
    }
    let now_secs = now.duration_since(UNIX_EPOCH).unwrap_or_default().as_secs();
    let snapshots_dir = root.join(SNAPSHOTS_DIR).join(device_id);
    let logs_dir = root.join(UPDATES_DIR).join(device_id);
    for dir in [&snapshots_dir, &logs_dir] {
        fs::create_dir_all(dir).map_err(|error| StoreError::io("create", dir, error))?;
    }

    let hash = sha256_hex(snapshot);
    let snapshot_path = snapshots_dir.join(format!("{hash}.{SNAPSHOT_EXTENSION}"));
    if !snapshot_path.exists() {
        write_atomic(&snapshot_path, snapshot)?;
    }

    let index_path = logs_dir.join(COMPACTION_INDEX);
    let mut index = read_index(&index_path);
    let listed: HashSet<String> = index
        .records
        .iter()
        .flat_map(|record| record.replaces.iter().cloned())
        .collect();
    let mut replaced: Vec<String> = files_in(&logs_dir, LOG_EXTENSION)
        .into_iter()
        .filter(|name| !keep.contains(name) && !listed.contains(name))
        .collect();
    replaced.sort();
    let mut report = CompactionReport {
        snapshot: hash.clone(),
        replaced: replaced.clone(),
        ..CompactionReport::default()
    };
    let same_as_latest = index
        .records
        .last()
        .is_some_and(|last| last.snapshot == hash);
    if !(same_as_latest && replaced.is_empty()) {
        index.records.push(CompactionRecord {
            snapshot: hash,
            written_at: now_secs,
            replaces: replaced,
            extra: Default::default(),
        });
    }

    let retained = |written_at: u64| now_secs >= written_at.saturating_add(RETENTION.as_secs());
    // Logs: deleted 14 days after the snapshot that replaced them was written.
    for record in &mut index.records {
        if retained(record.written_at) {
            for name in record.replaces.drain(..) {
                if remove(&logs_dir.join(&name)) {
                    report.deleted_logs.push(name);
                }
            }
        }
    }
    // Snapshots: an older one goes 14 days after the next one superseded it.
    let latest = index.records.last().map(|record| record.snapshot.clone());
    let mut kept = Vec::new();
    for (position, record) in index.records.iter().enumerate() {
        let superseded_long_ago = index
            .records
            .get(position + 1)
            .is_some_and(|next| retained(next.written_at));
        if superseded_long_ago && record.replaces.is_empty() {
            if Some(&record.snapshot) != latest.as_ref() {
                let path = snapshots_dir.join(format!("{}.{SNAPSHOT_EXTENSION}", record.snapshot));
                if remove(&path) {
                    report.deleted_snapshots.push(record.snapshot.clone());
                }
            }
        } else {
            kept.push(record.clone());
        }
    }
    index.records = kept;

    remove_stale_temp_files(&logs_dir, now);
    remove_stale_temp_files(&snapshots_dir, now);
    let json = serde_json::to_string_pretty(&index)
        .map_err(|error| StoreError::io("save", &index_path, error))?;
    write_atomic(&index_path, json.as_bytes())?;
    Ok(report)
}

fn read_index(path: &Path) -> CompactionIndex {
    fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

fn files_in(dir: &Path, extension: &str) -> Vec<String> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    entries
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| {
            path.is_file() && path.extension().and_then(|e| e.to_str()) == Some(extension)
        })
        .filter_map(|path| {
            path.file_name()
                .and_then(|name| name.to_str())
                .map(str::to_owned)
        })
        .collect()
}

/// Deletes a file; true when it was there. A file already gone (deleted on another machine
/// and synced) is not an error.
fn remove(path: &Path) -> bool {
    fs::remove_file(path).is_ok()
}

fn remove_stale_temp_files(dir: &Path, now: SystemTime) {
    for name in files_in(dir, TEMP_EXTENSION) {
        let path = dir.join(name);
        let stale = fs::metadata(&path)
            .and_then(|meta| meta.modified())
            .ok()
            .and_then(|modified| now.duration_since(modified).ok())
            .is_some_and(|age| age >= STALE_TEMP);
        if stale {
            remove(&path);
        }
    }
}
