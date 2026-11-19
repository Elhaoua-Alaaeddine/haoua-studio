//! Whether Windows' own Media Foundation encoders are there (release 0.2.0).
//!
//! Haoua's FFmpeg build encodes H.264 and AAC with Windows' encoders (ADR 0031). Windows N
//! editions leave them out unless the Media Feature Pack is installed. FFmpeg still starts there,
//! since it loads Media Foundation only when it encodes, but every conversion fails with a message
//! no author could act on. So the app looks for the encoders' files first and says what to install.

use std::path::{Path, PathBuf};

/// The files Haoua's conversions need, in Windows' system folder: Media Foundation itself, its
/// H.264 encoder and its AAC encoder.
pub const ENCODER_FILES: [&str; 3] = ["mfplat.dll", "mfh264enc.dll", "mfAACEnc.dll"];

/// What the author reads when the encoders are missing.
pub const INSTALL_MEDIA_FEATURE_PACK: &str = "Windows' media encoders aren't installed on this computer, so Haoua Studio can't convert video or sound. This happens on Windows N editions. To add them, open Settings › System › Optional features (Settings › Apps › Optional features on Windows 10), choose Add a feature or View features, install the Media Feature Pack, then restart the computer.";

/// Windows' system folder (`%SystemRoot%\System32`).
#[must_use]
pub fn system_folder() -> PathBuf {
    let root = std::env::var_os("SystemRoot")
        .or_else(|| std::env::var_os("windir"))
        .map_or_else(|| PathBuf::from(r"C:\Windows"), PathBuf::from);
    root.join("System32")
}

/// The encoder files missing from `system`, none when everything is there. Names are compared
/// without regard to case, as Windows does.
#[must_use]
pub fn missing_encoders(system: &Path) -> Vec<&'static str> {
    let present: Vec<String> = std::fs::read_dir(system)
        .map(|entries| {
            entries
                .filter_map(Result::ok)
                .map(|entry| entry.file_name().to_string_lossy().to_lowercase())
                .collect()
        })
        .unwrap_or_default();
    ENCODER_FILES
        .into_iter()
        .filter(|file| !present.contains(&file.to_lowercase()))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_system_folder_without_the_encoders_lists_them_all() {
        let folder = tempfile::tempdir().unwrap();
        std::fs::write(folder.path().join("kernel32.dll"), b"").unwrap();
        assert_eq!(missing_encoders(folder.path()), ENCODER_FILES.to_vec());
    }

    #[test]
    fn names_are_matched_whatever_their_case() {
        let folder = tempfile::tempdir().unwrap();
        for file in ["MFPLAT.DLL", "mfh264enc.dll", "MFAACENC.dll"] {
            std::fs::write(folder.path().join(file), b"").unwrap();
        }
        assert!(missing_encoders(folder.path()).is_empty());
    }

    #[test]
    fn one_missing_encoder_is_named() {
        let folder = tempfile::tempdir().unwrap();
        for file in ["mfplat.dll", "mfh264enc.dll"] {
            std::fs::write(folder.path().join(file), b"").unwrap();
        }
        assert_eq!(missing_encoders(folder.path()), vec!["mfAACEnc.dll"]);
    }

    #[test]
    fn a_folder_that_cannot_be_read_counts_as_missing_everything() {
        let folder = tempfile::tempdir().unwrap();
        assert_eq!(
            missing_encoders(&folder.path().join("nowhere")),
            ENCODER_FILES.to_vec()
        );
    }

    #[cfg(windows)]
    #[test]
    fn this_computer_has_them() {
        // CI's Windows runners and our PCs aren't N editions.
        assert!(missing_encoders(&system_folder()).is_empty());
    }
}
