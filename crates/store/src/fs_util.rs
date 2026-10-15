use std::fs;
use std::io::Write;
use std::path::Path;

use crate::error::{Result, StoreError};

/// Extension of half-written files. Readers skip them; a crash may leave one behind.
pub const TEMP_EXTENSION: &str = "tmp";

/// Writes a file so that nobody (another process, a sync client, a crash) ever sees half of
/// it: write a temporary file next to it, flush it to disk, then rename it into place.
pub fn write_atomic(path: &Path, bytes: &[u8]) -> Result<()> {
    let temp = path.with_extension(TEMP_EXTENSION);
    let write = || -> std::io::Result<()> {
        let mut file = fs::File::create(&temp)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        drop(file);
        fs::rename(&temp, path)
    };
    write().map_err(|error| {
        let _ = fs::remove_file(&temp);
        StoreError::io("save", path, error)
    })
}

/// True for names Windows accepts for a file or folder: no reserved characters or device
/// names, and no trailing dot or space. `:` is refused too, which also blocks NTFS alternate
/// data streams.
pub fn is_valid_file_name(name: &str) -> bool {
    const FORBIDDEN: &[char] = &['<', '>', ':', '"', '|', '?', '*', '/', '\\'];
    const RESERVED: &[&str] = &[
        "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
        "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
    ];
    if name.is_empty() || name.ends_with('.') || name.ends_with(' ') {
        return false;
    }
    if name
        .chars()
        .any(|c| c.is_control() || FORBIDDEN.contains(&c))
    {
        return false;
    }
    let stem = name.split('.').next().unwrap_or(name).trim_end();
    !RESERVED
        .iter()
        .any(|reserved| reserved.eq_ignore_ascii_case(stem))
}

/// IDs Haoua generates (entities, devices, sessions): ASCII letters and digits only.
pub fn is_simple_id(value: &str, max_len: usize) -> bool {
    !value.is_empty() && value.len() <= max_len && value.bytes().all(|b| b.is_ascii_alphanumeric())
}
