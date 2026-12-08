//! Course outlines and the AI authoring guide (stage O, ADR 0016): the editor makes the text;
//! these commands only write it, as a .json outline or a .md guide, to the path the author chose
//! in the save dialog, and read an outline back from the one chosen in the open dialog. Since
//! 8 Dec 2026 they also write a video's captions as a SubRip (.srt) file for the video team.

use std::fs;
use std::path::{Path, PathBuf};

/// Writes `contents`, adding the extension `kind` needs when the name lacks it; returns where.
#[tauri::command]
pub fn save_text_file(path: String, contents: String, kind: String) -> Result<String, String> {
    save(Path::new(&path), &contents, &kind)
}

pub fn save(path: &Path, contents: &str, kind: &str) -> Result<String, String> {
    let extension = match kind {
        "outline" => "json",
        "guide" => "md",
        "captions" => "srt",
        _ => {
            return Err(
                "Haoua saves only outlines, the authoring guide and captions this way.".into(),
            );
        }
    };
    let mut output = PathBuf::from(path);
    let has = output
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case(extension));
    if !has {
        let name = output
            .file_name()
            .map(|name| format!("{}.{extension}", name.to_string_lossy()))
            .unwrap_or_else(|| format!("outline.{extension}"));
        output.set_file_name(name);
    }
    fs::write(&output, contents).map_err(|error| {
        format!(
            "The file could not be saved to {}. Choose another folder, then try again. ({error})",
            output.display()
        )
    })?;
    Ok(output.display().to_string())
}

/// An outline is a few hundred kilobytes at most; anything far larger is the wrong file.
const MAX_OUTLINE_BYTES: u64 = 8 * 1024 * 1024;

/// Reads an outline the author chose in the open dialog (stage AC: the picker was a browser
/// file input, unlike every other one, and opened in another folder).
#[tauri::command]
pub fn read_outline_file(path: String) -> Result<String, String> {
    read(Path::new(&path))
}

pub fn read(path: &Path) -> Result<String, String> {
    let name = path
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default();
    let is_json = path
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("json"));
    if !is_json {
        return Err(format!(
            "Haoua Studio can’t read {name} as an outline. Choose the outline’s .json file."
        ));
    }
    let missing = || {
        format!("Haoua Studio could not open {name}. It may have been moved, renamed or deleted.")
    };
    let size = fs::metadata(path).map_err(|_| missing())?.len();
    if size > MAX_OUTLINE_BYTES {
        return Err(format!("{name} is too large to be an outline."));
    }
    let bytes = fs::read(path).map_err(|_| missing())?;
    crate::captions::decode(&bytes).ok_or_else(|| {
        format!("{name} isn’t saved as Unicode text. Save it as UTF-8, then open it again.")
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_outlines_from_json_files_only() {
        let dir = tempfile::tempdir().unwrap();
        let outline = dir.path().join("Course.JSON");
        fs::write(&outline, "{\"format\":\"haoua-outline\"}").unwrap();
        assert_eq!(read(&outline).unwrap(), "{\"format\":\"haoua-outline\"}");
        let other = dir.path().join("notes.txt");
        fs::write(&other, "{}").unwrap();
        assert!(read(&other).unwrap_err().contains("as an outline"));
        assert!(
            read(&dir.path().join("gone.json"))
                .unwrap_err()
                .contains("could not open")
        );
        let latin1 = dir.path().join("old.json");
        fs::write(&latin1, [b'{', 0xE9, b'}']).unwrap();
        assert!(read(&latin1).unwrap_err().contains("Unicode"));
    }

    #[test]
    fn saves_outlines_as_json_and_the_guide_as_markdown_only() {
        let dir = tempfile::tempdir().unwrap();
        let outline = save(&dir.path().join("Phishing.outline"), "{}", "outline").unwrap();
        assert!(outline.ends_with("Phishing.outline.json"));
        assert_eq!(fs::read_to_string(&outline).unwrap(), "{}");
        let guide = save(&dir.path().join("guide.MD"), "# Guide", "guide").unwrap();
        assert!(guide.ends_with("guide.MD"));
        assert!(save(&dir.path().join("x.exe"), "", "program").is_err());
    }

    #[test]
    fn saves_captions_as_subrip() {
        let dir = tempfile::tempdir().unwrap();
        let srt = "1\r\n00:00:00,000 --> 00:00:01,200\r\nلنبدأ.\r\n";
        let saved = save(&dir.path().join("Welcome.ar"), srt, "captions").unwrap();
        assert!(saved.ends_with("Welcome.ar.srt"));
        assert_eq!(fs::read_to_string(&saved).unwrap(), srt);
        let kept = save(&dir.path().join("Welcome.SRT"), srt, "captions").unwrap();
        assert!(kept.ends_with("Welcome.SRT"));
    }
}
