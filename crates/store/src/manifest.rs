//! The project folder and its `<Name>.haoua` manifest, the file authors double-click.

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::MANIFEST_EXTENSION;
use crate::error::{Result, StoreError};
use crate::fs_util::{is_valid_file_name, write_atomic};

pub const PROJECT_FORMAT: &str = "haoua-project";
/// Version of the folder layout itself (not of the course document inside it).
pub const PROJECT_FORMAT_VERSION: u32 = 1;

pub const UPDATES_DIR: &str = "updates";
pub const SNAPSHOTS_DIR: &str = "snapshots";
pub const ASSETS_DIR: &str = "assets";

/// Written when the project is created and when a migration changes the schema version,
/// never on ordinary saves: so it never has two writers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectManifest {
    pub format: String,
    pub format_version: u32,
    pub project_id: String,
    pub name: String,
    pub schema_version: u32,
    /// ISO 8601, from the editor.
    pub created_at: String,
    pub created_with: String,
    /// ADR 0061: fields a newer Haoua wrote, kept when this version writes the file again.
    #[serde(flatten)]
    pub extra: serde_json::Map<String, serde_json::Value>,
}

impl ProjectManifest {
    pub fn new(project_id: &str, name: &str, schema_version: u32, created_at: &str) -> Self {
        Self {
            format: PROJECT_FORMAT.into(),
            format_version: PROJECT_FORMAT_VERSION,
            project_id: project_id.into(),
            name: name.into(),
            schema_version,
            created_at: created_at.into(),
            created_with: concat!("Haoua Studio ", env!("CARGO_PKG_VERSION")).into(),
            extra: Default::default(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenedProject {
    /// The project folder.
    pub root: PathBuf,
    pub manifest_path: PathBuf,
    pub manifest: ProjectManifest,
}

/// Creates `<parent>/<name>/` with its manifest and empty `updates`, `snapshots` and `assets`.
/// Stage AJ (ADR 0050): `name` when `parent` has nothing by that name, else the first free
/// `name 2`, `name 3`, …, so New project can offer it instead of leaving the author to invent
/// one. Also says whether `name` itself is a project there, which New project offers to open.
pub fn free_project_name(parent: &Path, name: &str) -> FreeName {
    let name = name.trim();
    let taken = |candidate: &str| parent.join(candidate).exists();
    let manifest = parent
        .join(name)
        .join(format!("{name}.{MANIFEST_EXTENSION}"));
    let mut free = name.to_owned();
    let mut number = 2;
    while taken(&free) {
        free = format!("{name} {number}");
        number += 1;
    }
    FreeName {
        free,
        existing: manifest
            .is_file()
            .then(|| manifest.to_string_lossy().into_owned()),
    }
}

/// What New project learns about a name (stage AJ).
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FreeName {
    /// The name, or the first free `name 2`, `name 3`, ….
    pub free: String,
    /// The project of that name in the folder, by its `.haoua` file, when there is one.
    pub existing: Option<String>,
}

pub fn create_project(parent: &Path, manifest: &ProjectManifest) -> Result<OpenedProject> {
    let name = manifest.name.trim();
    if !is_valid_file_name(name) {
        return Err(StoreError::InvalidName(manifest.name.clone()));
    }
    let root = parent.join(name);
    if root.exists() {
        return Err(StoreError::AlreadyExists(name.to_owned()));
    }
    for dir in [UPDATES_DIR, SNAPSHOTS_DIR, ASSETS_DIR] {
        let path = root.join(dir);
        fs::create_dir_all(&path).map_err(|error| StoreError::io("create", &path, error))?;
    }
    let manifest_path = root.join(format!("{name}.{MANIFEST_EXTENSION}"));
    write_manifest(&manifest_path, manifest)?;
    Ok(OpenedProject {
        root,
        manifest_path,
        manifest: manifest.clone(),
    })
}

/// Opens a project from its manifest. Restores missing subfolders: some copy and sync tools
/// drop empty folders.
pub fn open_project(manifest_path: &Path) -> Result<OpenedProject> {
    let manifest = read_manifest(manifest_path)?;
    let root = manifest_path
        .parent()
        .ok_or_else(|| StoreError::NotAProject(manifest_path.display().to_string()))?
        .to_path_buf();
    for dir in [UPDATES_DIR, SNAPSHOTS_DIR, ASSETS_DIR] {
        let path = root.join(dir);
        fs::create_dir_all(&path).map_err(|error| StoreError::io("create", &path, error))?;
    }
    Ok(OpenedProject {
        root,
        manifest_path: manifest_path.to_path_buf(),
        manifest,
    })
}

pub fn read_manifest(path: &Path) -> Result<ProjectManifest> {
    let text = fs::read_to_string(path).map_err(|error| StoreError::io("open", path, error))?;
    let manifest: ProjectManifest = serde_json::from_str(&text)
        .map_err(|_| StoreError::NotAProject(path.display().to_string()))?;
    if manifest.format != PROJECT_FORMAT {
        return Err(StoreError::NotAProject(path.display().to_string()));
    }
    if manifest.format_version > PROJECT_FORMAT_VERSION {
        return Err(StoreError::NewerFormat);
    }
    Ok(manifest)
}

/// Records a new schema version after a migration: the manifest's only rewrite.
pub fn set_schema_version(path: &Path, schema_version: u32) -> Result<ProjectManifest> {
    let mut manifest = read_manifest(path)?;
    if manifest.schema_version != schema_version {
        manifest.schema_version = schema_version;
        write_manifest(path, &manifest)?;
    }
    Ok(manifest)
}

/// The project's manifest file: the one `.haoua` file in its folder.
pub fn find_manifest(root: &Path) -> Result<PathBuf> {
    let entries = fs::read_dir(root).map_err(|error| StoreError::io("open", root, error))?;
    entries
        .filter_map(|entry| entry.ok().map(|entry| entry.path()))
        .find(|path| {
            path.is_file()
                && path.extension().and_then(|ext| ext.to_str()) == Some(MANIFEST_EXTENSION)
        })
        .ok_or_else(|| StoreError::NotAProject(root.display().to_string()))
}

fn write_manifest(path: &Path, manifest: &ProjectManifest) -> Result<()> {
    let mut json = serde_json::to_string_pretty(manifest)
        .map_err(|error| StoreError::io("save", path, error))?;
    json.push('\n');
    write_atomic(path, json.as_bytes())
}
