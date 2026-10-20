use std::io::Write;

use haoua_sheet::{Column, Run, SheetError, Table, read_table, write_table};
use zip::write::SimpleFileOptions;

fn run(text: &str) -> Run {
    Run {
        text: text.into(),
        ..Run::default()
    }
}

fn table() -> Table {
    let column = |header: &str, rtl: bool, hidden: bool| Column {
        header: header.into(),
        width: 40.0,
        right_to_left: rtl,
        hidden,
    };
    Table {
        sheet: "Translations".into(),
        columns: vec![
            column("Where", false, false),
            column("English", false, false),
            column("Arabic", true, false),
            column("Key", false, true),
        ],
        rows: vec![
            vec![
                vec![run("Slide 2 · Body")],
                vec![
                    Run {
                        font: Some("Raleway".into()),
                        size: Some(18.0),
                        ..run("Click ")
                    },
                    Run {
                        bold: true,
                        font: Some("Raleway".into()),
                        size: Some(18.0),
                        ..run("Next")
                    },
                    Run {
                        font: Some("Raleway".into()),
                        size: Some(18.0),
                        ..run(" to go on.\nYour score: ")
                    },
                    Run {
                        color: Some("#7C3AED".into()),
                        font: Some("Raleway".into()),
                        size: Some(18.0),
                        ..run("{Score}")
                    },
                ],
                vec![
                    Run {
                        italic: true,
                        underline: true,
                        color: Some("#C00000".into()),
                        font: Some("Tajawal".into()),
                        size: Some(18.0),
                        ..run("انقر التالي")
                    },
                    // An empty run is left out: Excel refuses them.
                    run(""),
                ],
                vec![run("text:s1:b1:o1")],
            ],
            // An empty cell stays empty.
            vec![
                vec![run("Course title")],
                vec![run("Phishing <basics> & more")],
                vec![],
                vec![run("courseTitle")],
            ],
        ],
    }
}

#[test]
fn writes_and_reads_back_text_with_its_formatting() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("translations.xlsx");
    write_table(&table(), &path).unwrap();
    let read = read_table(&path, "Translations").unwrap();

    assert_eq!(read.sheet, "Translations");
    let headers: Vec<&str> = read.columns.iter().map(|c| c.header.as_str()).collect();
    assert_eq!(headers, ["Where", "English", "Arabic", "Key"]);
    let mut expected = table().rows;
    expected[0][2].pop();
    // Excel's automatic text colour is the theme's "Text 1", black.
    for run in &mut expected[0][1] {
        run.color.get_or_insert_with(|| "#000000".into());
    }
    assert_eq!(read.rows.len(), 2);
    // Plain cells come back in the sheet's default font (Calibri 11).
    let plain = |cell: &Vec<Run>| -> String { cell.iter().map(|r| r.text.as_str()).collect() };
    assert_eq!(plain(&read.rows[0][0]), "Slide 2 · Body");
    assert_eq!(read.rows[0][1], expected[0][1]);
    assert_eq!(read.rows[0][2], expected[0][2]);
    assert_eq!(plain(&read.rows[0][3]), "text:s1:b1:o1");
    assert_eq!(plain(&read.rows[1][1]), "Phishing <basics> & more");
    assert!(read.rows[1][2].is_empty());
}

#[test]
fn reports_a_file_that_is_not_a_workbook() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("notes.xlsx");
    std::fs::write(&path, "not a zip").unwrap();
    assert!(matches!(
        read_table(&path, "Translations"),
        Err(SheetError::NotWorkbook)
    ));
}

/// A workbook written by hand in the forms other programs use.
fn hand_made(dir: &std::path::Path) -> std::path::PathBuf {
    let path = dir.join("edited.xlsx");
    let mut zip = zip::ZipWriter::new(std::fs::File::create(&path).unwrap());
    let options = SimpleFileOptions::default();
    let mut part = |name: &str, xml: &str| {
        zip.start_file(name, options).unwrap();
        zip.write_all(xml.as_bytes()).unwrap();
    };
    part(
        "_rels/.rels",
        r#"<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>"#,
    );
    part(
        "xl/workbook.xml",
        r#"<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Notes" sheetId="1" r:id="rId9"/><sheet name="Translations" sheetId="2" r:id="rId2"/></sheets></workbook>"#,
    );
    part(
        "xl/_rels/workbook.xml.rels",
        r#"<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet9.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/></Relationships>"#,
    );
    part(
        "xl/theme/theme1.xml",
        r#"<?xml version="1.0"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:themeElements><a:clrScheme name="Office"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="44546A"/></a:dk2><a:lt2><a:srgbClr val="E7E6E6"/></a:lt2><a:accent1><a:srgbClr val="4472C4"/></a:accent1></a:clrScheme></a:themeElements></a:theme>"#,
    );
    // Font 0 is the default; cell format 1 makes the whole cell bold and red.
    part(
        "xl/styles.xml",
        r#"<?xml version="1.0"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><color theme="1"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFF0000"/><name val="Calibri"/></font></fonts><cellXfs count="2"><xf fontId="0"/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>"#,
    );
    // A run with b val="0" is not bold; one with a theme colour gets it resolved; the plain
    // <t> uses the cell's font; _x000D_ is a carriage return, dropped.
    part(
        "xl/sharedStrings.xml",
        r#"<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>Where</t></si><si><t>English</t></si><si><t>Arabic</t></si><si><r><rPr><b val="0"/><sz val="11"/><rFont val="Calibri"/></rPr><t xml:space="preserve">Click </t></r><r><rPr><b/><color theme="4"/><sz val="11"/><rFont val="Calibri"/></rPr><t>Next</t></r><rPh><t>ignored</t></rPh></si><si><t>Line one_x000D_
Line &amp; two</t></si></sst>"#,
    );
    // Cells without references, an inline string, a number and a whole bold cell.
    part(
        "xl/worksheets/sheet2.xml",
        r#"<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c t="s"><v>0</v></c><c t="s"><v>1</v></c><c t="s"><v>2</v></c></row><row r="2"><c r="A2" t="inlineStr"><is><r><rPr><i/></rPr><t>Slide &#49;</t></r></is></c><c r="B2" t="s"><v>3</v></c><c r="C2" t="s" s="1"><v>4</v></c></row><row r="4"><c r="B4"><v>24</v></c></row><row r="5"/></sheetData></worksheet>"#,
    );
    zip.finish().unwrap();
    path
}

#[test]
fn reads_what_other_programs_write() {
    let dir = tempfile::tempdir().unwrap();
    let read = read_table(&hand_made(dir.path()), "Translations").unwrap();
    assert_eq!(read.sheet, "Translations");
    let headers: Vec<&str> = read.columns.iter().map(|c| c.header.as_str()).collect();
    assert_eq!(headers, ["Where", "English", "Arabic"]);
    // Row 3 is missing in the file, and the empty row 5 at the end is dropped.
    assert_eq!(read.rows.len(), 3);

    let calibri = |text: &str| Run {
        font: Some("Calibri".into()),
        size: Some(11.0),
        ..run(text)
    };
    assert_eq!(
        read.rows[0][0],
        vec![Run {
            italic: true,
            ..run("Slide 1")
        }]
    );
    assert_eq!(
        read.rows[0][1],
        vec![
            calibri("Click "),
            Run {
                bold: true,
                color: Some("#4472C4".into()),
                ..calibri("Next")
            },
        ]
    );
    assert_eq!(
        read.rows[0][2],
        vec![Run {
            bold: true,
            color: Some("#FF0000".into()),
            ..calibri("Line one\nLine & two")
        }]
    );
    assert!(read.rows[1].iter().all(Vec::is_empty));
    // Theme colour 1 (dark 1) is black.
    assert_eq!(
        read.rows[2][1],
        vec![Run {
            color: Some("#000000".into()),
            ..calibri("24")
        }]
    );
}

#[test]
fn falls_back_to_the_first_sheet_when_the_name_changed() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("renamed.xlsx");
    let mut renamed = table();
    renamed.sheet = "Sheet1".into();
    write_table(&renamed, &path).unwrap();
    assert_eq!(read_table(&path, "Translations").unwrap().sheet, "Sheet1");
}
