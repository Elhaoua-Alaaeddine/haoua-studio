//! Word scripts (stage K, ADR 0017): these commands only read a .docx and write the script
//! template with `haoua-docx`; the import rules are the editor's. Paths come from the open
//! and save dialogs; only .docx files are read and only .dotx files written.

use std::path::{Path, PathBuf};

use haoua_docx::{Document, read_document, write_script_template};

#[tauri::command]
pub fn read_script(path: String) -> Result<Document, String> {
    read(Path::new(&path))
}

/// Saves the Word template for scripts, adding `.dotx` when the name has no such extension;
/// returns where.
#[tauri::command]
pub fn save_script_template(path: String) -> Result<String, String> {
    save_template(Path::new(&path))
}

pub fn save_template(path: &Path) -> Result<String, String> {
    let mut output = PathBuf::from(path);
    if !output
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("dotx"))
    {
        output.set_extension("dotx");
    }
    write_script_template(&output).map_err(|error| error.to_string())?;
    Ok(output.display().to_string())
}

pub fn read(path: &Path) -> Result<Document, String> {
    let docx = path
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("docx"));
    if !docx {
        return Err(
            "Choose a Word document (.docx).\n\nAn older .doc file must be saved as .docx in Word first."
                .into(),
        );
    }
    read_document(path).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saves_the_template_as_dotx() {
        let dir = tempfile::tempdir().unwrap();
        let saved = save_template(&dir.path().join("Script template")).unwrap();
        assert!(saved.ends_with("Script template.dotx"));
        assert!(Path::new(&saved).exists());
    }

    #[test]
    fn reads_only_word_documents() {
        let dir = tempfile::tempdir().unwrap();
        let text = dir.path().join("script.txt");
        std::fs::write(&text, "hello").unwrap();
        assert!(
            read(&text)
                .unwrap_err()
                .starts_with("Choose a Word document")
        );
        let fake = dir.path().join("script.docx");
        std::fs::write(&fake, "not a zip").unwrap();
        assert!(read(&fake).unwrap_err().contains("not a Word document"));
    }
}
