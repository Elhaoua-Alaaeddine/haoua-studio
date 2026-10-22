//! One-sheet Excel workbooks of formatted text, for the translation table (ADR 0013).
//!
//! The editor sends a [`Table`]: column headers and rows of cells, each cell a list of
//! formatted [`Run`]s. [`write_table`] saves it as .xlsx with real Excel formatting, so a
//! translator sees bold as bold. [`read_table`] reads a sheet back with its formatting, from
//! the workbook XML itself, wherever Excel, LibreOffice or Google Sheets put it: rich-text
//! runs, plain and inline strings, and each cell's own font. What the formatting means for
//! the course is the editor's business, not this crate's.

mod colors;
mod read;
mod write;

use serde::{Deserialize, Serialize};

pub use read::read_table;
pub use write::write_table;

/// A stretch of text with one formatting. Absent fields mean the sheet's default.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Run {
    pub text: String,
    #[serde(default, skip_serializing_if = "is_false")]
    pub bold: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    pub italic: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    pub underline: bool,
    /// `#RRGGBB`; none for Excel's automatic colour.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub font: Option<String>,
    /// Points.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub size: Option<f64>,
}

fn is_false(value: &bool) -> bool {
    !value
}

/// A cell's text, run by run. Empty for an empty cell.
pub type Cell = Vec<Run>;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Column {
    pub header: String,
    /// In Excel's character units; 0 keeps Excel's default.
    #[serde(default)]
    pub width: f64,
    /// Text in this column reads right to left (Arabic).
    #[serde(default)]
    pub right_to_left: bool,
    #[serde(default)]
    pub hidden: bool,
}

/// One sheet: a header row, then the rows. Reading gives every column its header and leaves
/// the other column fields at their defaults.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Table {
    pub sheet: String,
    pub columns: Vec<Column>,
    pub rows: Vec<Vec<Cell>>,
}

#[derive(Debug, thiserror::Error)]
pub enum SheetError {
    #[error("The file could not be read or written. {}", haoua_errors::io_reason(.0))]
    Io(#[from] std::io::Error),
    #[error("This file is not an Excel workbook (.xlsx).")]
    NotWorkbook,
    #[error("The workbook has no sheet named \"{0}\".")]
    NoSheet(String),
    #[error(
        "Part of the workbook could not be read. Open it in Excel, save it again, then import it again."
    )]
    Damaged(String),
    #[error(
        "The workbook could not be written ({0}). Try again; if it keeps happening, restart Haoua Studio."
    )]
    Write(String),
}

impl From<zip::result::ZipError> for SheetError {
    fn from(error: zip::result::ZipError) -> Self {
        match error {
            zip::result::ZipError::Io(io) => SheetError::Io(io),
            _ => SheetError::NotWorkbook,
        }
    }
}

impl From<quick_xml::Error> for SheetError {
    fn from(error: quick_xml::Error) -> Self {
        SheetError::Damaged(error.to_string())
    }
}

impl From<haoua_xml::XmlError> for SheetError {
    fn from(error: haoua_xml::XmlError) -> Self {
        SheetError::Damaged(error.0)
    }
}

impl From<rust_xlsxwriter::XlsxError> for SheetError {
    fn from(error: rust_xlsxwriter::XlsxError) -> Self {
        match error {
            // A file problem (in use, read-only, disk full) says so in plain words.
            rust_xlsxwriter::XlsxError::IoError(io) => SheetError::Io(io),
            other => SheetError::Write(other.to_string()),
        }
    }
}
