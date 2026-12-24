//! Client profiles (stage J2, ADR 0035): these commands only list, save and read
//! `.haouakit` files with `haoua-store`, and copy a profile's logos into the open project;
//! what a profile means is the editor's. Folders and files come from the open and save
//! dialogs, or the shared folder the author chose.

use std::path::Path;

use haoua_store::manifest::ASSETS_DIR;
use haoua_store::{
    FontSource, KitFont, KitListing, KitLogo, LogoSource, ProfilesFolder, import_kit_fonts,
    import_kit_logos, list_kits, profiles_folder, read_kit_logo, save_kit_with_fonts,
};
use serde_json::Value;
use tauri::State;
use tauri::ipc::Response;

use crate::project::AppState;

fn message(error: impl std::fmt::Display) -> String {
    error.to_string()
}

/// The profiles folder to use for `folder`, renaming "Brand kits" to "Client profiles" (ADR
/// 0035).
#[tauri::command]
pub fn client_profiles_folder(folder: String) -> ProfilesFolder {
    profiles_folder(Path::new(&folder))
}

#[tauri::command]
pub fn list_client_profiles(folder: String) -> Result<KitListing, String> {
    list_kits(Path::new(&folder)).map_err(message)
}

#[tauri::command]
pub fn save_client_profile(
    state: State<'_, AppState>,
    folder: String,
    replacing: Option<String>,
    file_name: String,
    kit: Value,
    logos: Vec<LogoSource>,
    // Stage AQ: the brand fonts' faces, by their file name under fonts/.
    fonts: Option<Vec<FontSource>>,
) -> Result<String, String> {
    // "New from this course" takes logos from the open project's assets.
    let assets = state.project_root().map(|root| root.join(ASSETS_DIR));
    save_kit_with_fonts(
        Path::new(&folder),
        replacing.as_deref().map(Path::new),
        assets.as_deref(),
        &file_name,
        &kit,
        &logos,
        &fonts.unwrap_or_default(),
    )
    .map_err(message)
}

/// A logo's bytes, raw, for previews.
#[tauri::command]
pub fn client_profile_logo(path: String, entry: String) -> Result<Response, String> {
    read_kit_logo(Path::new(&path), &entry)
        .map(Response::new)
        .map_err(message)
}

/// Copies the profile's logos into the open project's assets.
#[tauri::command]
pub fn import_client_profile_logos(
    state: State<'_, AppState>,
    path: String,
) -> Result<Vec<KitLogo>, String> {
    let root = state
        .project_root()
        .ok_or("No project is open. Open or create one first.")?;
    import_kit_logos(&root, Path::new(&path)).map_err(message)
}

/// Copies the profile's brand fonts into the open project's assets (stage AQ).
#[tauri::command]
pub fn import_client_profile_fonts(
    state: State<'_, AppState>,
    path: String,
) -> Result<Vec<KitFont>, String> {
    let root = state
        .project_root()
        .ok_or("No project is open. Open or create one first.")?;
    import_kit_fonts(&root, Path::new(&path)).map_err(message)
}
