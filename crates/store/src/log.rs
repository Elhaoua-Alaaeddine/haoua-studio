//! Update logs: one append-only file per device per editing session (ADR 0005).
//!
//! A file is a magic header followed by records: a 4-byte length, a 4-byte CRC-32 of the
//! payload, then the payload (one Yjs update). Reading stops at the first incomplete or
//! damaged record, so a crash mid-write, or a copy OneDrive hasn't finished syncing, loses at
//! most that last record. Files rotate by size to keep sync uploads small.

use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};

use crate::crc32::crc32;
use crate::device::is_device_id;
use crate::error::{Result, StoreError};
use crate::fs_util::is_simple_id;
use crate::manifest::UPDATES_DIR;

pub const LOG_EXTENSION: &str = "ylog";
/// Identifies a Haoua update log, format 1.
pub const MAGIC: &[u8; 8] = b"HAOUALG1";
const RECORD_HEADER: usize = 8;
/// No single update is this large; a bigger length means the record is damaged.
pub const MAX_RECORD_BYTES: usize = 64 * 1024 * 1024;
/// About a megabyte per file: small enough that re-syncing a growing file stays cheap.
pub const DEFAULT_ROTATE_BYTES: u64 = 1024 * 1024;

pub fn encode_record(payload: &[u8]) -> Vec<u8> {
    let mut record = Vec::with_capacity(RECORD_HEADER + payload.len());
    record.extend_from_slice(&(payload.len() as u32).to_le_bytes());
    record.extend_from_slice(&crc32(payload).to_le_bytes());
    record.extend_from_slice(payload);
    record
}

#[derive(Debug, Default, PartialEq, Eq)]
pub struct LogContents {
    pub records: Vec<Vec<u8>>,
    /// False when the file ends in an incomplete or damaged record (crash, or still syncing).
    pub complete: bool,
    /// False when the file doesn't even start like a Haoua log.
    pub recognised: bool,
}

/// Reads every complete, intact record; stops at the first that isn't.
pub fn decode_log(bytes: &[u8]) -> LogContents {
    if bytes.len() < MAGIC.len() || &bytes[..MAGIC.len()] != MAGIC {
        // A header cut short is a file still being written or synced, not a foreign file.
        let partial_header = bytes.len() < MAGIC.len() && MAGIC.starts_with(bytes);
        return LogContents {
            records: Vec::new(),
            complete: false,
            recognised: partial_header,
        };
    }
    let mut contents = LogContents {
        records: Vec::new(),
        complete: false,
        recognised: true,
    };
    let mut position = MAGIC.len();
    loop {
        if position == bytes.len() {
            contents.complete = true;
            break;
        }
        let Some(header) = bytes.get(position..position + RECORD_HEADER) else {
            break;
        };
        let length = u32::from_le_bytes([header[0], header[1], header[2], header[3]]) as usize;
        let checksum = u32::from_le_bytes([header[4], header[5], header[6], header[7]]);
        let start = position + RECORD_HEADER;
        if length > MAX_RECORD_BYTES {
            break;
        }
        let Some(payload) = bytes.get(start..start + length) else {
            break;
        };
        if crc32(payload) != checksum {
            break;
        }
        contents.records.push(payload.to_vec());
        position = start + length;
    }
    contents
}

/// Appends this device's updates for one editing session. Each append is flushed to disk
/// before it returns.
pub struct LogWriter {
    dir: PathBuf,
    session_id: String,
    index: u32,
    file: File,
    size: u64,
    rotate_at: u64,
}

impl LogWriter {
    pub fn open(root: &Path, device_id: &str, session_id: &str, rotate_at: u64) -> Result<Self> {
        if !is_device_id(device_id) {
            return Err(StoreError::InvalidName(device_id.to_owned()));
        }
        if !is_simple_id(session_id, 40) {
            return Err(StoreError::InvalidName(session_id.to_owned()));
        }
        let dir = root.join(UPDATES_DIR).join(device_id);
        fs::create_dir_all(&dir).map_err(|error| StoreError::io("create", &dir, error))?;
        let mut index = 1;
        while dir.join(file_name(session_id, index)).exists() {
            index += 1;
        }
        let (file, size) = create_log(&dir.join(file_name(session_id, index)))?;
        Ok(Self {
            dir,
            session_id: session_id.to_owned(),
            index,
            file,
            size,
            rotate_at,
        })
    }

    pub fn append(&mut self, payload: &[u8]) -> Result<()> {
        let record = encode_record(payload);
        if self.size > MAGIC.len() as u64 && self.size + record.len() as u64 > self.rotate_at {
            self.index += 1;
            let (file, size) = create_log(&self.dir.join(self.current_file_name()))?;
            self.file = file;
            self.size = size;
        }
        let path = self.dir.join(self.current_file_name());
        self.file
            .write_all(&record)
            .and_then(|()| self.file.sync_data())
            .map_err(|error| StoreError::io("save", &path, error))?;
        self.size += record.len() as u64;
        Ok(())
    }

    /// The file this writer appends to now; compaction leaves it alone.
    pub fn current_file_name(&self) -> String {
        file_name(&self.session_id, self.index)
    }
}

fn file_name(session_id: &str, index: u32) -> String {
    format!("{session_id}-{index:03}.{LOG_EXTENSION}")
}

fn create_log(path: &Path) -> Result<(File, u64)> {
    let create = || -> std::io::Result<File> {
        let mut file = OpenOptions::new()
            .create_new(true)
            .append(true)
            .open(path)?;
        file.write_all(MAGIC)?;
        file.sync_data()?;
        Ok(file)
    };
    let file = create().map_err(|error| StoreError::io("create", path, error))?;
    Ok((file, MAGIC.len() as u64))
}
