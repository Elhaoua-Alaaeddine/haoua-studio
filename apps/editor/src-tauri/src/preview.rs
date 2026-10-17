//! The `haoua-preview` protocol (ADR 0010). It serves the editor's preview page, the player
//! bundle, its fonts and the open project's pictures from an origin of their own, with
//! headers that sandbox the page: it can't reach the editor's page, storage or commands, and
//! it can't send any request.

use std::fs;
use std::path::{Path, PathBuf};

use haoua_packager::preview::{
    FONT_HEADER, PREVIEW_HEADERS, PreviewFile, content_type, preview_page, route,
};
use haoua_store::manifest::ASSETS_DIR;
use haoua_store::paths::resolve_in_project;
use tauri::http::{Method, Request, Response, StatusCode, header::CONTENT_TYPE};
use tauri::{AppHandle, Manager, Runtime};

use crate::project::AppState;

/// Served as `http://haoua-preview.localhost/` on Windows.
pub const SCHEME: &str = "haoua-preview";

/// Where the player bundle and its fonts are read from.
pub struct PreviewDirs {
    pub player: PathBuf,
    pub fonts: PathBuf,
}

impl PreviewDirs {
    /// Debug builds read the repo's player, so a rebuilt bundle shows on the next preview;
    /// release builds read the copies bundled as resources (tauri.release.conf.json).
    pub fn for_app<R: Runtime>(app: &AppHandle<R>) -> Self {
        if cfg!(debug_assertions) {
            let repo = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..");
            Self {
                player: repo.join("packages/player/dist"),
                fonts: repo.join("packages/player/fonts"),
            }
        } else {
            let resources = app.path().resource_dir().unwrap_or_default();
            Self {
                player: resources.join("player"),
                fonts: resources.join("fonts"),
            }
        }
    }
}

/// Answers a request from the preview frame.
pub fn handle<R: Runtime>(app: &AppHandle<R>, request: &Request<Vec<u8>>) -> Response<Vec<u8>> {
    let root = app.state::<AppState>().project_root();
    serve(
        request.method(),
        request.uri().path(),
        &PreviewDirs::for_app(app),
        root.as_deref(),
    )
}

/// Answers one request. Every answer, errors included, carries the sandboxing headers.
pub fn serve(
    method: &Method,
    path: &str,
    dirs: &PreviewDirs,
    project_root: Option<&Path>,
) -> Response<Vec<u8>> {
    if method != Method::GET {
        return reply(
            StatusCode::METHOD_NOT_ALLOWED,
            Vec::new(),
            "text/plain",
            false,
        );
    }
    let found = match route(path) {
        Some(PreviewFile::Page) => Some((preview_page().into_bytes(), "index.html".into(), false)),
        Some(PreviewFile::Player(name)) => read(&dirs.player.join(name), name.into(), false),
        Some(PreviewFile::Font(name)) => read(&dirs.fonts.join(&name), name, true),
        Some(PreviewFile::Asset(key)) => project_root
            .and_then(|root| resolve_in_project(root, &format!("{ASSETS_DIR}/{key}")).ok())
            .and_then(|file| read(&file, key, false)),
        None => None,
    };
    match found {
        Some((bytes, name, font)) => reply(StatusCode::OK, bytes, content_type(&name), font),
        None => reply(StatusCode::NOT_FOUND, Vec::new(), "text/plain", false),
    }
}

fn read(file: &Path, name: String, font: bool) -> Option<(Vec<u8>, String, bool)> {
    fs::read(file).ok().map(|bytes| (bytes, name, font))
}

fn reply(status: StatusCode, body: Vec<u8>, kind: &str, font: bool) -> Response<Vec<u8>> {
    let mut response = Response::new(body);
    *response.status_mut() = status;
    let headers = response.headers_mut();
    let extra = font.then_some(FONT_HEADER);
    for (name, value) in PREVIEW_HEADERS.iter().copied().chain(extra) {
        if let Ok(value) = value.parse() {
            headers.insert(name, value);
        }
    }
    if let Ok(value) = kind.parse() {
        headers.insert(CONTENT_TYPE, value);
    }
    response
}

#[cfg(test)]
mod tests {
    use super::*;
    use haoua_packager::preview::PREVIEW_CSP;

    const KEY: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef.png";

    fn setup() -> (tempfile::TempDir, PreviewDirs, PathBuf) {
        let temp = tempfile::tempdir().unwrap();
        let dirs = PreviewDirs {
            player: temp.path().join("player"),
            fonts: temp.path().join("fonts"),
        };
        let project = temp.path().join("Course");
        fs::create_dir_all(&dirs.player).unwrap();
        fs::create_dir_all(&dirs.fonts).unwrap();
        fs::create_dir_all(project.join(ASSETS_DIR)).unwrap();
        fs::write(dirs.player.join("haoua-player.js"), "player").unwrap();
        fs::create_dir_all(dirs.fonts.join("tajawal")).unwrap();
        fs::write(dirs.fonts.join("tajawal/tajawal.woff2"), "font").unwrap();
        fs::write(project.join(ASSETS_DIR).join(KEY), "picture").unwrap();
        fs::write(project.join("Course.haoua"), "manifest").unwrap();
        (temp, dirs, project)
    }

    fn csp(response: &Response<Vec<u8>>) -> &str {
        response.headers()["Content-Security-Policy"]
            .to_str()
            .unwrap()
    }

    #[test]
    fn serves_the_page_player_fonts_and_pictures_with_the_sandbox() {
        let (_temp, dirs, project) = setup();
        let get = |path: &str| serve(&Method::GET, path, &dirs, Some(&project));

        let page = get("/index.html");
        assert_eq!(page.status(), StatusCode::OK);
        assert_eq!(csp(&page), PREVIEW_CSP);
        assert!(String::from_utf8_lossy(page.body()).contains(r#"data-lms="preview""#));

        assert_eq!(get("/haoua-player.js").body(), b"player");
        let font = get("/fonts/tajawal/tajawal.woff2");
        assert_eq!(font.headers()["Access-Control-Allow-Origin"], "*");
        assert_eq!(font.headers()[CONTENT_TYPE], "font/woff2");
        let picture = get(&format!("/assets/{KEY}"));
        assert_eq!(picture.body(), b"picture");
        assert_eq!(picture.headers()[CONTENT_TYPE], "image/png");
        assert!(
            !picture
                .headers()
                .contains_key("Access-Control-Allow-Origin")
        );
    }

    #[test]
    fn refuses_other_files_methods_and_pictures_with_no_project_open() {
        let (_temp, dirs, project) = setup();
        for path in [
            "/Course.haoua",
            "/assets/../Course.haoua",
            "/fonts/../../Course/x",
        ] {
            let response = serve(&Method::GET, path, &dirs, Some(&project));
            assert_eq!(response.status(), StatusCode::NOT_FOUND, "{path}");
            // The sandbox holds on errors too.
            assert_eq!(csp(&response), PREVIEW_CSP);
        }
        let post = serve(&Method::POST, "/index.html", &dirs, Some(&project));
        assert_eq!(post.status(), StatusCode::METHOD_NOT_ALLOWED);
        let closed = serve(&Method::GET, &format!("/assets/{KEY}"), &dirs, None);
        assert_eq!(closed.status(), StatusCode::NOT_FOUND);
        let missing = serve(&Method::GET, "/haoua-player.css", &dirs, Some(&project));
        assert_eq!(missing.status(), StatusCode::NOT_FOUND);
    }
}
