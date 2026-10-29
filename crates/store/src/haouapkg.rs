//! "Export as single file": a `.haouapkg` zip for email and backup, and opening one into a
//! new project folder (decision 6).

use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, DateTime, ZipArchive, ZipWriter};

use crate::MANIFEST_EXTENSION;
use crate::device::is_device_id;
use crate::error::{Result, StoreError};
use crate::fs_util::{TEMP_EXTENSION, is_valid_file_name};
use crate::manifest::{
    ASSETS_DIR, OpenedProject, ProjectManifest, SNAPSHOTS_DIR, find_manifest, open_project,
};
use crate::read::{SNAPSHOT_EXTENSION, sha256_hex};

/// Writes the manifest, one snapshot of the whole course (written by compaction just before)
/// and every asset into `output`. Returns how many files it holds.
pub fn export_package(
    root: &Path,
    device_id: &str,
    snapshot_sha: &str,
    output: &Path,
) -> Result<usize> {
    if !is_device_id(device_id) || !is_sha256(snapshot_sha) {
        return Err(StoreError::InvalidName(format!(
            "{device_id}/{snapshot_sha}"
        )));
    }
    let manifest_path = find_manifest(root)?;
    let manifest_name = manifest_path
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default();
    let snapshot_name = format!("{SNAPSHOTS_DIR}/{device_id}/{snapshot_sha}.{SNAPSHOT_EXTENSION}");
    let mut files: Vec<(String, PathBuf)> = vec![
        (manifest_name, manifest_path.clone()),
        (snapshot_name.clone(), root.join(&snapshot_name)),
    ];
    let assets = root.join(ASSETS_DIR);
    if let Ok(entries) = fs::read_dir(&assets) {
        let mut names: Vec<String> = entries
            .flatten()
            .filter(|entry| entry.path().is_file())
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .filter(|name| !name.ends_with(&format!(".{TEMP_EXTENSION}")))
            .collect();
        names.sort();
        files.extend(
            names
                .into_iter()
                .map(|name| (format!("{ASSETS_DIR}/{name}"), assets.join(name))),
        );
    }

    let temp = output.with_extension(TEMP_EXTENSION);
    let write = || -> std::io::Result<()> {
        let mut zip = ZipWriter::new(File::create(&temp)?);
        let options = SimpleFileOptions::default()
            .compression_method(CompressionMethod::Deflated)
            .last_modified_time(DateTime::default());
        for (name, path) in &files {
            zip.start_file(name.as_str(), options)?;
            zip.write_all(&fs::read(path)?)?;
        }
        zip.finish()?.sync_all()?;
        fs::rename(&temp, output)
    };
    write().map_err(|error| {
        let _ = fs::remove_file(&temp);
        StoreError::io("export", output, error)
    })?;
    Ok(files.len())
}

/// Unpacks a `.haouapkg` into `<parent>/<project name>/` and opens it. Every entry must be a
/// manifest, snapshot, update log or asset inside the project folder; anything else, or a
/// snapshot whose content doesn't match its name, means the file is damaged or not ours.
pub fn import_package(package: &Path, parent: &Path) -> Result<OpenedProject> {
    let damaged = || StoreError::NotAProject(package.display().to_string());
    let file = File::open(package).map_err(|error| StoreError::io("open", package, error))?;
    let mut zip = ZipArchive::new(file).map_err(|_| damaged())?;

    let mut entries: Vec<(String, Vec<u8>)> = Vec::new();
    for index in 0..zip.len() {
        let mut entry = zip.by_index(index).map_err(|_| damaged())?;
        if entry.is_dir() {
            continue;
        }
        let name = entry.name().map_err(|_| damaged())?.replace('\\', "/");
        if entry.enclosed_name().is_none() || !is_allowed_entry(&name) {
            return Err(damaged());
        }
        let mut bytes = Vec::new();
        entry.read_to_end(&mut bytes).map_err(|_| damaged())?;
        if name.starts_with(SNAPSHOTS_DIR) {
            let stem = name.rsplit('/').next().unwrap_or_default();
            let stem = stem
                .strip_suffix(&format!(".{SNAPSHOT_EXTENSION}"))
                .unwrap_or_default();
            if sha256_hex(&bytes) != stem {
                return Err(damaged());
            }
        }
        entries.push((name, bytes));
    }
    let (manifest_name, manifest_bytes) = entries
        .iter()
        .find(|(name, _)| !name.contains('/') && name.ends_with(&format!(".{MANIFEST_EXTENSION}")))
        .ok_or_else(damaged)?;
    let manifest: ProjectManifest =
        serde_json::from_slice(manifest_bytes).map_err(|_| damaged())?;
    let project_name = manifest.name.trim().to_owned();
    if !is_valid_file_name(&project_name)
        || *manifest_name != format!("{project_name}.{MANIFEST_EXTENSION}")
    {
        return Err(damaged());
    }

    // Never overwrite: a folder that is already there makes this "Name (2)", "Name (3)", …
    let folder = free_folder_name(parent, &project_name);
    let manifest_file = format!("{folder}.{MANIFEST_EXTENSION}");
    let manifest_bytes = if folder == project_name {
        manifest_bytes.clone()
    } else {
        let renamed = ProjectManifest {
            name: folder.clone(),
            ..manifest
        };
        let mut json = serde_json::to_string_pretty(&renamed).map_err(|_| damaged())?;
        json.push('\n');
        json.into_bytes()
    };
    let target = parent.join(&folder);
    // Unpack beside the target first, so a failed import never leaves half a project behind.
    let staging = parent.join(format!("{folder}.importing.{TEMP_EXTENSION}"));
    let unpack = || -> std::io::Result<()> {
        if staging.exists() {
            fs::remove_dir_all(&staging)?;
        }
        for (name, bytes) in &entries {
            let (path, bytes) = if name == manifest_name {
                (staging.join(&manifest_file), &manifest_bytes)
            } else {
                (staging.join(name), bytes)
            };
            if let Some(dir) = path.parent() {
                fs::create_dir_all(dir)?;
            }
            fs::write(&path, bytes)?;
        }
        fs::rename(&staging, &target)
    };
    unpack().map_err(|error| {
        let _ = fs::remove_dir_all(&staging);
        StoreError::io("import", &target, error)
    })?;
    open_project(&target.join(&manifest_file))
}

/// `name` if `parent` has nothing by that name, else the first free `name (2)`, `name (3)`, …
fn free_folder_name(parent: &Path, name: &str) -> String {
    let mut candidate = name.to_owned();
    let mut number = 2;
    while parent.join(&candidate).exists() {
        candidate = format!("{name} ({number})");
        number += 1;
    }
    candidate
}

/// The only paths a package may contain: `<Name>.haoua`, `snapshots/<device>/<sha>.ysnap`,
/// `updates/<device>/<file>.ylog` and `assets/<file>`, each part a valid file name.
fn is_allowed_entry(name: &str) -> bool {
    let parts: Vec<&str> = name.split('/').collect();
    if !parts.iter().all(|part| is_valid_file_name(part)) {
        return false;
    }
    match parts.as_slice() {
        [file] => file.ends_with(&format!(".{MANIFEST_EXTENSION}")),
        [dir, _file] => *dir == ASSETS_DIR,
        [dir, device, file] => {
            is_device_id(device)
                && ((*dir == SNAPSHOTS_DIR && file.ends_with(&format!(".{SNAPSHOT_EXTENSION}")))
                    || (*dir == crate::manifest::UPDATES_DIR
                        && file.ends_with(&format!(".{}", crate::log::LOG_EXTENSION))))
        }
        _ => false,
    }
}

fn is_sha256(value: &str) -> bool {
    value.len() == 64 && value.bytes().all(|b| b.is_ascii_hexdigit())
}

/// "Make a copy for a client" (stage J2): a new project `name` in `parent` (or `name (2)`,
/// never overwriting) with a new project ID, the course as `snapshot` (this device's), and
/// every asset of the project at `root`. The editor then applies the client's profile to it.
pub fn copy_project(
    root: &Path,
    device_id: &str,
    snapshot: &[u8],
    parent: &Path,
    manifest: &ProjectManifest,
) -> Result<OpenedProject> {
    if !is_device_id(device_id) {
        return Err(StoreError::InvalidName(device_id.to_string()));
    }
    let name = manifest.name.trim();
    if !is_valid_file_name(name) {
        return Err(StoreError::InvalidName(manifest.name.clone()));
    }
    let folder = free_folder_name(parent, name);
    let copy = crate::manifest::create_project(
        parent,
        &ProjectManifest {
            name: folder,
            ..manifest.clone()
        },
    )?;
    let snapshots = copy.root.join(SNAPSHOTS_DIR).join(device_id);
    fs::create_dir_all(&snapshots).map_err(|error| StoreError::io("create", &snapshots, error))?;
    let snapshot_path = snapshots.join(format!("{}.{SNAPSHOT_EXTENSION}", sha256_hex(snapshot)));
    crate::fs_util::write_atomic(&snapshot_path, snapshot)?;
    let from = root.join(ASSETS_DIR);
    if let Ok(entries) = fs::read_dir(&from) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            if !entry.path().is_file() || name.ends_with(&format!(".{TEMP_EXTENSION}")) {
                continue;
            }
            let target = copy.root.join(ASSETS_DIR).join(&name);
            fs::copy(entry.path(), &target)
                .map_err(|error| StoreError::io("copy", &target, error))?;
        }
    }
    Ok(copy)
}

#[cfg(test)]
mod copy_tests {
    use super::*;
    use crate::manifest::create_project;

    #[test]
    fn copies_the_course_and_its_assets_into_a_new_project_without_overwriting() {
        let dir = tempfile::tempdir().unwrap();
        let source = create_project(
            dir.path(),
            &ProjectManifest::new("source000001", "Phishing", 4, "2026-10-29T00:00:00Z"),
        )
        .unwrap();
        fs::write(source.root.join(ASSETS_DIR).join("abc.png"), [1u8, 2]).unwrap();
        let manifest = ProjectManifest::new(
            "copy00000001",
            "Contoso - Phishing",
            4,
            "2026-10-29T00:00:00Z",
        );
        let first = copy_project(
            &source.root,
            "devAAAAAAAAA",
            b"snapshot",
            dir.path(),
            &manifest,
        )
        .unwrap();
        assert_eq!(first.manifest.name, "Contoso - Phishing");
        assert_eq!(first.manifest.project_id, "copy00000001");
        assert_eq!(
            fs::read(first.root.join(ASSETS_DIR).join("abc.png")).unwrap(),
            [1, 2]
        );
        let snapshot = first
            .root
            .join(SNAPSHOTS_DIR)
            .join("devAAAAAAAAA")
            .join(format!("{}.{SNAPSHOT_EXTENSION}", sha256_hex(b"snapshot")));
        assert_eq!(fs::read(snapshot).unwrap(), b"snapshot");
        let second = copy_project(
            &source.root,
            "devAAAAAAAAA",
            b"snapshot",
            dir.path(),
            &manifest,
        )
        .unwrap();
        assert_eq!(second.manifest.name, "Contoso - Phishing (2)");
    }
}
