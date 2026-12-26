//! Caption files for videos (stage Y, ADR 0030): reads the WebVTT (.vtt) or SubRip (.srt)
//! file the author chose in the open dialog, as text. The editor parses it.

use std::fs;
use std::path::Path;

/// Caption files are small: a feature film's is under a megabyte.
const MAX_BYTES: u64 = 5 * 1024 * 1024;

#[tauri::command]
pub fn read_caption_file(path: String) -> Result<String, String> {
    read(Path::new(&path))
}

pub fn read(path: &Path) -> Result<String, String> {
    let name = path
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default();
    let extension = path
        .extension()
        .and_then(|ext| ext.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    if extension != "vtt" && extension != "srt" {
        return Err(format!(
            "Haoua Studio can’t read {name} as captions.\n\nUse a WebVTT (.vtt) or SubRip (.srt) file."
        ));
    }
    let size = fs::metadata(path)
        .map_err(|_| {
            format!(
                "Haoua Studio could not open {name}. It may have been moved, renamed or deleted."
            )
        })?
        .len();
    if size > MAX_BYTES {
        return Err(format!(
            "{name} is too large to be a caption file.\n\nChoose the .vtt or .srt file, not the video."
        ));
    }
    let bytes = fs::read(path).map_err(|_| {
        format!("Haoua Studio could not open {name}. It may have been moved, renamed or deleted.")
    })?;
    decode(&bytes).ok_or_else(|| {
        format!(
            "{name} isn’t saved as Unicode text.\n\nIts letters can’t be read reliably. Open it in Notepad, choose Save as, set Encoding to UTF-8, then import it again."
        )
    })
}

/// UTF-8, with or without its mark, or UTF-16 with its mark, as Notepad saves "Unicode".
pub(crate) fn decode(bytes: &[u8]) -> Option<String> {
    match bytes {
        [0xFF, 0xFE, rest @ ..] => utf16(rest, u16::from_le_bytes),
        [0xFE, 0xFF, rest @ ..] => utf16(rest, u16::from_be_bytes),
        _ => String::from_utf8(bytes.to_vec()).ok(),
    }
}

fn utf16(bytes: &[u8], unit: fn([u8; 2]) -> u16) -> Option<String> {
    let (pairs, rest) = bytes.as_chunks::<2>();
    if !rest.is_empty() {
        return None;
    }
    let units: Vec<u16> = pairs.iter().map(|pair| unit(*pair)).collect();
    String::from_utf16(&units).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_utf8_and_utf16_caption_files_and_nothing_else() {
        let dir = tempfile::tempdir().unwrap();
        let vtt = dir.path().join("intro.vtt");
        fs::write(&vtt, "WEBVTT\n\n00:01.000 --> 00:02.000\nمرحبا\n").unwrap();
        assert!(read(&vtt).unwrap().contains("مرحبا"));

        let srt = dir.path().join("intro.SRT");
        let mut utf16 = vec![0xFF, 0xFE];
        for unit in "1\n00:00:01,000 --> 00:00:02,000\nمرحبا\n".encode_utf16() {
            utf16.extend_from_slice(&unit.to_le_bytes());
        }
        fs::write(&srt, utf16).unwrap();
        assert!(read(&srt).unwrap().contains("مرحبا"));

        // Windows-1256 Arabic: not Unicode, so it is refused with what to do about it.
        let legacy = dir.path().join("old.srt");
        fs::write(&legacy, [0xE3, 0xD1, 0xCD, 0xC8, 0xC7]).unwrap();
        assert!(read(&legacy).unwrap_err().contains("UTF-8"));

        let other = dir.path().join("notes.txt");
        fs::write(&other, "hello").unwrap();
        assert!(read(&other).unwrap_err().contains(".vtt"));
        assert!(
            read(&dir.path().join("gone.vtt"))
                .unwrap_err()
                .contains("could not open")
        );
    }
}
