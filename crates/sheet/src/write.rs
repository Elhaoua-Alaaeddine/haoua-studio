use std::path::Path;

use rust_xlsxwriter::{Color, Format, FormatAlign, FormatBorder, FormatUnderline, Workbook};

use crate::{Run, SheetError, Table};

/// Saves `table` as a one-sheet .xlsx: a bold header row that stays in view, then one row per
/// table row. Cells wrap their text and start at the top; right-to-left columns read right to
/// left. Each run keeps its own bold, italic, underline, colour, font and size.
pub fn write_table(table: &Table, path: &Path) -> Result<(), SheetError> {
    let mut workbook = Workbook::new();
    let sheet = workbook.add_worksheet();
    sheet.set_name(&table.sheet)?;

    let header = Format::new()
        .set_bold()
        .set_background_color(Color::RGB(0xF1F5F9))
        .set_border_bottom(FormatBorder::Thin);
    let left = Format::new().set_text_wrap().set_align(FormatAlign::Top);
    // Excel's reading direction 2 is right to left.
    let right = left.clone().set_reading_direction(2);

    for (index, column) in table.columns.iter().enumerate() {
        let col = column_number(index)?;
        sheet.write_string_with_format(0, col, &column.header, &header)?;
        if column.width > 0.0 {
            sheet.set_column_width(col, column.width)?;
        }
        if column.hidden {
            sheet.set_column_hidden(col)?;
        }
    }
    sheet.set_freeze_panes(1, 0)?;

    for (index, row) in table.rows.iter().enumerate() {
        let row_number = u32::try_from(index + 1)
            .map_err(|_| SheetError::Write("too many rows for one sheet".into()))?;
        for (index, cell) in row.iter().enumerate() {
            let runs: Vec<&Run> = cell.iter().filter(|run| !run.text.is_empty()).collect();
            if runs.is_empty() {
                continue;
            }
            let col = column_number(index)?;
            let rtl = table.columns.get(index).is_some_and(|c| c.right_to_left);
            let cell_format = if rtl { &right } else { &left };
            let formats: Vec<Format> = runs.iter().map(|run| run_format(run)).collect();
            let segments: Vec<(&Format, &str)> = formats
                .iter()
                .zip(&runs)
                .map(|(format, run)| (format, run.text.as_str()))
                .collect();
            sheet.write_rich_string_with_format(row_number, col, &segments, cell_format)?;
        }
    }

    workbook.save(path)?;
    Ok(())
}

fn column_number(index: usize) -> Result<u16, SheetError> {
    u16::try_from(index).map_err(|_| SheetError::Write("too many columns for one sheet".into()))
}

fn run_format(run: &Run) -> Format {
    let mut format = Format::new();
    if run.bold {
        format = format.set_bold();
    }
    if run.italic {
        format = format.set_italic();
    }
    if run.underline {
        format = format.set_underline(FormatUnderline::Single);
    }
    if let Some(rgb) = run.color.as_deref().and_then(parse_rgb) {
        format = format.set_font_color(Color::RGB(rgb));
    }
    if let Some(font) = &run.font {
        format = format.set_font_name(font);
    }
    if let Some(size) = run.size {
        format = format.set_font_size(size);
    }
    format
}

/// `#RRGGBB` as a number; anything else is ignored.
fn parse_rgb(color: &str) -> Option<u32> {
    let hex = color.strip_prefix('#')?;
    if hex.len() != 6 {
        return None;
    }
    u32::from_str_radix(hex, 16).ok()
}
