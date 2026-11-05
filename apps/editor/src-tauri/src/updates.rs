//! Updates (rollout preparation, ADR 0028). `tauri-plugin-updater` is registered only when
//! tauri.conf.json's `plugins.updater` names an https endpoint and a public key. The first
//! release has neither, so its updates are off; switching them on is a config change and a
//! signing key at build time (`docs/guides/updates.md`), with no change to the code.

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, State};
use tauri_plugin_updater::UpdaterExt;

/// Whether this build checks for updates, decided once at startup.
pub struct Updates {
    pub enabled: bool,
}

/// True when the updater's config has a public key and at least one https endpoint.
pub fn configured(config: Option<&Value>) -> bool {
    let Some(updater) = config else {
        return false;
    };
    let key = updater
        .get("pubkey")
        .and_then(Value::as_str)
        .is_some_and(|key| !key.trim().is_empty());
    let endpoint = updater
        .get("endpoints")
        .and_then(Value::as_array)
        .is_some_and(|all| {
            all.iter()
                .filter_map(Value::as_str)
                .any(|url| url.starts_with("https://"))
        });
    key && endpoint
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateStatus {
    enabled: bool,
    version: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AvailableUpdate {
    version: String,
    notes: Option<String>,
}

const OFF: &str = "Updates are off in this version of Haoua Studio. Ask whoever gave you Haoua Studio for the newest installer.";

/// This build's version, and whether it checks for updates.
#[tauri::command]
pub fn update_status(app: AppHandle, updates: State<'_, Updates>) -> UpdateStatus {
    UpdateStatus {
        enabled: updates.enabled,
        version: app.package_info().version.to_string(),
    }
}

/// A newer version, if the update address has one.
#[tauri::command]
pub async fn check_for_update(
    app: AppHandle,
    updates: State<'_, Updates>,
) -> Result<Option<AvailableUpdate>, String> {
    if !updates.enabled {
        return Err(OFF.into());
    }
    let update = app.updater().map_err(plain)?.check().await.map_err(plain)?;
    Ok(update.map(|update| AvailableUpdate {
        version: update.version,
        notes: update.body,
    }))
}

/// Downloads the newer version, checks its signature, and runs its installer, which closes
/// Haoua Studio and opens the new version.
#[tauri::command]
pub async fn install_update(app: AppHandle, updates: State<'_, Updates>) -> Result<(), String> {
    if !updates.enabled {
        return Err(OFF.into());
    }
    let update = app
        .updater()
        .map_err(plain)?
        .check()
        .await
        .map_err(plain)?
        .ok_or("Haoua Studio is up to date.")?;
    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(plain)?;
    app.restart();
}

fn plain(error: impl std::fmt::Display) -> String {
    format!(
        "Haoua Studio could not check for updates. Check the internet connection, then try again. ({error})"
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn off_without_a_key_or_an_https_endpoint() {
        assert!(!configured(None));
        assert!(!configured(Some(&json!({}))));
        assert!(!configured(Some(
            &json!({ "pubkey": "", "endpoints": ["https://example.com/latest.json"] })
        )));
        assert!(!configured(Some(
            &json!({ "pubkey": "KEY", "endpoints": [] })
        )));
        assert!(!configured(Some(
            &json!({ "pubkey": "KEY", "endpoints": ["http://example.com/latest.json"] })
        )));
    }

    #[test]
    fn on_with_both() {
        assert!(configured(Some(
            &json!({ "pubkey": "KEY", "endpoints": ["https://updates.example.com/latest.json"] })
        )));
    }
}
