//! Custom fonts (stage AQ, ADR 0060): the fonts installed on this computer for the font menu,
//! and a family or a font file copied into the open project, each face as WOFF2. Reading and
//! writing fonts is `haoua-packager`'s; these commands find the files and store the copies.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use haoua_packager::font_file::{Face, FontError, faces};
use haoua_packager::font_library::{FontLibrary, font_folders, woff2_faces};
use haoua_store::{ImportedAsset, import_asset_bytes};
use serde::Serialize;
use tauri::State;
use tauri::ipc::{InvokeBody, Request, Response};

use crate::project::AppState;

/// This computer's fonts, read once and again as they change.
#[derive(Default)]
pub struct Fonts(Arc<Mutex<FontLibrary>>);

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledFont {
    pub family: String,
    pub faces: usize,
    /// The languages asked about whose letters the family can't all show.
    pub missing: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedFace {
    pub asset: ImportedAsset,
    pub style: String,
    pub weight: u16,
    /// A variable font's weights.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub weight_range: Option<[u16; 2]>,
    pub italic: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedFont {
    pub family: String,
    pub faces: Vec<ImportedFace>,
}

const NO_PROJECT: &str = "No project is open. Open or create one first.";

/// The words the editor shows when a WOFF file needs unpacking first: it does that itself.
const WOFF: &str = "woff";

fn font_message(error: FontError) -> String {
    match error {
        FontError::NeedsUnpacking => WOFF.into(),
        other => other.to_string(),
    }
}

/// Each face as WOFF2 in the project's assets, grouped by family in the order found.
fn store_faces(root: &Path, faces: Vec<Face>) -> Result<Vec<ImportedFont>, String> {
    let written = woff2_faces(&faces);
    let mut fonts: Vec<ImportedFont> = Vec::new();
    for (face, bytes) in faces.into_iter().zip(written) {
        let name = format!("{} {}.woff2", face.family, face.style)
            .replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "-");
        let asset = import_asset_bytes(root, &bytes, &name).map_err(|error| error.to_string())?;
        let imported = ImportedFace {
            asset,
            style: face.style,
            weight: face.weight,
            weight_range: face.weight_range.map(|(low, high)| [low, high]),
            italic: face.italic,
        };
        match fonts.iter_mut().find(|font| font.family == face.family) {
            Some(font) => font.faces.push(imported),
            None => fonts.push(ImportedFont {
                family: face.family,
                faces: vec![imported],
            }),
        }
    }
    Ok(fonts)
}

/// The families installed on this computer, by name, with the languages in `letters`
/// (language id to the letters its text needs) each can't show all of.
#[tauri::command]
pub async fn installed_fonts(
    fonts: State<'_, Fonts>,
    letters: BTreeMap<String, String>,
) -> Result<Vec<InstalledFont>, String> {
    let library = fonts.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut library = library.lock().map_err(|error| error.to_string())?;
        library.refresh(&font_folders());
        Ok(library
            .families(&letters)
            .into_iter()
            .map(|family| InstalledFont {
                family: family.family,
                faces: family.faces,
                missing: family.missing,
            })
            .collect())
    })
    .await
    .map_err(|error| error.to_string())?
}

/// Copies an installed family into the open project: every face, as WOFF2.
#[tauri::command]
pub async fn import_installed_font(
    state: State<'_, AppState>,
    fonts: State<'_, Fonts>,
    family: String,
) -> Result<ImportedFont, String> {
    let root = state.project_root().ok_or(NO_PROJECT)?;
    let library = fonts.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let faces = {
            let mut library = library.lock().map_err(|error| error.to_string())?;
            library.refresh(&font_folders());
            library.family_faces(&family).map_err(font_message)?
        };
        store_faces(&root, faces)?
            .into_iter()
            .next()
            .ok_or_else(|| FontError::NotAFont.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}

fn is_font_file(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| {
            ["ttf", "otf", "ttc", "otc", "woff", "woff2"]
                .contains(&ext.to_ascii_lowercase().as_str())
        })
}

/// Copies every family in a font file the author chose into the open project. A WOFF file is
/// refused with "woff": the editor unpacks it and sends its bytes to `import_font_bytes`.
#[tauri::command]
pub async fn import_font_file(
    state: State<'_, AppState>,
    path: String,
) -> Result<Vec<ImportedFont>, String> {
    let root = state.project_root().ok_or(NO_PROJECT)?;
    let path = PathBuf::from(path);
    if !is_font_file(&path) {
        return Err(FontError::NotAFont.to_string());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let bytes = std::fs::read(&path).map_err(|error| error.to_string())?;
        store_faces(&root, faces(&bytes).map_err(font_message)?)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// A font file's bytes, raw: a WOFF file, for the editor to unpack.
#[tauri::command]
pub fn read_font_file(path: String) -> Result<Response, String> {
    let path = PathBuf::from(path);
    if !is_font_file(&path) {
        return Err(FontError::NotAFont.to_string());
    }
    std::fs::read(&path)
        .map(Response::new)
        .map_err(|error| error.to_string())
}

/// Copies a font the editor holds (an unpacked WOFF file, as raw bytes) into the open project.
#[tauri::command]
pub async fn import_font_bytes(
    state: State<'_, AppState>,
    request: Request<'_>,
) -> Result<Vec<ImportedFont>, String> {
    let root = state.project_root().ok_or(NO_PROJECT)?;
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("The font was not sent as bytes.".into());
    };
    let bytes = bytes.clone();
    tauri::async_runtime::spawn_blocking(move || {
        store_faces(&root, faces(&bytes).map_err(font_message)?)
    })
    .await
    .map_err(|error| error.to_string())?
}
