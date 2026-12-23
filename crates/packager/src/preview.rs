//! The preview page (ADR 0010): what the editor's preview frame loads, from an origin of its
//! own (the `haoua-preview` protocol in the app, a static server in the end-to-end tests).
//! It is a published package without its course: the same player bundle and fonts, started
//! in preview mode, with the course sent in by the editor as a message.
//!
//! The app and the tests serve the same page with the same headers, both from here.

use std::fs;
use std::io;
use std::path::Path;

use crate::manifest::index_html;

/// The Content-Security-Policy of every preview response.
///
/// - `sandbox allow-scripts` makes the page an opaque origin however it is loaded, even if
///   the frame's own `sandbox` attribute were dropped: it can't reach the editor's page, its
///   storage or its app commands.
/// - `connect-src 'none'` stops it from sending any request of its own, the app's command
///   channel included.
/// - Scripts, styles, fonts and pictures load only from the preview's own address; pictures
///   the editor hands over as files arrive as `blob:` URLs.
pub const PREVIEW_CSP: &str = "sandbox allow-scripts; default-src 'none'; \
script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; \
media-src 'self' blob:; font-src 'self'; connect-src 'none'; frame-src 'none'; \
worker-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'";

/// Headers on every preview response, the content type aside.
pub const PREVIEW_HEADERS: [(&str, &str); 4] = [
    ("Content-Security-Policy", PREVIEW_CSP),
    ("X-Content-Type-Options", "nosniff"),
    ("Referrer-Policy", "no-referrer"),
    // A rebuilt player or a replaced picture shows on the next run.
    ("Cache-Control", "no-store"),
];

/// Fonts load with CORS, and the sandboxed page's origin is opaque, so font responses allow
/// any origin. Nothing else needs it.
pub const FONT_HEADER: (&str, &str) = ("Access-Control-Allow-Origin", "*");

/// The page itself: the package's index.html, with the player started in preview mode.
pub fn preview_page() -> String {
    index_html("Preview", "preview", &[])
}

/// What a preview path refers to. Nothing else is served.
#[derive(Debug, PartialEq, Eq)]
pub enum PreviewFile {
    /// `/` or `/index.html`.
    Page,
    /// `/haoua-player.js` or `/haoua-player.css`, from the player bundle folder.
    Player(&'static str),
    /// `/fonts/<name>` or `/fonts/<family>/<name>`, as fonts.css refers to them.
    Font(String),
    /// `/assets/<sha256>.<ext>`, a picture of the open project.
    Asset(String),
}

/// Maps a request path to the file it asks for, refusing anything outside the list.
pub fn route(path: &str) -> Option<PreviewFile> {
    match path {
        "/" | "/index.html" => return Some(PreviewFile::Page),
        "/haoua-player.js" => return Some(PreviewFile::Player("haoua-player.js")),
        "/haoua-player.css" => return Some(PreviewFile::Player("haoua-player.css")),
        _ => {}
    }
    if let Some(name) = path.strip_prefix("/fonts/") {
        // fonts.css at the top, each family's files one folder down.
        let parts: Vec<&str> = name.split('/').collect();
        let plain = parts.len() <= 2 && parts.iter().all(|part| is_plain_file_name(part));
        return plain.then(|| PreviewFile::Font(name.to_string()));
    }
    if let Some(key) = path.strip_prefix("/assets/") {
        return is_asset_key(key).then(|| PreviewFile::Asset(key.to_string()));
    }
    None
}

/// Whether a served file is a font, which loads with CORS: the course fonts, and an added
/// language's font file among the project's assets (ADR 0053).
pub fn is_font(name: &str) -> bool {
    content_type(name).starts_with("font/")
}

/// The content type for a served file name.
pub fn content_type(name: &str) -> &'static str {
    let extension = name
        .rsplit_once('.')
        .map(|(_, ext)| ext.to_ascii_lowercase());
    match extension.as_deref() {
        Some("html") => "text/html; charset=utf-8",
        Some("js") => "text/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("woff2") => "font/woff2",
        Some("woff") => "font/woff",
        Some("ttf") => "font/ttf",
        Some("otf") => "font/otf",
        Some("txt") => "text/plain; charset=utf-8",
        Some("png") => "image/png",
        Some("jpg" | "jpeg") => "image/jpeg",
        Some("gif") => "image/gif",
        Some("webp") => "image/webp",
        Some("svg") => "image/svg+xml",
        Some("mp3") => "audio/mpeg",
        Some("m4a") => "audio/mp4",
        Some("wav") => "audio/wav",
        Some("mp4") => "video/mp4",
        Some("vtt") => "text/vtt; charset=utf-8",
        _ => "application/octet-stream",
    }
}

/// Writes the preview page and its files into `out_dir`, plus `_headers.json` with the
/// headers a static server must send. The end-to-end tests serve the preview this way.
pub fn write_preview_dir(player_dir: &Path, fonts_dir: &Path, out_dir: &Path) -> io::Result<()> {
    let fonts_out = out_dir.join("fonts");
    fs::create_dir_all(&fonts_out)?;
    fs::write(out_dir.join("index.html"), preview_page())?;
    for name in ["haoua-player.js", "haoua-player.css"] {
        fs::copy(player_dir.join(name), out_dir.join(name))?;
    }
    copy_folder(fonts_dir, &fonts_out, 1)?;
    let headers: serde_json::Map<String, serde_json::Value> = PREVIEW_HEADERS
        .iter()
        .map(|(name, value)| ((*name).to_string(), (*value).into()))
        .collect();
    let file = serde_json::json!({
        "all": headers,
        "fonts": { FONT_HEADER.0: FONT_HEADER.1 },
    });
    fs::write(
        out_dir.join("_headers.json"),
        serde_json::to_string_pretty(&file).map_err(io::Error::other)?,
    )
}

/// Copies the files of `from` into `to`, and of its subfolders down to `depth` levels.
fn copy_folder(from: &Path, to: &Path, depth: usize) -> io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let kind = entry.file_type()?;
        if kind.is_file() {
            fs::copy(entry.path(), to.join(entry.file_name()))?;
        } else if kind.is_dir() && depth > 0 {
            copy_folder(&entry.path(), &to.join(entry.file_name()), depth - 1)?;
        }
    }
    Ok(())
}

/// One file name of letters, digits, `-`, `_` and dots, not starting with a dot.
fn is_plain_file_name(name: &str) -> bool {
    !name.is_empty()
        && !name.starts_with('.')
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
}

/// `<64 lowercase hex>.<1 to 5 lowercase letters or digits>`, as the store names assets.
fn is_asset_key(key: &str) -> bool {
    let Some((hash, ext)) = key.split_once('.') else {
        return false;
    };
    hash.len() == 64
        && hash.chars().all(|c| matches!(c, '0'..='9' | 'a'..='f'))
        && (1..=5).contains(&ext.len())
        && ext
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
}

#[cfg(test)]
mod tests {
    use super::*;

    const KEY: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef.png";

    #[test]
    fn serves_only_the_page_the_player_its_fonts_and_project_pictures() {
        assert_eq!(route("/"), Some(PreviewFile::Page));
        assert_eq!(route("/index.html"), Some(PreviewFile::Page));
        assert_eq!(
            route("/haoua-player.js"),
            Some(PreviewFile::Player("haoua-player.js"))
        );
        assert_eq!(
            route("/fonts/fonts.css"),
            Some(PreviewFile::Font("fonts.css".into()))
        );
        assert_eq!(
            route("/fonts/tajawal/tajawal-arabic-400-normal.woff2"),
            Some(PreviewFile::Font(
                "tajawal/tajawal-arabic-400-normal.woff2".into()
            ))
        );
        assert_eq!(
            route(&format!("/assets/{KEY}")),
            Some(PreviewFile::Asset(KEY.into()))
        );
    }

    #[test]
    fn refuses_everything_else() {
        for path in [
            "/course.json",
            "/fonts/",
            "/fonts/../haoua-player.js",
            "/fonts/a/b/font.woff2",
            "/fonts/tajawal/../fonts.css",
            "/fonts/tajawal/",
            "/fonts//font.woff2",
            "/fonts/.hidden",
            "/fonts/a%2F..",
            "/assets/picture.png",
            "/assets/../../Course.haoua",
            &format!("/assets/{KEY}/x"),
            &format!("/assets/{}", KEY.to_uppercase()),
            "/assets/0123.png",
            "/haoua-player.js/..",
            "/imsmanifest.xml",
        ] {
            assert_eq!(route(path), None, "{path}");
        }
    }

    #[test]
    fn the_page_is_sandboxed_and_can_send_nothing() {
        assert!(PREVIEW_CSP.starts_with("sandbox allow-scripts;"));
        assert!(!PREVIEW_CSP.contains("allow-same-origin"));
        assert!(PREVIEW_CSP.contains("connect-src 'none'"));
        assert!(PREVIEW_CSP.contains("default-src 'none'"));
        assert!(!PREVIEW_CSP.contains("unsafe-eval"));
        let page = preview_page();
        assert!(page.contains(r#"<script src="haoua-player.js" data-lms="preview"></script>"#));
        // No inline script: the page runs only the player bundle.
        assert_eq!(page.matches("<script").count(), 1);
    }

    #[test]
    fn writes_the_page_its_files_and_headers_for_a_static_server() {
        let temp = tempfile::tempdir().unwrap();
        let player = temp.path().join("player");
        let fonts = temp.path().join("fonts");
        fs::create_dir_all(&player).unwrap();
        fs::create_dir_all(&fonts).unwrap();
        fs::write(player.join("haoua-player.js"), "js").unwrap();
        fs::write(player.join("haoua-player.css"), "css").unwrap();
        fs::write(fonts.join("fonts.css"), "@font-face{}").unwrap();
        fs::create_dir_all(fonts.join("tajawal")).unwrap();
        fs::write(fonts.join("tajawal/tajawal.woff2"), "woff2").unwrap();
        let out = temp.path().join("preview");
        write_preview_dir(&player, &fonts, &out).unwrap();
        assert!(
            fs::read_to_string(out.join("index.html"))
                .unwrap()
                .contains("preview")
        );
        assert_eq!(
            fs::read_to_string(out.join("fonts/fonts.css")).unwrap(),
            "@font-face{}"
        );
        assert_eq!(
            fs::read_to_string(out.join("fonts/tajawal/tajawal.woff2")).unwrap(),
            "woff2"
        );
        let headers: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(out.join("_headers.json")).unwrap()).unwrap();
        assert_eq!(headers["all"]["Content-Security-Policy"], PREVIEW_CSP);
        assert_eq!(headers["fonts"]["Access-Control-Allow-Origin"], "*");
    }

    #[test]
    fn names_content_types() {
        assert_eq!(content_type("index.html"), "text/html; charset=utf-8");
        assert_eq!(content_type("Tajawal.woff2"), "font/woff2");
        assert_eq!(content_type(KEY), "image/png");
        assert_eq!(content_type("x.JPG"), "image/jpeg");
        assert_eq!(content_type("clip.mp4"), "video/mp4");
        assert_eq!(content_type("noext"), "application/octet-stream");
    }
}
