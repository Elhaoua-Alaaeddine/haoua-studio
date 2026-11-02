//! Course outlines and the AI authoring guide (stage O, ADR 0016): the editor makes the text;
//! this command only writes it, as a .json outline or a .md guide, to the path the author chose
//! in the save dialog.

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
        _ => return Err("Haoua saves only outlines and the authoring guide this way.".into()),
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

#[cfg(test)]
mod tests {
    use super::*;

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
}
