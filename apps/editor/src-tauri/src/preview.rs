//! The `haoua-preview` protocol (ADR 0010). It serves the editor's preview page, the player
//! bundle, its fonts and the open project's pictures from an origin of their own, with
//! headers that sandbox the page: it can't reach the editor's page, storage or commands, and
//! it can't send any request.

use std::fs;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

use haoua_packager::preview::{
    FONT_HEADER, PREVIEW_HEADERS, PreviewFile, content_type, is_font, preview_page, route,
};
use haoua_store::manifest::ASSETS_DIR;
use haoua_store::paths::resolve_in_project;
use tauri::http::{
    Method, Request, Response, StatusCode,
    header::{ACCEPT_RANGES, CONTENT_RANGE, CONTENT_TYPE, RANGE},
};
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
    let range = request
        .headers()
        .get(RANGE)
        .and_then(|value| value.to_str().ok());
    serve(
        request.method(),
        request.uri().path(),
        range,
        &PreviewDirs::for_app(app),
        root.as_deref(),
    )
}

/// The most one ranged answer carries. A video player asks for "the rest of the file"; it
/// gets this much and asks again, so a long video is never read into memory whole.
const RANGE_CHUNK: u64 = 4 * 1024 * 1024;

/// `bytes=start-end` or `bytes=start-`, as browsers ask for media. Anything else (several
/// ranges, a suffix range) is answered with the whole file, which is always allowed.
fn parse_range(header: &str, length: u64) -> Option<(u64, u64)> {
    let (start, end) = header.strip_prefix("bytes=")?.split_once('-')?;
    let start: u64 = start.trim().parse().ok()?;
    if start >= length {
        return None;
    }
    let last = length - 1;
    let end = match end.trim() {
        "" => last,
        end => end.parse::<u64>().ok()?.min(last),
    };
    (end >= start).then(|| (start, end.min(start + RANGE_CHUNK - 1)))
}

/// Part of one of the project's files (stage Y): what a video element asks for as it plays
/// and seeks.
fn read_range(file: &Path, start: u64, end: u64) -> Option<Vec<u8>> {
    let mut source = fs::File::open(file).ok()?;
    source.seek(SeekFrom::Start(start)).ok()?;
    let mut bytes = vec![0; usize::try_from(end - start + 1).ok()?];
    source.read_exact(&mut bytes).ok()?;
    Some(bytes)
}

/// Part of a project file, as 206 Partial Content; none when the range or the file is no good.
fn partial(root: &Path, key: &str, range: &str) -> Option<Response<Vec<u8>>> {
    let file = resolve_in_project(root, &format!("{ASSETS_DIR}/{key}")).ok()?;
    let length = fs::metadata(&file).ok()?.len();
    let (start, end) = parse_range(range, length)?;
    let bytes = read_range(&file, start, end)?;
    let mut response = reply(
        StatusCode::PARTIAL_CONTENT,
        bytes,
        content_type(key),
        is_font(key),
    );
    let headers = response.headers_mut();
    headers.insert(
        CONTENT_RANGE,
        format!("bytes {start}-{end}/{length}").parse().ok()?,
    );
    headers.insert(ACCEPT_RANGES, "bytes".parse().ok()?);
    Some(response)
}

/// Answers one request. Every answer, errors included, carries the sandboxing headers.
pub fn serve(
    method: &Method,
    path: &str,
    range: Option<&str>,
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
    // A project file asked for in part: that part only, as 206 Partial Content.
    if let (Some(PreviewFile::Asset(key)), Some(range), Some(root)) =
        (route(path), range, project_root)
        && let Some(response) = partial(root, &key, range)
    {
        return response;
    }
    let found = match route(path) {
        Some(PreviewFile::Page) => Some((preview_page().into_bytes(), "index.html".into(), false)),
        Some(PreviewFile::Player(name)) => read(&dirs.player.join(name), name.into(), false),
        Some(PreviewFile::Font(name)) => read(&dirs.fonts.join(&name), name, true),
        Some(PreviewFile::Asset(key)) => project_root
            .and_then(|root| resolve_in_project(root, &format!("{ASSETS_DIR}/{key}")).ok())
            .and_then(|file| {
                let font = is_font(&key);
                read(&file, key, font)
            }),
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
        let get = |path: &str| serve(&Method::GET, path, None, &dirs, Some(&project));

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

    /// Added languages (ADR 0053): a language's own font file, one of the project's assets,
    /// loads in the sandboxed page as the course fonts do.
    #[test]
    fn serves_a_font_file_asset_with_cors() {
        let (_temp, dirs, project) = setup();
        let key = KEY.replace(".png", ".ttf");
        fs::write(project.join(ASSETS_DIR).join(&key), "font").unwrap();
        let font = serve(
            &Method::GET,
            &format!("/assets/{key}"),
            None,
            &dirs,
            Some(&project),
        );
        assert_eq!(font.body(), b"font");
        assert_eq!(font.headers()[CONTENT_TYPE], "font/ttf");
        assert_eq!(font.headers()["Access-Control-Allow-Origin"], "*");
    }

    #[test]
    fn refuses_other_files_methods_and_pictures_with_no_project_open() {
        let (_temp, dirs, project) = setup();
        for path in [
            "/Course.haoua",
            "/assets/../Course.haoua",
            "/fonts/../../Course/x",
        ] {
            let response = serve(&Method::GET, path, None, &dirs, Some(&project));
            assert_eq!(response.status(), StatusCode::NOT_FOUND, "{path}");
            // The sandbox holds on errors too.
            assert_eq!(csp(&response), PREVIEW_CSP);
        }
        let post = serve(&Method::POST, "/index.html", None, &dirs, Some(&project));
        assert_eq!(post.status(), StatusCode::METHOD_NOT_ALLOWED);
        let closed = serve(&Method::GET, &format!("/assets/{KEY}"), None, &dirs, None);
        assert_eq!(closed.status(), StatusCode::NOT_FOUND);
        let missing = serve(
            &Method::GET,
            "/haoua-player.css",
            None,
            &dirs,
            Some(&project),
        );
        assert_eq!(missing.status(), StatusCode::NOT_FOUND);
    }

    #[test]
    fn serves_parts_of_a_project_file_for_video_and_keeps_the_sandbox() {
        let (_temp, dirs, project) = setup();
        let path = format!("/assets/{KEY}");
        let part = |range: &str| serve(&Method::GET, &path, Some(range), &dirs, Some(&project));

        // The file holds "picture": 7 bytes.
        let middle = part("bytes=2-4");
        assert_eq!(middle.status(), StatusCode::PARTIAL_CONTENT);
        assert_eq!(middle.body(), b"ctu");
        assert_eq!(middle.headers()[CONTENT_RANGE], "bytes 2-4/7");
        assert_eq!(middle.headers()[ACCEPT_RANGES], "bytes");
        assert_eq!(csp(&middle), PREVIEW_CSP);

        let rest = part("bytes=3-");
        assert_eq!(rest.body(), b"ture");
        assert_eq!(rest.headers()[CONTENT_RANGE], "bytes 3-6/7");
        // Past the end is cut to the end.
        assert_eq!(part("bytes=5-99").body(), b"re");

        // A range that makes no sense gets the whole file, never an error page.
        for range in ["bytes=9-", "bytes=-3", "bytes=4-2", "lines=1-2"] {
            let whole = part(range);
            assert_eq!(whole.status(), StatusCode::OK, "{range}");
            assert_eq!(whole.body(), b"picture");
        }
        // Ranges are for project files only, and never reach outside them.
        let page = serve(
            &Method::GET,
            "/index.html",
            Some("bytes=0-3"),
            &dirs,
            Some(&project),
        );
        assert_eq!(page.status(), StatusCode::OK);
        let outside = serve(
            &Method::GET,
            "/assets/../Course.haoua",
            Some("bytes=0-3"),
            &dirs,
            Some(&project),
        );
        assert_eq!(outside.status(), StatusCode::NOT_FOUND);
    }

    #[test]
    fn a_long_file_comes_in_chunks() {
        assert_eq!(
            parse_range("bytes=0-", 10 * RANGE_CHUNK),
            Some((0, RANGE_CHUNK - 1))
        );
        assert_eq!(
            parse_range("bytes=100-", 10 * RANGE_CHUNK),
            Some((100, 100 + RANGE_CHUNK - 1))
        );
        assert_eq!(parse_range("bytes=0-9", 4), Some((0, 3)));
    }
}
