/// Every command the front end can invoke. Tauri generates `allow-<command>` and
/// `deny-<command>` permissions for each; permissions/default.toml grants the ones the
/// editor window needs. A command missing from that grant is refused at runtime.
const COMMANDS: &[&str] = &[
    "device_id",
    "create_project",
    "free_project_name",
    "open_project",
    "read_project",
    "append_update",
    "compact_project",
    "set_schema_version",
    "import_asset",
    "import_asset_bytes",
    "read_asset",
    "export_package",
    "import_package",
    "close_project",
    "projects_folder",
    "launch_path",
    "publish_package",
    "export_translation_table",
    "import_translation_table",
    "read_script",
    "save_script_template",
    "copy_project",
    "client_profiles_folder",
    "list_client_profiles",
    "save_client_profile",
    "client_profile_logo",
    "import_client_profile_logos",
    "list_recordings",
    "save_text_file",
    "read_outline_file",
    "read_caption_file",
    "convert_media",
    "find_pauses",
    "cancel_media",
    "media_encoders_available",
    "update_status",
    "check_for_update",
    "install_update",
    "ai_settings",
    "ai_set_enabled",
    "ai_decide",
    "ai_remove",
    "ai_ready",
    "ai_respond",
    "ai_setup_text",
    "ai_set_up",
    "log_problem",
    "diagnostics",
];

fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)),
    )
    .expect("failed to run the Tauri build script");
}
