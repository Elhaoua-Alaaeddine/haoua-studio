//! Commands for the open project. Thin on purpose: the work, and its tests, live in
//! `haoua-store`. Every command is granted by name in permissions/default.toml (ADR 0002).

use std::path::PathBuf;
use std::sync::Mutex;
use std::time::SystemTime;

use haoua_store::{
    CompactionReport, DEFAULT_ROTATE_BYTES, ImportedAsset, LogWriter, ProjectManifest, compact,
    create_project as store_create, ensure_device_id, export_package as store_export,
    import_asset as store_import, import_package as store_import_package,
    open_project as store_open, read_project as store_read,
};
use serde::Serialize;
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Manager, State};

use crate::frames::encode_project_contents;

/// What the editor has open on this device. One project per window, one writer per project.
#[derive(Default)]
pub struct AppState {
    device_id: Mutex<Option<String>>,
    project: Mutex<Option<OpenProject>>,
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
    let dir = app.path().app_data_dir().map_err(message)?;
    let id = ensure_device_id(&dir, &candidate, &created_at).map_err(message)?;
    *state.device_id.lock().map_err(message)? = Some(id.clone());
    Ok(id)
}

#[tauri::command]
pub fn create_project(
    state: State<'_, AppState>,
    parent: String,
    name: String,
    project_id: String,
    schema_version: u32,
    created_at: String,
    session_id: String,
) -> CommandResult<ProjectInfo> {
    let manifest = ProjectManifest::new(&project_id, &name, schema_version, &created_at);
    let opened = store_create(&PathBuf::from(parent), &manifest).map_err(message)?;
    remember(&state, opened, session_id)
}

#[tauri::command]
pub fn open_project(
    state: State<'_, AppState>,
    manifest_path: String,
    session_id: String,
) -> CommandResult<ProjectInfo> {
    let opened = store_open(&PathBuf::from(manifest_path)).map_err(message)?;
    remember(&state, opened, session_id)
}

fn remember(
    state: &State<'_, AppState>,
    opened: haoua_store::OpenedProject,
    session_id: String,
) -> CommandResult<ProjectInfo> {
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

/// Unpacks a .haouapkg into a new project folder in `parent` and opens it.
#[tauri::command]
pub fn import_package(
    state: State<'_, AppState>,
    package: String,
    parent: String,
    session_id: String,
) -> CommandResult<ProjectInfo> {
    let opened =
        store_import_package(&PathBuf::from(package), &PathBuf::from(parent)).map_err(message)?;
    remember(&state, opened, session_id)
}

#[tauri::command]
pub fn close_project(state: State<'_, AppState>) -> CommandResult<()> {
    *state.project.lock().map_err(message)? = None;
    Ok(())
}
