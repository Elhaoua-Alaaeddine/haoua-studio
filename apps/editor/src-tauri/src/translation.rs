//! The translation table as Excel (ADR 0013): the editor builds the table and applies what
//! comes back; these commands only write and read the .xlsx with `haoua-sheet`. Paths come
//! from the save and open dialogs, and only .xlsx files are written or read.

use std::path::{Path, PathBuf};

use haoua_sheet::{Table, read_table, write_table};

/// The sheet the export writes and the import looks for first.
const SHEET: &str = "Translations";

#[tauri::command]
pub fn export_translation_table(table: Table, path: String) -> Result<String, String> {
    export(&table, Path::new(&path))
}

#[tauri::command]
pub fn import_translation_table(path: String) -> Result<Table, String> {
    import(Path::new(&path))
}

/// Saves the table, adding `.xlsx` when the name has no such extension; returns where.
pub fn export(table: &Table, path: &Path) -> Result<String, String> {
    let mut output = PathBuf::from(path);
    if !is_xlsx(&output) {
        output.set_extension("xlsx");
    }
    write_table(table, &output).map_err(|error| error.to_string())?;
    Ok(output.display().to_string())
}

pub fn import(path: &Path) -> Result<Table, String> {
    if !is_xlsx(path) {
        return Err("Choose an Excel workbook (.xlsx).".into());
    }
    read_table(path, SHEET).map_err(|error| error.to_string())
}

fn is_xlsx(path: &Path) -> bool {
    path.extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("xlsx"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use haoua_sheet::{Column, Run};

    #[test]
    fn exports_as_xlsx_and_imports_only_workbooks() {
        let dir = tempfile::tempdir().unwrap();
        let table = Table {
            sheet: SHEET.into(),
            columns: vec![Column {
                header: "English".into(),
                ..Column::default()
            }],
            rows: vec![vec![vec![Run {
                text: "Hello".into(),
                ..Run::default()
            }]]],
        };
        let saved = export(&table, &dir.path().join("course")).unwrap();
        assert!(saved.ends_with("course.xlsx"));
        let read = import(Path::new(&saved)).unwrap();
        assert_eq!(read.columns[0].header, "English");
        assert_eq!(read.rows[0][0][0].text, "Hello");

        let text = dir.path().join("notes.txt");
        std::fs::write(&text, "hello").unwrap();
        assert_eq!(
            import(&text).unwrap_err(),
            "Choose an Excel workbook (.xlsx)."
        );
    }
}
