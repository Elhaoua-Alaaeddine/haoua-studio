//! Content-addressed assets: an imported file is stored once, as `assets/<sha256>.<ext>`.
//! The same file imported twice, or on two machines, lands on the same name with the same
//! bytes, so assets never conflict in a synced folder.

use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};

use serde::Serialize;
use sha2::{Digest, Sha256};

use crate::error::{Result, StoreError};
use crate::manifest::ASSETS_DIR;

/// File types Haoua accepts, with the extension they are stored under and their MIME type:
/// pictures, voiceover recordings since stage N, MP4 video since stage Y, and font files for an
/// added language since stage AO (ADR 0053).
const TYPES: &[(&str, &str, &str)] = &[
    ("png", "png", "image/png"),
    ("jpg", "jpg", "image/jpeg"),
    ("jpeg", "jpg", "image/jpeg"),
    ("gif", "gif", "image/gif"),
    ("webp", "webp", "image/webp"),
    ("svg", "svg", "image/svg+xml"),
    ("mp3", "mp3", "audio/mpeg"),
    ("m4a", "m4a", "audio/mp4"),
    ("wav", "wav", "audio/wav"),
    ("mp4", "mp4", "video/mp4"),
    ("m4v", "mp4", "video/mp4"),
    ("ttf", "ttf", "font/ttf"),
    ("otf", "otf", "font/otf"),
    ("woff", "woff", "font/woff"),
    ("woff2", "woff2", "font/woff2"),
];

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedAsset {
    /// The file name in `assets/`, and the key course.json refers to it by.
    pub key: String,
    pub sha256: String,
    pub ext: String,
    pub mime: String,
    pub bytes: u64,
    /// The name the author imported it under, shown in the editor.
    pub name: String,
}

static TEMP_COUNTER: AtomicU64 = AtomicU64::new(0);

/// Copies `source` into the project's assets, hashing as it copies so a large video is
/// read only once and never held in memory.
pub fn import_asset(root: &Path, source: &Path) -> Result<ImportedAsset> {
    let name = source
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default();
    let (ext, mime) = accepted_type(&name)?;
    let input = File::open(source).map_err(|error| StoreError::io("open", source, error))?;
    store(root, input, source, &name, ext, mime)
}

/// Stores bytes the editor already holds, such as a picture pasted from the clipboard or the
/// first-launch sample's picture, exactly as if they had been imported from a file `name`.
pub fn import_asset_bytes(root: &Path, bytes: &[u8], name: &str) -> Result<ImportedAsset> {
    let name = Path::new(name)
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default();
    let (ext, mime) = accepted_type(&name)?;
    store(root, bytes, Path::new(&name), &name, ext, mime)
}

/// The bytes of one of the project's assets, by its key (stage W: copied into another
/// project). Only a key as Haoua makes them is read: a SHA-256 in hex, a dot and an extension
/// it stores, so nothing outside `assets/` can be named.
pub fn read_asset(root: &Path, key: &str) -> Result<Vec<u8>> {
    let (hash, ext) = key.split_once('.').unwrap_or((key, ""));
    let valid = hash.len() == 64
        && hash
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
        && TYPES.iter().any(|(_, stored, _)| *stored == ext);
    if !valid {
        return Err(StoreError::InvalidName(key.to_owned()));
    }
    let path = root.join(ASSETS_DIR).join(key);
    fs::read(&path).map_err(|error| StoreError::io("read", &path, error))
}

/// The stored extension and MIME type for a file name, or a plain refusal.
fn accepted_type(name: &str) -> Result<(&'static str, &'static str)> {
    let original_ext = Path::new(name)
        .extension()
        .and_then(|ext| ext.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    TYPES
        .iter()
        .find(|(accepted, _, _)| *accepted == original_ext)
        .map(|(_, ext, mime)| (*ext, *mime))
        .ok_or(StoreError::UnsupportedFile(original_ext))
}

fn store(
    root: &Path,
    input: impl Read,
    source: &Path,
    name: &str,
    ext: &str,
    mime: &str,
) -> Result<ImportedAsset> {
    let assets = root.join(ASSETS_DIR);
    fs::create_dir_all(&assets).map_err(|error| StoreError::io("create", &assets, error))?;
    let temp = assets.join(format!(
        "import-{}-{}.tmp",
        std::process::id(),
        TEMP_COUNTER.fetch_add(1, Ordering::Relaxed)
    ));
    let copied = copy_and_hash(input, source, &temp);
    let (sha256, bytes) = match copied {
        Ok(result) => result,
        Err(error) => {
            let _ = fs::remove_file(&temp);
            return Err(error);
        }
    };

    let key = format!("{sha256}.{ext}");
    let target = assets.join(&key);
    if target.exists() {
        // Already imported: same content, same name.
        let _ = fs::remove_file(&temp);
    } else {
        fs::rename(&temp, &target).map_err(|error| {
            let _ = fs::remove_file(&temp);
            StoreError::io("save", &target, error)
        })?;
    }
    Ok(ImportedAsset {
        key,
        sha256,
        ext: ext.to_owned(),
        mime: mime.to_owned(),
        bytes,
        name: name.to_owned(),
    })
}

fn copy_and_hash(mut input: impl Read, source: &Path, temp: &Path) -> Result<(String, u64)> {
    let mut output = File::create(temp).map_err(|error| StoreError::io("save", temp, error))?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0u8; 64 * 1024];
    let mut total = 0u64;
    loop {
        let read = input
            .read(&mut buffer)
            .map_err(|error| StoreError::io("read", source, error))?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
        output
            .write_all(&buffer[..read])
            .map_err(|error| StoreError::io("save", temp, error))?;
        total += read as u64;
    }
    output
        .sync_all()
        .map_err(|error| StoreError::io("save", temp, error))?;
    Ok((format!("{:x}", hasher.finalize()), total))
}
