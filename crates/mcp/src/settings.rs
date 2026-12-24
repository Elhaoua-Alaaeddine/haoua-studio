//! The author's choices for AI assistants (ADR 0037): whether AI apps may use Haoua at all,
//! and which apps the author allowed or refused, by the name each app reports. Kept in a small
//! file, so `--mcp` can read it without the window.

use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

/// Replaces the settings folder, so tests never touch the author's own.
pub const DIR_VARIABLE: &str = "HAOUA_AI_DIR";
/// Replaces the pipe's name, so tests never meet an installed Haoua.
pub const PIPE_VARIABLE: &str = "HAOUA_AI_PIPE";
const FILE_NAME: &str = "ai-assistants.json";

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiSettings {
    /// "Let AI apps on this PC use Haoua": off until the author turns it on.
    #[serde(default)]
    pub enabled: bool,
    /// Each app the author answered, by the name it reports: allowed (true) or refused.
    #[serde(default)]
    pub apps: BTreeMap<String, bool>,
    /// ADR 0061: fields a newer Haoua wrote, kept when this version writes the file again.
    #[serde(flatten)]
    pub extra: serde_json::Map<String, serde_json::Value>,
}

impl AiSettings {
    /// `Some(true)` allowed, `Some(false)` refused, `None` not asked yet.
    pub fn decision(&self, app: &str) -> Option<bool> {
        self.apps.get(app).copied()
    }
}

/// `%LOCALAPPDATA%\Haoua Studio\ai-assistants.json`, or under `HAOUA_AI_DIR`.
pub fn settings_path() -> PathBuf {
    let dir = std::env::var_os(DIR_VARIABLE)
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            std::env::var_os("LOCALAPPDATA")
                .map(PathBuf::from)
                .unwrap_or_else(std::env::temp_dir)
                .join("Haoua Studio")
        });
    dir.join(FILE_NAME)
}

/// The pipe's name for this Windows user: pipes share one namespace on a PC.
pub fn pipe_name() -> String {
    if let Ok(name) = std::env::var(PIPE_VARIABLE) {
        return name;
    }
    let user: String = std::env::var("USERNAME")
        .unwrap_or_default()
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() {
                c.to_ascii_lowercase()
            } else {
                '-'
            }
        })
        .collect();
    format!("haoua-studio-ai-{user}")
}

/// The settings, or "off" when the file is missing or can't be read: never on by accident.
pub fn load(path: &Path) -> AiSettings {
    fs::read(path)
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

/// Saves through a temporary file, so `--mcp` never reads half a file.
pub fn save(path: &Path, settings: &AiSettings) -> io::Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let temp = path.with_extension("json.tmp");
    let text = serde_json::to_vec_pretty(settings).map_err(io::Error::other)?;
    fs::write(&temp, text)?;
    fs::rename(&temp, path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn off_until_turned_on_and_saved() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("Haoua Studio").join(FILE_NAME);
        assert_eq!(load(&path), AiSettings::default());
        assert!(!load(&path).enabled);
        let mut settings = AiSettings {
            enabled: true,
            ..Default::default()
        };
        settings.apps.insert("Claude".into(), true);
        settings.apps.insert("Other".into(), false);
        save(&path, &settings).unwrap();
        let read = load(&path);
        assert_eq!(read, settings);
        assert_eq!(read.decision("Claude"), Some(true));
        assert_eq!(read.decision("Other"), Some(false));
        assert_eq!(read.decision("New"), None);
        // A damaged file reads as off.
        fs::write(&path, "{not json").unwrap();
        assert!(!load(&path).enabled);
    }

    /// ADR 0061: settings a newer Haoua wrote are kept when this version saves the file.
    #[test]
    fn keeps_settings_it_doesnt_know() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(FILE_NAME);
        fs::write(
            &path,
            r#"{"enabled":false,"apps":{},"logging":{"level":"debug"}}"#,
        )
        .unwrap();
        let mut settings = load(&path);
        settings.enabled = true;
        save(&path, &settings).unwrap();
        let saved: serde_json::Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
        assert_eq!(saved["enabled"], true);
        assert_eq!(saved["logging"], serde_json::json!({"level": "debug"}));
    }
}
