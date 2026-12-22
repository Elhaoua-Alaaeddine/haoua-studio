use std::fs;

use haoua_store::assets::{import_asset, import_asset_bytes, read_asset};
use haoua_store::read::sha256_hex;
use haoua_store::{ProjectManifest, StoreError, create_project};

const SAMPLE: &[u8] = b"PNG fake picture";

fn project() -> (tempfile::TempDir, std::path::PathBuf) {
    let dir = tempfile::tempdir().unwrap();
    let manifest = ProjectManifest::new("project00001", "Course", 1, "2026-10-15");
    let root = create_project(dir.path(), &manifest).unwrap().root;
    (dir, root)
}

#[test]
fn stores_a_picture_under_its_content_hash() {
    let (dir, root) = project();
    let source = dir.path().join("Email mockup.PNG");
    fs::write(&source, SAMPLE).unwrap();
    let asset = import_asset(&root, &source).unwrap();
    assert_eq!(asset.key, format!("{}.png", sha256_hex(SAMPLE)));
    assert_eq!(
        (asset.ext.as_str(), asset.mime.as_str()),
        ("png", "image/png")
    );
    assert_eq!(asset.bytes, SAMPLE.len() as u64);
    assert_eq!(asset.name, "Email mockup.PNG");
    assert_eq!(
        fs::read(root.join("assets").join(&asset.key)).unwrap(),
        SAMPLE
    );
}

#[test]
fn reads_an_asset_back_by_its_key_and_nothing_else() {
    let (dir, root) = project();
    let source = dir.path().join("logo.png");
    fs::write(&source, SAMPLE).unwrap();
    let asset = import_asset(&root, &source).unwrap();
    assert_eq!(read_asset(&root, &asset.key).unwrap(), SAMPLE);
    for bad in [
        "../manifest.haoua",
        "abc.png",
        &format!("{}.exe", sha256_hex(SAMPLE)),
        &format!("{}.png/../x", sha256_hex(SAMPLE)),
    ] {
        assert!(
            matches!(read_asset(&root, bad), Err(StoreError::InvalidName(_))),
            "{bad}"
        );
    }
    // A valid key whose file isn't there: a plain read error.
    assert!(matches!(
        read_asset(&root, &format!("{}.png", "0".repeat(64))),
        Err(StoreError::Io { .. })
    ));
}

#[test]
fn stores_the_same_file_once() {
    let (dir, root) = project();
    let first = dir.path().join("a.jpg");
    let second = dir.path().join("copy of a.jpeg");
    fs::write(&first, b"same bytes").unwrap();
    fs::write(&second, b"same bytes").unwrap();
    let a = import_asset(&root, &first).unwrap();
    let b = import_asset(&root, &second).unwrap();
    assert_eq!(a.key, b.key);
    assert!(a.key.ends_with(".jpg"));
    let files: Vec<_> = fs::read_dir(root.join("assets")).unwrap().collect();
    assert_eq!(files.len(), 1, "no duplicate and no temporary file left");
}

#[test]
fn keeps_arabic_file_names_for_the_author() {
    let (dir, root) = project();
    let source = dir.path().join("صورة الغلاف.svg");
    fs::write(&source, "<svg xmlns=\"http://www.w3.org/2000/svg\"/>").unwrap();
    let asset = import_asset(&root, &source).unwrap();
    assert_eq!(asset.name, "صورة الغلاف.svg");
    assert_eq!(asset.mime, "image/svg+xml");
}

#[test]
fn hashes_large_files_while_copying() {
    let (dir, root) = project();
    let bytes: Vec<u8> = (0..3_000_000u32).map(|i| (i % 251) as u8).collect();
    let source = dir.path().join("big.webp");
    fs::write(&source, &bytes).unwrap();
    let asset = import_asset(&root, &source).unwrap();
    assert_eq!(asset.sha256, sha256_hex(&bytes));
    assert_eq!(asset.bytes, 3_000_000);
}

#[test]
fn says_which_file_types_it_cannot_use_yet() {
    let (dir, root) = project();
    let source = dir.path().join("logo.bmp");
    fs::write(&source, b"BM").unwrap();
    let error = import_asset(&root, &source).unwrap_err();
    assert_eq!(error, StoreError::UnsupportedFile("bmp".into()));
    assert!(
        error
            .to_string()
            .contains("Save the file as PNG, JPEG, GIF, WebP or SVG")
    );
    assert_eq!(fs::read_dir(root.join("assets")).unwrap().count(), 0);
}

#[test]
fn reports_a_missing_source_without_leaving_files_behind() {
    let (dir, root) = project();
    let error = import_asset(&root, &dir.path().join("gone.png")).unwrap_err();
    assert!(matches!(error, StoreError::Io { action: "open", .. }));
    assert_eq!(fs::read_dir(root.join("assets")).unwrap().count(), 0);
}

#[test]
fn stores_bytes_the_editor_holds_like_the_same_file() {
    let (dir, root) = project();
    let source = dir.path().join("Mockup.png");
    fs::write(&source, SAMPLE).unwrap();
    let from_file = import_asset(&root, &source).unwrap();
    let from_bytes = import_asset_bytes(&root, SAMPLE, "Pasted picture.PNG").unwrap();
    assert_eq!(from_bytes.key, from_file.key);
    assert_eq!(from_bytes.name, "Pasted picture.PNG");
    assert_eq!(from_bytes.bytes, SAMPLE.len() as u64);
    // A name with folders in it only keeps its file name.
    let nested = import_asset_bytes(&root, b"<svg/>", r"..\..\evil/../logo.svg").unwrap();
    assert_eq!(nested.name, "logo.svg");
    assert!(root.join("assets").join(&nested.key).exists());
    assert_eq!(
        import_asset_bytes(&root, SAMPLE, "notes.txt").unwrap_err(),
        StoreError::UnsupportedFile("txt".into())
    );
}

/// Added languages (ADR 0053): a language's own font file is an asset like a picture.
#[test]
fn stores_font_files_for_added_languages() {
    let (dir, root) = project();
    for (name, ext, mime) in [
        ("Noto Nastaliq Urdu.ttf", "ttf", "font/ttf"),
        ("Script.OTF", "otf", "font/otf"),
        ("web.woff", "woff", "font/woff"),
        ("web.woff2", "woff2", "font/woff2"),
    ] {
        let source = dir.path().join(name);
        fs::write(&source, name.as_bytes()).unwrap();
        let asset = import_asset(&root, &source).unwrap();
        assert_eq!((asset.ext.as_str(), asset.mime.as_str()), (ext, mime));
        assert_eq!(read_asset(&root, &asset.key).unwrap(), name.as_bytes());
    }
}
