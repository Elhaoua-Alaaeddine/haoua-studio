//! Haoua Studio desktop shell. Keeps to command wiring; project IO lives in `haoua-store`
//! and packaging in `haoua-packager`.

use tauri::Manager;

pub fn run() {
    tauri::Builder::default()
        // Registered first: a second launch (for example double-clicking a .haoua file)
        // focuses the running window, so one device never has two writers.
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .run(tauri::generate_context!())
        .expect("Haoua Studio could not start its window");
}
