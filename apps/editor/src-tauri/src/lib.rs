//! Haoua Studio desktop shell. Keeps to command wiring; project IO lives in `haoua-store`
//! and packaging in `haoua-packager`.

mod ai;
mod captions;
mod diagnostics;
mod fonts;
mod frames;
mod launch;
mod media;
mod outline;
mod preview;
mod profiles;
mod project;
mod publish;
mod recordings;
mod script;
mod translation;
mod updates;

use tauri::{Manager, Runtime, Url, plugin::TauriPlugin};

pub fn run() {
    // Started by an AI app as its MCP server (stage P): no window, no single-instance check.
    if ai::started_for_mcp() {
        ai::run_mcp();
        return;
    }
    tauri::Builder::default()
        // Registered first: a second launch (for example double-clicking a .haoua file)
        // focuses the running window, so one device never has two writers.
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            launch::forward_to_running_window(app, argv);
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(navigation_guard())
        // The preview's own origin (ADR 0010), answered off the main thread: pictures can be big.
        .register_asynchronous_uri_scheme_protocol(
            preview::SCHEME,
            |context, request, responder| {
                let app = context.app_handle().clone();
                std::thread::spawn(move || responder.respond(preview::handle(&app, &request)));
            },
        )
        .manage(project::AppState::default())
        .manage(media::MediaJobs::default())
        .manage(ai::Assistants::default())
        .manage(fonts::Fonts::default())
        .setup(|app| {
            launch::open_main_window(app)?;
            diagnostics::start(app.handle());
            // AI apps reach this window only while the author has the setting on (ADR 0037).
            ai::start_if_enabled(app.handle());
            // Updates are on only when the config names where they come from (ADR 0028).
            let enabled = updates::configured(app.config().plugins.0.get("updater"));
            if enabled {
                app.handle()
                    .plugin(tauri_plugin_updater::Builder::new().build())?;
            }
            app.manage(updates::Updates { enabled });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            project::device_id,
            project::create_project,
            project::free_project_name,
            project::open_project,
            project::read_project,
            project::append_update,
            project::compact_project,
            project::set_schema_version,
            project::import_asset,
            project::import_asset_bytes,
            project::read_asset,
            project::export_package,
            project::import_package,
            project::copy_project,
            project::close_project,
            launch::projects_folder,
            launch::launch_path,
            publish::publish_package,
            translation::export_translation_table,
            translation::import_translation_table,
            script::read_script,
            script::save_script_template,
            profiles::client_profiles_folder,
            profiles::list_client_profiles,
            profiles::save_client_profile,
            profiles::client_profile_logo,
            profiles::import_client_profile_logos,
            fonts::installed_fonts,
            fonts::import_installed_font,
            fonts::import_font_file,
            fonts::read_font_file,
            fonts::import_font_bytes,
            profiles::import_client_profile_fonts,
            recordings::list_recordings,
            outline::save_text_file,
            outline::read_outline_file,
            captions::read_caption_file,
            media::convert_media,
            media::find_pauses,
            media::cancel_media,
            media::media_encoders_available,
            updates::update_status,
            updates::check_for_update,
            updates::install_update,
            ai::ai_settings,
            ai::ai_set_enabled,
            ai::ai_decide,
            ai::ai_remove,
            ai::ai_ready,
            ai::ai_respond,
            ai::ai_setup_text,
            ai::ai_set_up,
            diagnostics::log_problem,
            diagnostics::diagnostics,
        ])
        .run(tauri::generate_context!())
        .expect("Haoua Studio could not start its window");
}

/// Keeps the editor window on the app's own pages: a link in course content or a dropped
/// file can never navigate the window, and its access to app commands, somewhere else.
fn navigation_guard<R: Runtime>() -> TauriPlugin<R> {
    tauri::plugin::Builder::new("navigation-guard")
        .on_navigation(|_webview, url| is_app_url(url, cfg!(debug_assertions)))
        .build()
}

/// The production build is served from `http://tauri.localhost` on Windows; the dev build
/// from the Vite server on port 1420 (see tauri.conf.json).
fn is_app_url(url: &Url, dev: bool) -> bool {
    match (url.scheme(), url.host_str(), url.port()) {
        ("tauri", Some("localhost"), None) => true,
        ("http" | "https", Some("tauri.localhost"), None) => true,
        ("http", Some("localhost"), Some(1420)) => dev,
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn url(value: &str) -> Url {
        Url::parse(value).expect("valid URL")
    }

    #[test]
    fn allows_the_app_pages() {
        assert!(is_app_url(&url("http://tauri.localhost/index.html"), false));
        assert!(is_app_url(&url("tauri://localhost/"), false));
        assert!(is_app_url(&url("http://localhost:1420/"), true));
    }

    #[test]
    fn blocks_the_dev_server_in_release_builds() {
        assert!(!is_app_url(&url("http://localhost:1420/"), false));
    }

    #[test]
    fn blocks_everything_else() {
        for value in [
            "https://example.com/",
            "http://localhost:3000/",
            "http://tauri.localhost.example.com/",
            "file:///C:/Windows/win.ini",
            "javascript:alert(1)",
        ] {
            assert!(!is_app_url(&url(value), true), "{value}");
        }
    }
}
