//! Loading a project: every device's snapshots and update logs, in a stable order. The editor
//! merges them; Yjs updates are idempotent, so overlap between a snapshot and the logs it
//! replaced is harmless.

use std::fs;
use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};

use crate::error::{Result, StoreError};
use crate::log::{LOG_EXTENSION, decode_log};
use crate::manifest::{SNAPSHOTS_DIR, UPDATES_DIR};

pub const SNAPSHOT_EXTENSION: &str = "ysnap";

#[derive(Debug, Default)]
pub struct ProjectContents {
    pub snapshots: Vec<Vec<u8>>,
    pub updates: Vec<Vec<u8>>,
    /// What was skipped and why, for logs. None of it stops the project from opening.
    pub notes: Vec<String>,
}

pub fn read_project(root: &Path) -> Result<ProjectContents> {
    let mut contents = ProjectContents::default();
    for file in files_with_extension(&root.join(SNAPSHOTS_DIR), SNAPSHOT_EXTENSION)? {
        let bytes = fs::read(&file).map_err(|error| StoreError::io("open", &file, error))?;
        // Snapshots are named by the SHA-256 of their content: a mismatch means a partial copy.
        let stem = file
            .file_stem()
            .and_then(|stem| stem.to_str())
            .unwrap_or_default();
        if sha256_hex(&bytes) == stem {
            contents.snapshots.push(bytes);
        } else {
            contents.notes.push(format!(
                "{} is incomplete or changed; skipped",
                relative(root, &file)
            ));
        }
    }
    for file in files_with_extension(&root.join(UPDATES_DIR), LOG_EXTENSION)? {
        let bytes = fs::read(&file).map_err(|error| StoreError::io("open", &file, error))?;
        let log = decode_log(&bytes);
        if !log.recognised {
            contents.notes.push(format!(
                "{} is not an update log; skipped",
                relative(root, &file)
            ));
        } else if !log.complete {
            contents.notes.push(format!(
                "{} ends in an incomplete record (still syncing, or a crash); read up to it",
                relative(root, &file)
            ));
        }
        contents.updates.extend(log.records);
    }
    Ok(contents)
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

/// Files with `extension` one folder down (one folder per device), sorted for a stable order.
pub(crate) fn files_with_extension(dir: &Path, extension: &str) -> Result<Vec<PathBuf>> {
    let mut files = Vec::new();
    let Ok(devices) = fs::read_dir(dir) else {
        return Ok(files);
    };
    for device in devices.flatten() {
        let Ok(entries) = fs::read_dir(device.path()) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file() && path.extension().and_then(|ext| ext.to_str()) == Some(extension) {
                files.push(path);
            }
        }
    }
    files.sort();
    Ok(files)
}

fn relative(root: &Path, file: &Path) -> String {
    file.strip_prefix(root)
        .unwrap_or(file)
        .display()
        .to_string()
}
