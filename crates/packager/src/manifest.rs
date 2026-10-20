//! The files that tell an LMS what the package is: imsmanifest.xml and the launch page.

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
