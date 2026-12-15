//! The files that tell an LMS what the package is: imsmanifest.xml or cmi5.xml, and the launch
//! page.

use crate::{SCORM_12_SCHEMA_VERSION, SCORM_2004_SCHEMA_VERSION};

/// Escapes text for XML and HTML content and attribute values.
pub fn escape(text: &str) -> String {
    let mut escaped = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '&' => escaped.push_str("&amp;"),
            '<' => escaped.push_str("&lt;"),
            '>' => escaped.push_str("&gt;"),
            '"' => escaped.push_str("&quot;"),
            '\'' => escaped.push_str("&apos;"),
            _ => escaped.push(c),
        }
    }
    escaped
}

/// imsmanifest.xml for SCORM 1.2: one SCO launched from index.html, listing every file. No
/// mastery score: the course reports passed or failed itself, so the LMS must not recompute it.
pub fn scorm12_manifest(identifier: &str, title: &str, files: &[String]) -> String {
    let title = escape(title);
    let identifier = escape(identifier);
    let file_list: String = files
        .iter()
        .map(|file| format!("      <file href=\"{}\"/>\n", escape(file)))
        .collect();
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="{identifier}" version="1"
  xmlns="http://www.imsproject.org/xsd/imscp_rootv1p1p2"
  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_rootv1p2"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="http://www.imsproject.org/xsd/imscp_rootv1p1p2 imscp_rootv1p1p2.xsd http://www.imsglobal.org/xsd/imsmd_rootv1p2p1 imsmd_rootv1p2p1.xsd http://www.adlnet.org/xsd/adlcp_rootv1p2 adlcp_rootv1p2.xsd">
  <metadata>
    <schema>ADL SCORM</schema>
    <schemaversion>{SCORM_12_SCHEMA_VERSION}</schemaversion>
  </metadata>
  <organizations default="org">
    <organization identifier="org">
      <title>{title}</title>
      <item identifier="item" identifierref="resource" isvisible="true">
        <title>{title}</title>
      </item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="resource" type="webcontent" adlcp:scormtype="sco" href="index.html">
{file_list}    </resource>
  </resources>
</manifest>
"#
    )
}

/// imsmanifest.xml for SCORM 2004 4th edition: one SCO launched from index.html, listing
/// every file in the package. The course reports Passed/Failed itself, so no sequencing rules.
pub fn scorm2004_manifest(identifier: &str, title: &str, files: &[String]) -> String {
    let title = escape(title);
    let identifier = escape(identifier);
    let file_list: String = files
        .iter()
        .map(|file| format!("      <file href=\"{}\"/>\n", escape(file)))
        .collect();
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="{identifier}" version="1"
  xmlns="http://www.imsglobal.org/xsd/imscp_v1p1"
  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_v1p3"
  xmlns:adlseq="http://www.adlnet.org/xsd/adlseq_v1p3"
  xmlns:adlnav="http://www.adlnet.org/xsd/adlnav_v1p3"
  xmlns:imsss="http://www.imsglobal.org/xsd/imsss"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="http://www.imsglobal.org/xsd/imscp_v1p1 imscp_v1p1.xsd http://www.adlnet.org/xsd/adlcp_v1p3 adlcp_v1p3.xsd http://www.adlnet.org/xsd/adlseq_v1p3 adlseq_v1p3.xsd http://www.adlnet.org/xsd/adlnav_v1p3 adlnav_v1p3.xsd http://www.imsglobal.org/xsd/imsss imsss_v1p0.xsd">
  <metadata>
    <schema>ADL SCORM</schema>
    <schemaversion>{SCORM_2004_SCHEMA_VERSION}</schemaversion>
  </metadata>
  <organizations default="org">
    <organization identifier="org">
      <title>{title}</title>
      <item identifier="item" identifierref="resource">
        <title>{title}</title>
      </item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="resource" type="webcontent" adlcp:scormType="sco" href="index.html">
{file_list}    </resource>
  </resources>
</manifest>
"#
    )
}

/// One title in both languages, as cmi5's `langstring`s: each language that has text, under its
/// tag (a dialect's own, such as ar-AE, ADR 0053).
fn langstrings(en: &str, ar: &str, tags: (&str, &str)) -> String {
    let mut out = String::new();
    for (lang, text) in [(tags.0, en.trim()), (tags.1, ar.trim())] {
        if !text.is_empty() {
            out.push_str(&format!(
                "      <langstring lang=\"{lang}\">{}</langstring>
",
                escape(text)
            ));
        }
    }
    if out.is_empty() {
        out.push_str(
            "      <langstring lang=\"en\">Haoua course</langstring>
",
        );
    }
    out
}

/// What cmi5.xml needs from course.json's `tracking` section (ADR 0039).
#[derive(Debug, Clone, PartialEq)]
pub struct Cmi5Course {
    pub title_en: String,
    pub title_ar: String,
    /// The tags English and Arabic play under: "en" and "ar", or a dialect's (ADR 0053).
    pub tag_en: String,
    pub tag_ar: String,
    /// The course's IRI; the AU's is the same with `/au`.
    pub course_iri: String,
    pub move_on: String,
    pub mastery_score: Option<f64>,
    pub launch_method: String,
}

/// cmi5.xml (spec section 13): the course and its one AU, launched from index.html. Titles and
/// descriptions in English and Arabic; the description is the title, as the course has no other.
pub fn cmi5_xml(course: &Cmi5Course) -> String {
    let names = langstrings(
        &course.title_en,
        &course.title_ar,
        (&course.tag_en, &course.tag_ar),
    );
    let iri = escape(&course.course_iri);
    let mastery = course
        .mastery_score
        .map(|score| format!(" masteryScore=\"{score}\""))
        .unwrap_or_default();
    format!(
        r#"<?xml version="1.0" encoding="utf-8"?>
<courseStructure xmlns="https://w3id.org/xapi/profiles/cmi5/v1/CourseStructure.xsd">
  <course id="{iri}">
    <title>
{names}    </title>
    <description>
{names}    </description>
  </course>
  <au id="{iri}/au" moveOn="{move_on}"{mastery} launchMethod="{launch_method}">
    <title>
{names}    </title>
    <description>
{names}    </description>
    <url>index.html</url>
  </au>
</courseStructure>
"#,
        move_on = escape(&course.move_on),
        launch_method = escape(&course.launch_method),
    )
}

/// The page the LMS opens. The player bundle starts itself from the `data-lms` attribute,
/// so the page needs no inline script.
pub fn index_html(title: &str, lms: &str) -> String {
    let title = escape(title);
    format!(
        r#"<!doctype html>
<html lang="en" dir="ltr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>{title}</title>
    <link rel="stylesheet" href="fonts/fonts.css" />
    <link rel="stylesheet" href="haoua-player.css" />
    <style>
      html, body {{ margin: 0; height: 100%; background: #111827; }}
      #haoua-course {{ height: 100%; }}
    </style>
  </head>
  <body>
    <div id="haoua-course"></div>
    <script src="haoua-player.js" data-lms="{lms}"></script>
  </body>
</html>
"#
    )
}
