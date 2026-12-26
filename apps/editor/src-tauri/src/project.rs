//! Commands for the open project. Thin on purpose: the work, and its tests, live in
//! `haoua-store`. Every command is granted by name in permissions/default.toml (ADR 0002).

use std::path::PathBuf;
use std::sync::Mutex;
use std::time::SystemTime;

use haoua_store::manifest::ASSETS_DIR;
use haoua_store::{
    CompactionReport, DEFAULT_ROTATE_BYTES, FreeName, ImportedAsset, LogWriter, ProjectManifest,
    compact, copy_project as store_copy, create_project as store_create, ensure_device_id,
    export_package as store_export, find_manifest, free_project_name as store_free_name,
    import_asset as store_import, import_asset_bytes as store_import_bytes,
    import_package as store_import_package, open_project as store_open,
    read_asset as store_read_asset, read_project as store_read,
    set_schema_version as store_set_schema_version,
};
use serde::{Deserialize, Serialize};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Manager, State};

use crate::frames::encode_project_contents;
use crate::one_copy;

/// What the editor has open on this device. One project per window, one writer per project.
#[derive(Default)]
pub struct AppState {
    device_id: Mutex<Option<String>>,
    project: Mutex<Option<OpenProject>>,
}

impl AppState {
    /// The open project's folder, if any: the preview serves its pictures (ADR 0010).
    pub fn project_root(&self) -> Option<PathBuf> {
        let project = self.project.lock().ok()?;
        project.as_ref().map(|open| open.root.clone())
    }
}

struct OpenProject {
    root: PathBuf,
    session_id: String,
    /// Opened on the first save, so merely looking at a project writes nothing.
    writer: Option<LogWriter>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectInfo {
    root: String,
    manifest_path: String,
    manifest: ProjectManifest,
}

type CommandResult<T> = Result<T, String>;

fn message(error: impl std::fmt::Display) -> String {
    error.to_string()
}

const NO_PROJECT: &str = "No project is open. Open or create one first.";
const NO_DEVICE: &str = "Haoua Studio has not finished starting. Try again in a moment.";

/// This installation's device ID; `candidate` (from the editor) is stored the first time.
#[tauri::command]
pub fn device_id(
    app: AppHandle,
    state: State<'_, AppState>,
    candidate: String,
    created_at: String,
) -> CommandResult<String> {
    let dir = one_copy::profile_data_dir(app.path().app_data_dir().map_err(message)?);
    let id = ensure_device_id(&dir, &candidate, &created_at).map_err(message)?;
    *state.device_id.lock().map_err(message)? = Some(id.clone());
    Ok(id)
}

/// What the editor decides about a new project; the store writes it into the manifest.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewProject {
    name: String,
    project_id: String,
    schema_version: u32,
    created_at: String,
}

#[tauri::command]
pub fn create_project(
    app: AppHandle,
    state: State<'_, AppState>,
    parent: String,
    project: NewProject,
    session_id: String,
) -> CommandResult<ProjectInfo> {
    let manifest = ProjectManifest::new(
        &project.project_id,
        &project.name,
        project.schema_version,
        &project.created_at,
    );
    let opened = store_create(&PathBuf::from(parent), &manifest).map_err(message)?;
    remember(&app, &state, opened, session_id)
}

/// Stage AJ: whether New project's name is free in the folder, and the first free one if not.
#[tauri::command]
pub fn free_project_name(parent: String, name: String) -> FreeName {
    store_free_name(&PathBuf::from(parent), &name)
}

#[tauri::command]
pub fn open_project(
    app: AppHandle,
    state: State<'_, AppState>,
    manifest_path: String,
    session_id: String,
) -> CommandResult<ProjectInfo> {
    let opened = store_open(&PathBuf::from(manifest_path)).map_err(message)?;
    remember(&app, &state, opened, session_id)
}

fn remember(
    app: &AppHandle,
    state: &State<'_, AppState>,
    opened: haoua_store::OpenedProject,
    session_id: String,
) -> CommandResult<ProjectInfo> {
    // The webview may load this project's pictures through the asset protocol, and nothing
    // else on disk (ADR 0002).
    app.asset_protocol_scope()
        .allow_directory(opened.root.join(ASSETS_DIR), false)
        .map_err(message)?;
    let info = ProjectInfo {
        root: opened.root.display().to_string(),
        manifest_path: opened.manifest_path.display().to_string(),
        manifest: opened.manifest,
    };
    *state.project.lock().map_err(message)? = Some(OpenProject {
        root: opened.root,
        session_id,
        writer: None,
    });
    Ok(info)
}

/// Every device's snapshots and update records, as one binary reply (see frames.rs).
#[tauri::command]
pub fn read_project(state: State<'_, AppState>) -> CommandResult<Response> {
    let project = state.project.lock().map_err(message)?;
    let project = project.as_ref().ok_or(NO_PROJECT)?;
    let contents = store_read(&project.root).map_err(message)?;
    Ok(Response::new(encode_project_contents(&contents)))
}

/// Appends one update, sent as raw bytes, to this device's log for this session.
#[tauri::command]
pub fn append_update(state: State<'_, AppState>, request: Request<'_>) -> CommandResult<()> {
    let InvokeBody::Raw(update) = request.body() else {
        return Err("The update was not sent as bytes.".into());
    };
    let device_id = state
        .device_id
        .lock()
        .map_err(message)?
        .clone()
        .ok_or(NO_DEVICE)?;
    let mut project = state.project.lock().map_err(message)?;
    let project = project.as_mut().ok_or(NO_PROJECT)?;
    if project.writer.is_none() {
        project.writer = Some(
            LogWriter::open(
                &project.root,
                &device_id,
                &project.session_id,
                DEFAULT_ROTATE_BYTES,
            )
            .map_err(message)?,
        );
    }
    if let Some(writer) = project.writer.as_mut() {
        writer.append(update).map_err(message)?;
    }
    Ok(())
}

/// Records the open project's schema version in its `.haoua` manifest after the editor
/// migrated the course (ADR 0004): the manifest's only rewrite.
#[tauri::command]
pub fn set_schema_version(state: State<'_, AppState>, schema_version: u32) -> CommandResult<()> {
    let project = state.project.lock().map_err(message)?;
    let project = project.as_ref().ok_or(NO_PROJECT)?;
    let manifest = find_manifest(&project.root).map_err(message)?;
    store_set_schema_version(&manifest, schema_version).map_err(message)?;
    Ok(())
}

/// Saves a snapshot of the whole course (raw bytes) and retires this device's older logs.
#[tauri::command]
pub fn compact_project(
    state: State<'_, AppState>,
    request: Request<'_>,
) -> CommandResult<CompactionReport> {
    let InvokeBody::Raw(snapshot) = request.body() else {
        return Err("The snapshot was not sent as bytes.".into());
    };
    let device_id = state
        .device_id
        .lock()
        .map_err(message)?
        .clone()
        .ok_or(NO_DEVICE)?;
    let project = state.project.lock().map_err(message)?;
    let project = project.as_ref().ok_or(NO_PROJECT)?;
    // The log this session is still writing is not covered by the snapshot's retirement.
    let keep: Vec<String> = project
        .writer
        .iter()
        .map(LogWriter::current_file_name)
        .collect();
    compact(
        &project.root,
        &device_id,
        snapshot,
        &keep,
        SystemTime::now(),
    )
    .map_err(message)
}

/// Copies a picture the author picked (or dropped from Explorer) into the project's assets.
#[tauri::command]
pub fn import_asset(state: State<'_, AppState>, source: String) -> CommandResult<ImportedAsset> {
    let project = state.project.lock().map_err(message)?;
    let project = project.as_ref().ok_or(NO_PROJECT)?;
    store_import(&project.root, &PathBuf::from(source)).map_err(message)
}

/// Stores picture bytes the editor already holds (a paste, the first-launch sample's picture).
/// The bytes are the raw body; the file name comes percent-encoded in the `x-file-name` header.
#[tauri::command]
pub fn import_asset_bytes(
    state: State<'_, AppState>,
    request: Request<'_>,
) -> CommandResult<ImportedAsset> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("The picture was not sent as bytes.".into());
    };
    let name = request
        .headers()
        .get("x-file-name")
        .and_then(|value| value.to_str().ok())
        .and_then(percent_decode)
        .ok_or("The picture's file name is missing.")?;
    let project = state.project.lock().map_err(message)?;
    let project = project.as_ref().ok_or(NO_PROJECT)?;
    store_import_bytes(&project.root, bytes, &name).map_err(message)
}

/// One of the open project's assets, as raw bytes (stage W: copied to another project).
#[tauri::command]
pub fn read_asset(state: State<'_, AppState>, key: String) -> CommandResult<Response> {
    let project = state.project.lock().map_err(message)?;
    let project = project.as_ref().ok_or(NO_PROJECT)?;
    let bytes = store_read_asset(&project.root, &key).map_err(message)?;
    Ok(Response::new(bytes))
}

/// Decodes `encodeURIComponent` output. None for malformed input or invalid UTF-8.
fn percent_decode(value: &str) -> Option<String> {
    let bytes = value.as_bytes();
    let mut decoded = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'%' {
            let hex = std::str::from_utf8(bytes.get(index + 1..index + 3)?).ok()?;
            decoded.push(u8::from_str_radix(hex, 16).ok()?);
            index += 3;
        } else {
            decoded.push(bytes[index]);
            index += 1;
        }
    }
    String::from_utf8(decoded).ok()
}

/// Writes the open project as one .haouapkg: manifest, the snapshot compaction just wrote,
/// and the assets.
#[tauri::command]
pub fn export_package(
    state: State<'_, AppState>,
    output: String,
    snapshot: String,
) -> CommandResult<usize> {
    let device_id = state
        .device_id
        .lock()
        .map_err(message)?
        .clone()
        .ok_or(NO_DEVICE)?;
    let project = state.project.lock().map_err(message)?;
    let project = project.as_ref().ok_or(NO_PROJECT)?;
    store_export(&project.root, &device_id, &snapshot, &PathBuf::from(output)).map_err(message)
}

/// "Make a copy for a client" (stage J2): a new project from the open one, with a new ID, the
/// course as sent (raw bytes, a snapshot) and every asset; then it is the open project. The
/// rest comes percent-encoded in headers: `x-parent`, `x-name`, `x-project-id`,
/// `x-schema-version`, `x-created-at` and `x-session-id`.
#[tauri::command]
pub fn copy_project(
    app: AppHandle,
    state: State<'_, AppState>,
    request: Request<'_>,
) -> CommandResult<ProjectInfo> {
    let InvokeBody::Raw(snapshot) = request.body() else {
        return Err("The course was not sent as bytes.".into());
    };
    let header = |name: &str| {
        request
            .headers()
            .get(name)
            .and_then(|value| value.to_str().ok())
            .and_then(percent_decode)
            .ok_or_else(|| format!("The copy's {name} is missing."))
    };
    let device_id = state
        .device_id
        .lock()
        .map_err(message)?
        .clone()
        .ok_or(NO_DEVICE)?;
    let root = state.project_root().ok_or(NO_PROJECT)?;
    let schema_version = header("x-schema-version")?
        .parse::<u32>()
        .map_err(|_| "The copy's schema version is not a number.".to_string())?;
    let manifest = ProjectManifest::new(
        &header("x-project-id")?,
        &header("x-name")?,
        schema_version,
        &header("x-created-at")?,
    );
    let opened = store_copy(
        &root,
        &device_id,
        snapshot,
        &PathBuf::from(header("x-parent")?),
        &manifest,
    )
    .map_err(message)?;
    remember(&app, &state, opened, header("x-session-id")?)
}

/// Unpacks a .haouapkg into a new project folder in `parent` and opens it.
#[tauri::command]
pub fn import_package(
    app: AppHandle,
    state: State<'_, AppState>,
    package: String,
    parent: String,
    session_id: String,
) -> CommandResult<ProjectInfo> {
    let opened =
        store_import_package(&PathBuf::from(package), &PathBuf::from(parent)).map_err(message)?;
    remember(&app, &state, opened, session_id)
}

#[tauri::command]
pub fn close_project(state: State<'_, AppState>) -> CommandResult<()> {
    *state.project.lock().map_err(message)? = None;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::percent_decode;

    #[test]
    fn decodes_file_names_sent_with_encode_uri_component() {
        assert_eq!(
            percent_decode("email-mockup.svg").as_deref(),
            Some("email-mockup.svg")
        );
        assert_eq!(
            percent_decode("Pasted%20picture.png").as_deref(),
            Some("Pasted picture.png")
        );
        assert_eq!(
            percent_decode("%D8%B5%D9%88%D8%B1%D8%A9.png").as_deref(),
            Some("صورة.png")
        );
    }

    #[test]
    fn refuses_malformed_names() {
        assert_eq!(percent_decode("bad%2"), None);
        assert_eq!(percent_decode("bad%zz.png"), None);
        assert_eq!(percent_decode("%FF.png"), None);
    }
}
