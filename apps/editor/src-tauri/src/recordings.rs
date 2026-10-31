//! Voiceover recordings (stage N, ADR 0020): lists the audio files in the folder the author
//! chose in the open dialog. The editor matches them to the script by name, then imports
//! each with `import_asset`.

use std::path::Path;

use haoua_store::recordings::{RecordingFile, list_recordings as list};

#[tauri::command]
pub fn list_recordings(
    folder: String,
    extensions: Vec<String>,
) -> Result<Vec<RecordingFile>, String> {
    list(Path::new(&folder), &extensions).map_err(|error| error.to_string())
}
