//! A folder of voiceover recordings (stage N, ADR 0020): the audio files directly in it, by
//! name. Which recording is which is the editor's business, from the file names.

use std::fs;
use std::path::Path;

use serde::Serialize;

use crate::error::{Result, StoreError};

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct RecordingFile {
    pub path: String,
    pub name: String,
}

/// The files in `folder` (not its subfolders) whose extension is one of `extensions`, in
/// name order. Partial downloads and OneDrive placeholders without an extension are skipped.
pub fn list_recordings(folder: &Path, extensions: &[String]) -> Result<Vec<RecordingFile>> {
    let entries = fs::read_dir(folder).map_err(|error| StoreError::io("open", folder, error))?;
    let mut files: Vec<RecordingFile> = entries
        .filter_map(|entry| entry.ok())
        .filter(|entry| entry.file_type().is_ok_and(|kind| kind.is_file()))
        .filter_map(|entry| {
            let name = entry.file_name().to_string_lossy().into_owned();
            let extension = Path::new(&name)
                .extension()
                .and_then(|ext| ext.to_str())?
                .to_ascii_lowercase();
            extensions
                .iter()
                .any(|wanted| wanted.eq_ignore_ascii_case(&extension))
                .then(|| RecordingFile {
                    path: entry.path().display().to_string(),
                    name,
                })
        })
        .collect();
    files.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(files)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lists_only_the_audio_files_directly_in_the_folder() {
        let dir = tempfile::tempdir().unwrap();
        for name in ["S04_02_en.mp3", "S04_01_AR.MP3", "notes.txt", "S04_en.wav"] {
            fs::write(dir.path().join(name), b"x").unwrap();
        }
        fs::create_dir(dir.path().join("old")).unwrap();
        fs::write(dir.path().join("old").join("S01_01_en.mp3"), b"x").unwrap();
        let extensions = ["mp3".to_string(), "wav".to_string()];
        let names: Vec<String> = list_recordings(dir.path(), &extensions)
            .unwrap()
            .into_iter()
            .map(|file| file.name)
            .collect();
        assert_eq!(names, ["S04_01_AR.MP3", "S04_02_en.mp3", "S04_en.wav"]);
    }

    #[test]
    fn a_missing_folder_is_a_plain_error() {
        let dir = tempfile::tempdir().unwrap();
        let error = list_recordings(&dir.path().join("gone"), &[]).unwrap_err();
        assert!(error.to_string().contains("gone"), "{error}");
    }
}
