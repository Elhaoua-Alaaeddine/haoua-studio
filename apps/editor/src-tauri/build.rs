/// Every command the front end can invoke. Tauri generates `allow-<command>` and
/// `deny-<command>` permissions for each; permissions/default.toml grants the ones the
/// editor window needs. A command missing from that grant is refused at runtime.
const COMMANDS: &[&str] = &[];

fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)),
    )
    .expect("failed to run the Tauri build script");
}
