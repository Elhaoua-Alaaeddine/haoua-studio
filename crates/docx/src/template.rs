//! The Word template (.dotx) for the writing convention (stage K, ADR 0017): a first page
//! with the writers' guide in English and Arabic, then the two-column English | Arabic table
//! set up, the Arabic column right to left, and a sample of every marker. Written from code,
//! and the guide page from `docs/guides/script-writing.md`, so neither drifts.

use std::fs::File;
use std::io::Write;
use std::path::Path;

use zip::ZipWriter;
use zip::write::SimpleFileOptions;

use crate::DocxError;

/// One slide of the sample: its header row, then its script row, as (English, Arabic) lines.
type SampleSlide = (
    (&'static str, &'static str),
    &'static [(&'static str, &'static str)],
);

const SAMPLE: &[SampleSlide] = &[
    (
        ("[SLIDE] Introduction", "[SLIDE] مقدمة"),
        &[
            (
                "[SCREEN] Spot a phishing email",
                "[SCREEN] اكتشف رسالة التصيّد",
            ),
            (
                "[VO] Every day, attackers send emails that look real.",
                "[VO] يرسل المهاجمون كل يوم رسائل تبدو حقيقية.",
            ),
            (
                "[VO] In this module you will learn three warning signs.",
                "[VO] ستتعلم في هذه الوحدة ثلاث علامات تحذيرية.",
            ),
        ],
    ),
    (
        ("[SLIDE] Question 1", "[SLIDE] السؤال 1"),
        &[
            (
                "[Q] What should you do with an unexpected link?",
                "[Q] ماذا تفعل برابط غير متوقع؟",
            ),
            (
                "[A] Click it to see where it goes",
                "[A] انقر عليه لترى إلى أين يأخذك",
            ),
            (
                "[B] Report it to {ITSupportEmail}",
                "[B] أبلغ عنه عبر {ITSupportEmail}",
            ),
            ("[CORRECT] B", "[CORRECT] B"),
        ],
    ),
    (
        ("[SLIDE] What would you do?", "[SLIDE] ماذا ستفعل؟"),
        &[
            (
                "[SCENARIO] {ClientName}'s finance team gets an urgent payment request from the \"CEO\".",
                "[SCENARIO] يتلقى فريق المالية في {ClientName} طلب دفع عاجلاً من \"المدير التنفيذي\".",
            ),
            ("[OPTION A] Pay at once", "[OPTION A] الدفع فوراً"),
            (
                "[OPTION B] Call the CEO to check",
                "[OPTION B] الاتصال بالمدير للتأكد",
            ),
            (
                "[OUTCOME A] The money goes to the attacker.",
                "[OUTCOME A] تذهب الأموال إلى المهاجم.",
            ),
            (
                "[OUTCOME B] The CEO never sent it. The fraud is stopped.",
                "[OUTCOME B] لم يرسل المدير الطلب، وتوقف الاحتيال.",
            ),
        ],
    ),
    (
        ("[SLIDE] Your result", "[SLIDE] نتيجتك"),
        &[("[PASS] 80%", "[PASS] 80%")],
    ),
];

const NOTE: &[&str] = &[
    "One row per slide: English on the left, Arabic on the right. The first page explains the markers.",
    "Write company details as placeholders, such as {ClientName}, never the client's name.",
    "Replace the sample rows with your own. Only this table is imported; the guide page and this note can stay.",
];

/// The writers' guide, the source of the template's first page.
const GUIDE: &str = include_str!("../../../docs/guides/script-writing.md");

/// The caption the guide page's tables carry, so the importer passes over them.
pub const GUIDE_CAPTION: &str = "Haoua script guide";

/// The guide's headings and two tables, as the first page shows them.
pub struct GuidePage {
    pub title: String,
    pub arabic_title: String,
    /// Marker, what follows it in English, the same in Arabic.
    pub markers: Vec<[String; 3]>,
    /// English, Arabic.
    pub example: Vec<[String; 2]>,
}

/// The rows of the Markdown table under `## heading`, cells without their code marks.
fn guide_table(heading: &str) -> Vec<Vec<String>> {
    let Some(start) = GUIDE.find(&format!("\n## {heading}\n")) else {
        return Vec::new();
    };
    GUIDE[start..]
        .lines()
        .skip(1)
        .skip_while(|line| !line.starts_with('|'))
        .take_while(|line| line.starts_with('|'))
        .skip(2)
        .map(|line| {
            line.trim_matches('|')
                .split(" | ")
                .map(|cell| cell.trim().replace('`', ""))
                .collect()
        })
        .collect()
}

pub fn guide_page() -> GuidePage {
    let title = GUIDE
        .lines()
        .find_map(|line| line.strip_prefix("# "))
        .unwrap_or_default()
        .to_string();
    let arabic_title = GUIDE
        .lines()
        .find_map(|line| {
            line.strip_prefix("**")
                .and_then(|rest| rest.strip_suffix("**"))
        })
        .unwrap_or_default()
        .to_string();
    let markers = guide_table("Markers")
        .into_iter()
        .filter_map(|row| {
            Some([
                row.first()?.clone(),
                row.get(1)?.clone(),
                row.get(2)?.clone(),
            ])
        })
        .collect();
    let example = guide_table("Example")
        .into_iter()
        .filter_map(|row| Some([row.first()?.clone(), row.get(1)?.clone()]))
        .collect();
    GuidePage {
        title,
        arabic_title,
        markers,
        example,
    }
}

fn escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

fn paragraph(text: &str, arabic: bool, bold: bool) -> String {
    let ppr = if arabic {
        "<w:pPr><w:bidi/></w:pPr>"
    } else {
        ""
    };
    let mut rpr = String::new();
    if bold {
        rpr.push_str("<w:b/><w:bCs/>");
    }
    if arabic {
        rpr.push_str("<w:rtl/><w:lang w:bidi=\"ar-SA\"/>");
    }
    let rpr = if rpr.is_empty() {
        String::new()
    } else {
        format!("<w:rPr>{rpr}</w:rPr>")
    };
    format!(
        "<w:p>{ppr}<w:r>{rpr}<w:t xml:space=\"preserve\">{}</w:t></w:r></w:p>",
        escape(text)
    )
}

fn cell(lines: &[&str], arabic: bool, bold: bool) -> String {
    sized_cell(lines, arabic, bold, 4680)
}

fn sized_cell(lines: &[&str], arabic: bool, bold: bool, width: u32) -> String {
    let body: String = lines
        .iter()
        .map(|line| paragraph(line, arabic, bold))
        .collect();
    format!("<w:tc><w:tcPr><w:tcW w:w=\"{width}\" w:type=\"dxa\"/></w:tcPr>{body}</w:tc>")
}

/// A table of the guide page: one row of cells per row, each `(text, arabic, width)`.
fn guide_table_xml(rows: &[Vec<(&str, bool)>], widths: &[u32], header: bool) -> String {
    let grid: String = widths
        .iter()
        .map(|width| format!("<w:gridCol w:w=\"{width}\"/>"))
        .collect();
    let mut xml = format!(
        "<w:tbl><w:tblPr><w:tblStyle w:val=\"TableGrid\"/><w:tblW w:w=\"9360\" w:type=\"dxa\"/>\
         <w:tblCaption w:val=\"{GUIDE_CAPTION}\"/></w:tblPr><w:tblGrid>{grid}</w:tblGrid>"
    );
    for (index, row) in rows.iter().enumerate() {
        let bold = header && index == 0;
        xml.push_str(if bold {
            "<w:tr><w:trPr><w:tblHeader/></w:trPr>"
        } else {
            "<w:tr>"
        });
        for ((text, arabic), width) in row.iter().zip(widths) {
            xml.push_str(&sized_cell(&[text], *arabic, bold, *width));
        }
        xml.push_str("</w:tr>");
    }
    xml.push_str("</w:tbl>");
    xml
}

/// The first page: the guide's title in both languages, its marker table and its example.
fn guide_page_xml() -> String {
    let guide = guide_page();
    let mut xml = paragraph(&guide.title, false, true);
    xml.push_str(&paragraph(&guide.arabic_title, true, true));
    let mut markers = vec![vec![
        ("Marker", false),
        ("What follows it", false),
        ("ما يليه", true),
    ]];
    for [marker, english, arabic] in &guide.markers {
        markers.push(vec![
            (marker.as_str(), false),
            (english.as_str(), false),
            (arabic.as_str(), true),
        ]);
    }
    xml.push_str(&guide_table_xml(&markers, &[2400, 3480, 3480], true));
    xml.push_str(&paragraph("Example / مثال", false, true));
    let mut example = vec![vec![("English", false), ("العربية", true)]];
    for [english, arabic] in &guide.example {
        example.push(vec![(english.as_str(), false), (arabic.as_str(), true)]);
    }
    xml.push_str(&guide_table_xml(&example, &[4680, 4680], true));
    // The script starts on the next page.
    xml.push_str("<w:p><w:r><w:br w:type=\"page\"/></w:r></w:p>");
    xml
}

fn row(english: &[&str], arabic: &[&str], header: bool) -> String {
    let trpr = if header {
        "<w:trPr><w:tblHeader/></w:trPr>"
    } else {
        ""
    };
    format!(
        "<w:tr>{trpr}{}{}</w:tr>",
        cell(english, false, header),
        cell(arabic, true, header)
    )
}

const W: &str = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

fn document() -> String {
    let mut body = guide_page_xml();
    body.push_str(&paragraph("Course script", false, true));
    for line in NOTE {
        body.push_str(&paragraph(line, false, false));
    }
    body.push_str(
        "<w:tbl><w:tblPr><w:tblStyle w:val=\"TableGrid\"/><w:tblW w:w=\"9360\" w:type=\"dxa\"/></w:tblPr>\
         <w:tblGrid><w:gridCol w:w=\"4680\"/><w:gridCol w:w=\"4680\"/></w:tblGrid>",
    );
    body.push_str(&row(&["English"], &["العربية"], true));
    for ((header_en, header_ar), lines) in SAMPLE {
        body.push_str(&row(&[header_en], &[header_ar], false));
        let english: Vec<&str> = lines.iter().map(|(en, _)| *en).collect();
        let arabic: Vec<&str> = lines.iter().map(|(_, ar)| *ar).collect();
        body.push_str(&row(&english, &arabic, false));
    }
    body.push_str("</w:tbl><w:p/>");
    body.push_str(
        "<w:sectPr><w:pgSz w:w=\"12240\" w:h=\"15840\"/>\
         <w:pgMar w:top=\"1440\" w:right=\"1440\" w:bottom=\"1440\" w:left=\"1440\" w:header=\"720\" w:footer=\"720\" w:gutter=\"0\"/></w:sectPr>",
    );
    format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\
         <w:document xmlns:w=\"{W}\"><w:body>{body}</w:body></w:document>"
    )
}

fn styles() -> String {
    format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\
         <w:styles xmlns:w=\"{W}\">\
         <w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii=\"Calibri\" w:hAnsi=\"Calibri\" w:cs=\"Arial\"/>\
         <w:sz w:val=\"22\"/><w:szCs w:val=\"22\"/></w:rPr></w:rPrDefault>\
         <w:pPrDefault><w:pPr><w:spacing w:after=\"120\"/></w:pPr></w:pPrDefault></w:docDefaults>\
         <w:style w:type=\"paragraph\" w:default=\"1\" w:styleId=\"Normal\"><w:name w:val=\"Normal\"/></w:style>\
         <w:style w:type=\"table\" w:default=\"1\" w:styleId=\"TableNormal\"><w:name w:val=\"Normal Table\"/></w:style>\
         <w:style w:type=\"table\" w:styleId=\"TableGrid\"><w:name w:val=\"Table Grid\"/><w:basedOn w:val=\"TableNormal\"/>\
         <w:tblPr><w:tblBorders>\
         <w:top w:val=\"single\" w:sz=\"4\" w:space=\"0\" w:color=\"auto\"/><w:left w:val=\"single\" w:sz=\"4\" w:space=\"0\" w:color=\"auto\"/>\
         <w:bottom w:val=\"single\" w:sz=\"4\" w:space=\"0\" w:color=\"auto\"/><w:right w:val=\"single\" w:sz=\"4\" w:space=\"0\" w:color=\"auto\"/>\
         <w:insideH w:val=\"single\" w:sz=\"4\" w:space=\"0\" w:color=\"auto\"/><w:insideV w:val=\"single\" w:sz=\"4\" w:space=\"0\" w:color=\"auto\"/>\
         </w:tblBorders><w:tblCellMar><w:left w:w=\"108\" w:type=\"dxa\"/><w:right w:w=\"108\" w:type=\"dxa\"/></w:tblCellMar></w:tblPr></w:style>\
         </w:styles>"
    )
}

const CONTENT_TYPES: &str = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\
<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\">\
<Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/>\
<Default Extension=\"xml\" ContentType=\"application/xml\"/>\
<Override PartName=\"/word/document.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml\"/>\
<Override PartName=\"/word/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml\"/>\
</Types>";

const PACKAGE_RELS: &str = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\
<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">\
<Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"word/document.xml\"/>\
</Relationships>";

const DOCUMENT_RELS: &str = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\
<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">\
<Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles\" Target=\"styles.xml\"/>\
</Relationships>";

/// Writes the script template to `path` (a .dotx). Opening it in Word starts a new script.
pub fn write_script_template(path: &Path) -> Result<(), DocxError> {
    let mut zip = ZipWriter::new(File::create(path)?);
    let options = SimpleFileOptions::default();
    let parts = [
        ("[Content_Types].xml", CONTENT_TYPES.to_string()),
        ("_rels/.rels", PACKAGE_RELS.to_string()),
        ("word/_rels/document.xml.rels", DOCUMENT_RELS.to_string()),
        ("word/document.xml", document()),
        ("word/styles.xml", styles()),
    ];
    for (name, text) in parts {
        zip.start_file(name, options)
            .map_err(|error| DocxError::Damaged(error.to_string()))?;
        zip.write_all(text.as_bytes())?;
    }
    zip.finish()
        .map_err(|error| DocxError::Damaged(error.to_string()))?;
    Ok(())
}
