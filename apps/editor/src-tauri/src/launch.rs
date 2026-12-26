//! Where projects go by default, and the project file Haoua was launched with (a double-click
//! on a `.haoua` or `.haouapkg` file in Explorer).

use std::ffi::OsString;
use std::fs;
use std::path::{Path, PathBuf};

use haoua_store::{MANIFEST_EXTENSION, PACKAGE_EXTENSION};
use tauri::{AppHandle, Emitter, Manager};

/// Event the window receives when a second launch asks to open a project file.
pub const OPEN_REQUESTED: &str = "open-requested";

/// Environment variable that points the projects folder somewhere else (tests, support).
pub const PROJECTS_DIR_VARIABLE: &str = "HAOUA_PROJECTS_DIR";

/// `Documents\Haoua Studio`, created if needed: where new projects and the sample go unless
/// the author picks another folder. `HAOUA_PROJECTS_DIR` replaces it, so checks of the real
/// app work in a throwaway folder and never touch the author's projects.
#[tauri::command]
pub fn projects_folder(app: AppHandle) -> Result<String, String> {
    let folder = match std::env::var_os(PROJECTS_DIR_VARIABLE) {
        Some(folder) if !folder.is_empty() => PathBuf::from(folder),
        _ => app
            .path()
            .document_dir()
            .map_err(|error| error.to_string())?
            .join("Haoua Studio"),
    };
    fs::create_dir_all(&folder).map_err(|error| {
        format!(
            "Haoua Studio could not create the folder {}. Choose another folder.\n\n({error})",
            folder.display()
        )
    })?;
    Ok(folder.display().to_string())
}

/// The project file this launch was asked to open, if any.
#[tauri::command]
pub fn launch_path() -> Option<String> {
    project_file_argument(std::env::args_os())
}

/// The WebView2 arguments wry passes when an app gives none: no "mini menu" and no SmartScreen
/// prompts (wry issue 535, tauri issue 1345), and sound that plays without a click.
const DEFAULT_BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection \
--autoplay-policy=no-user-gesture-required";

/// wry's arguments, then those in `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` when it is set.
fn browser_args(extra: Option<&str>) -> String {
    match extra.map(str::trim).filter(|extra| !extra.is_empty()) {
        Some(extra) => format!("{DEFAULT_BROWSER_ARGS} {extra}"),
        None => DEFAULT_BROWSER_ARGS.to_owned(),
    }
}

/// Opens the main window, as its config describes it. It is made here, not by Tauri, so that
/// `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` still reaches WebView2: newer runtimes (159) ignore
/// the variable when the app passes arguments of its own, which wry always does, and the
/// real-app tests open the DevTools port through it (`playwright.app.config.ts`).
pub fn open_main_window(app: &tauri::App) -> tauri::Result<()> {
    let Some(config) = app
        .config()
        .app
        .windows
        .iter()
        .find(|window| window.label == "main")
        .cloned()
    else {
        return Ok(());
    };
    let extra = std::env::var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS").ok();
    tauri::WebviewWindowBuilder::from_config(app.handle(), &config)?
        .additional_browser_args(&browser_args(extra.as_deref()))
        .build()?;
    Ok(())
}

/// Called when Haoua is launched again with this window's profile (`one_copy`): the window
/// comes to the front, and opens the file the launch named, if any.
pub fn open_in_running_window(app: &AppHandle, file: &str) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
    if !file.is_empty() {
        let _ = app.emit(OPEN_REQUESTED, file);
    }
}

/// The first argument after the program name that names a `.haoua` or `.haouapkg` file.
fn project_file_argument(args: impl IntoIterator<Item = OsString>) -> Option<String> {
    args.into_iter()
        .skip(1)
        .map(PathBuf::from)
        .find_map(|path| is_project_file(&path).then(|| path.display().to_string()))
}

fn is_project_file(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| {
            ext.eq_ignore_ascii_case(MANIFEST_EXTENSION)
                || ext.eq_ignore_ascii_case(PACKAGE_EXTENSION)
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_wrys_browser_arguments_and_adds_the_test_harnesss() {
        assert_eq!(browser_args(None), DEFAULT_BROWSER_ARGS);
        assert_eq!(browser_args(Some("  ")), DEFAULT_BROWSER_ARGS);
        let with_port = browser_args(Some("--remote-debugging-port=9223"));
        assert!(
            with_port
                .starts_with("--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection ")
        );
        assert!(with_port.contains(" --autoplay-policy=no-user-gesture-required "));
        assert!(with_port.ends_with(" --remote-debugging-port=9223"));
    }

    fn args(values: &[&str]) -> Vec<OsString> {
        values.iter().map(OsString::from).collect()
    }

    #[test]
    fn finds_the_project_file_explorer_passed() {
        assert_eq!(
            project_file_argument(args(&["haoua.exe", "C:/Courses/Phishing/Phishing.haoua"])),
            Some("C:/Courses/Phishing/Phishing.haoua".into())
        );
        assert_eq!(
            project_file_argument(args(&["haoua.exe", "--flag", "D:/Backup/دورة.HAOUAPKG"])),
            Some("D:/Backup/دورة.HAOUAPKG".into())
        );
    }

    #[test]
    fn ignores_the_program_and_other_files() {
        assert_eq!(project_file_argument(args(&["C:/x/y.haoua"])), None);
        assert_eq!(
            project_file_argument(args(&["haoua.exe", "notes.txt"])),
            None
        );
        assert_eq!(project_file_argument(args(&["haoua.exe"])), None);
    }
}
