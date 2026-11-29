//! Synthetic Word documents, written here part by part, read back as Word would show them.

use std::io::{Cursor, Write};

use haoua_docx::{Block, DocxError, ListMark, Paragraph, Run, read_from};
use zip::ZipWriter;
use zip::write::SimpleFileOptions;

const W: &str = r#"xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main""#;

fn package(document: &str, styles: Option<&str>, numbering: Option<&str>) -> Cursor<Vec<u8>> {
    package_with(document, styles, numbering, "")
}

/// A package whose document has more relationships, such as hyperlinks.
fn package_with(
    document: &str,
    styles: Option<&str>,
    numbering: Option<&str>,
    extra_rels: &str,
) -> Cursor<Vec<u8>> {
    let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
    let options = SimpleFileOptions::default();
    let mut put = |name: &str, text: &str| {
        zip.start_file(name, options).unwrap();
        zip.write_all(text.as_bytes()).unwrap();
    };
    put(
        "_rels/.rels",
        r#"<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>"#,
    );
    let mut rels = String::from(
        r#"<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">"#,
    );
    if styles.is_some() {
        rels.push_str(r#"<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>"#);
    }
    if numbering.is_some() {
        rels.push_str(r#"<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>"#);
    }
    rels.push_str(extra_rels);
    rels.push_str("</Relationships>");
    put("word/_rels/document.xml.rels", &rels);
    put(
        "word/document.xml",
        &format!(
            r#"<?xml version="1.0"?><w:document {W}><w:body>{document}</w:body></w:document>"#
        ),
    );
    if let Some(styles) = styles {
        put(
            "word/styles.xml",
            &format!("<w:styles {W}>{styles}</w:styles>"),
        );
    }
    if let Some(numbering) = numbering {
        put(
            "word/numbering.xml",
            &format!("<w:numbering {W}>{numbering}</w:numbering>"),
        );
    }
    let mut cursor = zip.finish().unwrap();
    cursor.set_position(0);
    cursor
}

fn paragraphs(blocks: &[Block]) -> Vec<&Paragraph> {
    blocks
        .iter()
        .filter_map(|block| match block {
            Block::Paragraph(p) => Some(p),
            Block::Table(_) => None,
        })
        .collect()
}

fn run(text: &str) -> Run {
    Run {
        text: text.into(),
        ..Run::default()
    }
}

#[test]
fn reads_a_two_column_table_with_formatting_and_line_breaks() {
    let document = r#"
      <w:p><w:r><w:t>Before the table</w:t></w:r></w:p>
      <w:tbl>
        <w:tr>
          <w:tc><w:p><w:r><w:t xml:space="preserve">Slide 1: </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>Welcome</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:pPr><w:bidi/></w:pPr><w:r><w:rPr><w:rtl/><w:bCs/></w:rPr><w:t>مرحبا</w:t></w:r></w:p></w:tc>
        </w:tr>
        <w:tr>
          <w:tc><w:p><w:r><w:t>Heading</w:t><w:br/><w:t>Body &amp; more</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:rPr><w:color w:val="00b050"/><w:highlight w:val="yellow"/><w:i/><w:u w:val="single"/></w:rPr><w:t>أ- جواب</w:t></w:r></w:p></w:tc>
        </w:tr>
      </w:tbl>"#;
    let doc = read_from(package(document, None, None)).unwrap();
    assert_eq!(doc.blocks.len(), 2);
    let Block::Table(table) = &doc.blocks[1] else {
        panic!("expected a table");
    };
    let cell = |row: usize, col: usize| paragraphs(&table.rows[row][col])[0].clone();
    assert_eq!(
        cell(0, 0).runs,
        vec![
            run("Slide 1: "),
            Run {
                bold: true,
                ..run("Welcome")
            }
        ]
    );
    // Arabic text is bold through Word's complex-script bold.
    let arabic = cell(0, 1);
    assert!(arabic.right_to_left);
    assert_eq!(
        arabic.runs,
        vec![Run {
            bold: true,
            ..run("مرحبا")
        }]
    );
    assert_eq!(cell(1, 0).runs, vec![run("Heading\nBody & more")]);
    assert_eq!(
        cell(1, 1).runs,
        vec![Run {
            italic: true,
            underline: true,
            color: Some("#00B050".into()),
            highlight: Some("yellow".into()),
            ..run("أ- جواب")
        }]
    );
}

#[test]
fn resolves_styles_numbering_and_headings_as_word_shows_them() {
    let styles = r#"
      <w:docDefaults><w:rPrDefault><w:rPr><w:color w:val="1F2937"/></w:rPr></w:rPrDefault></w:docDefaults>
      <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
      <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:rPr><w:b/></w:rPr></w:style>
      <w:style w:type="paragraph" w:styleId="ListBullet"><w:name w:val="List Bullet"/><w:basedOn w:val="Normal"/><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr></w:style>
      <w:style w:type="character" w:styleId="Strong"><w:name w:val="Strong"/><w:rPr><w:b/><w:color w:val="C00000"/></w:rPr></w:style>"#;
    let numbering = r#"
      <w:abstractNum w:abstractNumId="10"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl><w:lvl w:ilvl="1"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum>
      <w:abstractNum w:abstractNumId="20"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum>
      <w:num w:numId="1"><w:abstractNumId w:val="10"/></w:num>
      <w:num w:numId="2"><w:abstractNumId w:val="20"/><w:lvlOverride w:ilvl="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl></w:lvlOverride></w:num>"#;
    let document = r#"
      <w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>A heading</w:t></w:r></w:p>
      <w:p><w:pPr><w:pStyle w:val="ListBullet"/></w:pPr><w:r><w:t>Bullet from the style</w:t></w:r></w:p>
      <w:p><w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>Numbered, level 2</w:t></w:r></w:p>
      <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr></w:pPr><w:r><w:t>Overridden to a bullet</w:t></w:r></w:p>
      <w:p><w:pPr><w:pStyle w:val="ListBullet"/><w:numPr><w:numId w:val="0"/></w:numPr></w:pPr><w:r><w:t>Numbering removed</w:t></w:r></w:p>
      <w:p><w:r><w:rPr><w:rStyle w:val="Strong"/></w:rPr><w:t>Strong</w:t></w:r><w:r><w:rPr><w:rStyle w:val="Strong"/><w:b w:val="0"/><w:color w:val="auto"/></w:rPr><w:t> not bold</w:t></w:r></w:p>
      <w:p><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:r><w:t>Outline level 1</w:t></w:r></w:p>"#;
    let doc = read_from(package(document, Some(styles), Some(numbering))).unwrap();
    let ps = paragraphs(&doc.blocks);
    assert_eq!(ps[0].style.as_deref(), Some("heading 2"));
    assert_eq!(ps[0].heading, Some(2));
    assert!(ps[0].runs[0].bold);
    assert_eq!(ps[0].runs[0].color.as_deref(), Some("#1F2937"));
    let mark = |level, numbered| Some(ListMark { level, numbered });
    assert_eq!(ps[1].list, mark(0, false));
    assert_eq!(ps[2].list, mark(1, true));
    assert_eq!(ps[3].list, mark(0, false));
    assert_eq!(ps[4].list, None);
    assert_eq!(
        ps[5].runs,
        vec![
            Run {
                bold: true,
                color: Some("#C00000".into()),
                ..run("Strong")
            },
            run(" not bold"),
        ]
    );
    assert_eq!(ps[6].heading, Some(1));
}

#[test]
fn skips_deleted_text_and_reads_links_fields_and_content_controls() {
    let document = r#"
      <w:sdt><w:sdtContent>
        <w:p>
          <w:r><w:t xml:space="preserve">Kept </w:t></w:r>
          <w:del><w:r><w:delText>deleted </w:delText></w:r></w:del>
          <w:ins><w:r><w:t xml:space="preserve">inserted </w:t></w:r></w:ins>
          <w:hyperlink><w:r><w:t>link</w:t></w:r></w:hyperlink>
          <w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText>PAGE</w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>7</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>
          <w:r><w:tab/><w:t>tabbed</w:t></w:r>
        </w:p>
      </w:sdtContent></w:sdt>"#;
    let doc = read_from(package(document, None, None)).unwrap();
    assert_eq!(
        paragraphs(&doc.blocks)[0].runs,
        vec![run("Kept inserted link7\ttabbed")]
    );
}

#[test]
fn keeps_nested_tables_inside_their_cell() {
    let document = r#"<w:tbl><w:tr><w:tc>
        <w:p><w:r><w:t>Outer</w:t></w:r></w:p>
        <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Inner</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
      </w:tc></w:tr></w:tbl>"#;
    let doc = read_from(package(document, None, None)).unwrap();
    let Block::Table(outer) = &doc.blocks[0] else {
        panic!("expected a table");
    };
    let cell = &outer.rows[0][0];
    assert_eq!(cell.len(), 2);
    assert!(matches!(&cell[1], Block::Table(inner) if inner.rows.len() == 1));
}

#[test]
fn says_plainly_when_the_file_is_not_a_word_document() {
    let error = read_from(Cursor::new(b"not a zip".to_vec())).unwrap_err();
    assert!(matches!(error, DocxError::NotDocument));
    assert!(error.to_string().contains("save it as .docx"));
}

#[test]
fn serialises_for_the_editor_in_camel_case_without_empty_fields() {
    let doc = read_from(package(
        r#"<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>Hi</w:t></w:r></w:p>"#,
        None,
        None,
    ))
    .unwrap();
    assert_eq!(
        serde_json::to_string(&doc).unwrap(),
        r#"{"blocks":[{"type":"paragraph","rightToLeft":true,"runs":[{"text":"Hi"}]}]}"#
    );
}

#[test]
fn the_writers_guide_is_read_from_the_markdown_in_both_languages() {
    let guide = haoua_docx::guide_page();
    assert!(guide.title.starts_with("Writing a course script"));
    assert!(guide.arabic_title.contains("كتابة"));
    assert!(guide.markers.len() >= 10);
    assert!(
        guide
            .markers
            .iter()
            .all(|[marker, en, ar]| marker.starts_with('[') && !en.is_empty() && !ar.is_empty())
    );
    assert_eq!(guide.example.len(), 3);
}

#[test]
fn the_script_template_reads_back_as_a_two_column_table_with_every_marker() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("Script template.dotx");
    haoua_docx::write_script_template(&path).unwrap();
    let doc = haoua_docx::read_document(&path).unwrap();
    let tables: Vec<_> = doc
        .blocks
        .iter()
        .filter_map(|block| match block {
            Block::Table(table) => Some(table),
            Block::Paragraph(_) => None,
        })
        .collect();
    // The guide page's two tables come first, captioned so the importer passes over them.
    assert_eq!(tables.len(), 3);
    assert!(
        tables[..2]
            .iter()
            .all(|table| table.caption.as_deref() == Some(haoua_docx::GUIDE_CAPTION))
    );
    let guide = haoua_docx::guide_page();
    assert_eq!(tables[0].rows.len(), guide.markers.len() + 1);
    assert_eq!(tables[1].rows.len(), guide.example.len() + 1);
    let table = tables[2];
    assert_eq!(table.caption, None);
    assert!(table.rows.iter().all(|row| row.len() == 2));
    let text = |column: usize| -> String {
        table
            .rows
            .iter()
            .flat_map(|row| paragraphs(&row[column]))
            .map(|p| p.runs.iter().map(|r| r.text.as_str()).collect::<String>())
            .collect::<Vec<_>>()
            .join("\n")
    };
    for marker in [
        "[SLIDE]",
        "[SCREEN]",
        "[VO]",
        "[Q]",
        "[A]",
        "[B]",
        "[CORRECT]",
        "[SCENARIO]",
        "[OPTION A]",
        "[OUTCOME A]",
        "[PASS]",
    ] {
        assert!(text(0).contains(marker), "English column lacks {marker}");
        assert!(text(1).contains(marker), "Arabic column lacks {marker}");
    }
    // The Arabic column reads right to left.
    let arabic = paragraphs(&table.rows[1][1])[0];
    assert!(arabic.right_to_left);
}

#[test]
fn keeps_a_hyperlink_and_a_hyperlink_field_but_not_a_link_within_the_document() {
    let document = r#"
      <w:p xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <w:r><w:t xml:space="preserve">Read </w:t></w:r>
        <w:hyperlink r:id="rId9"><w:r><w:t>the policy</w:t></w:r></w:hyperlink>
        <w:r><w:t xml:space="preserve">, ask </w:t></w:r>
        <w:fldSimple w:instr=' HYPERLINK "mailto:it@example.com" '><w:r><w:t>IT</w:t></w:r></w:fldSimple>
        <w:hyperlink w:anchor="top"><w:r><w:t xml:space="preserve"> or go up</w:t></w:r></w:hyperlink>
      </w:p>"#;
    let rels = r#"<Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/policy?a=1&amp;b=2" TargetMode="External"/>"#;
    let doc = read_from(package_with(document, None, None, rels)).unwrap();
    let paragraph = paragraphs(&doc.blocks)[0];
    assert_eq!(
        paragraph.runs,
        vec![
            run("Read "),
            Run {
                link: Some("https://example.com/policy?a=1&b=2".into()),
                ..run("the policy")
            },
            run(", ask "),
            Run {
                link: Some("mailto:it@example.com".into()),
                ..run("IT")
            },
            run(" or go up"),
        ]
    );
}
