use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

use haoua_packager::{
    AssetFile, CourseInfo, PackageError, PackageInput, Standard, build_package, package_files,
};

/// Compares with a golden file; `UPDATE_GOLDEN=1 cargo test` rewrites it.
fn golden(name: &str, actual: &str) {
    let path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests/golden")
        .join(name);
    if std::env::var_os("UPDATE_GOLDEN").is_some() {
        fs::write(&path, actual).expect("write golden file");
        return;
    }
    let expected = fs::read_to_string(&path)
        .unwrap_or_else(|_| panic!("{name} is missing; run with UPDATE_GOLDEN=1 to create it"));
    assert_eq!(actual, expected.replace("\r\n", "\n"), "{name} changed");
}

/// A fake player, fonts folder and one asset, in a temporary folder.
fn fixture() -> (tempfile::TempDir, PackageInput) {
    let dir = tempfile::tempdir().expect("temp dir");
    let player = dir.path().join("player");
    let fonts = dir.path().join("fonts");
    fs::create_dir_all(&player).unwrap();
    fs::create_dir_all(fonts.join("tajawal")).unwrap();
    fs::write(player.join("haoua-player.js"), "/* player */").unwrap();
    fs::write(player.join("haoua-player.css"), "/* styles */").unwrap();
    fs::write(
        fonts.join("fonts.css"),
        "@font-face {
  font-family: \"Tajawal\";
  src: url(\"tajawal/tajawal-arabic-400-normal.woff2\") format(\"woff2\");
}
",
    )
    .unwrap();
    fs::write(fonts.join("README.md"), "not shipped").unwrap();
    fs::write(fonts.join("tajawal").join("OFL.txt"), "licence").unwrap();
    fs::write(
        fonts
            .join("tajawal")
            .join("tajawal-arabic-400-normal.woff2"),
        [0u8, 1, 2],
    )
    .unwrap();
    let image = dir.path().join("email-mockup.svg");
    fs::write(&image, "<svg/>").unwrap();
    let input = PackageInput {
        course_json: r#"{"formatVersion":1,"settings":{"fonts":{"en":"Tajawal","ar":"Tajawal"}}}"#
            .into(),
        course_id: "course000001".into(),
        title: "Phishing basics (sample) / أساسيات التصيّد الاحتيالي (نسخة تجريبية)".into(),
        standard: Standard::Scorm2004,
        player_dir: player,
        fonts_dir: fonts,
        assets: vec![AssetFile {
            key: "0274bddb.svg".into(),
            name: "email-mockup.svg".into(),
            source: image,
        }],
    };
    (dir, input)
}

fn text(files: &haoua_packager::PackageFiles, path: &str) -> String {
    String::from_utf8(files[path].bytes().unwrap()).expect("utf-8")
}

#[test]
fn manifest_matches_the_golden_file() {
    let (_dir, input) = fixture();
    let files = package_files(&input).unwrap();
    golden("imsmanifest-2004.xml", &text(&files, "imsmanifest.xml"));
}

#[test]
fn launch_page_matches_the_golden_file() {
    let (_dir, input) = fixture();
    let files = package_files(&input).unwrap();
    golden("index-2004.html", &text(&files, "index.html"));
}

#[test]
fn scorm_12_manifest_and_launch_page_match_the_golden_files() {
    let (_dir, mut input) = fixture();
    input.standard = Standard::Scorm12;
    let files = package_files(&input).unwrap();
    golden("imsmanifest-12.xml", &text(&files, "imsmanifest.xml"));
    golden("index-12.html", &text(&files, "index.html"));
    // No mastery score: the course decides passed or failed itself.
    assert!(!text(&files, "imsmanifest.xml").contains("masteryscore"));
}

#[test]
fn compresses_jpeg_photos_and_leaves_other_pictures_as_they_are() {
    let (dir, mut input) = fixture();
    let photo = dir.path().join("photo.jpg");
    let picture = image::RgbImage::from_fn(320, 200, |x, y| {
        let n = (x * 7919 + y * 104729) % 251;
        image::Rgb([n as u8, ((x + n) % 256) as u8, ((y * 3 + n) % 256) as u8])
    });
    let mut bytes = Vec::new();
    image::DynamicImage::ImageRgb8(picture)
        .write_with_encoder(image::codecs::jpeg::JpegEncoder::new_with_quality(
            &mut bytes, 98,
        ))
        .unwrap();
    fs::write(&photo, &bytes).unwrap();
    input.assets.push(AssetFile {
        key: "photo00001.jpg".into(),
        name: "photo.jpg".into(),
        source: photo,
    });
    let files = package_files(&input).unwrap();
    assert!(files["assets/photo00001.jpg"].len().unwrap() < bytes.len() as u64);
    assert_eq!(files["assets/0274bddb.svg"].bytes().unwrap(), b"<svg/>");
}

#[test]
fn copies_large_files_from_disk_into_the_zip_without_reading_them_first() {
    let (dir, mut input) = fixture();
    // 24 MB of video-like bytes: not compressible, so stored as they are.
    let video = dir.path().join("talk.mp4");
    let mut bytes = vec![0u8; 24 * 1024 * 1024];
    let mut seed = 7u32;
    for byte in &mut bytes {
        seed = seed.wrapping_mul(1_103_515_245).wrapping_add(12_345);
        *byte = (seed >> 16) as u8;
    }
    fs::write(&video, &bytes).unwrap();
    input.assets.push(AssetFile {
        key: "talk00001.mp4".into(),
        name: "talk.mp4".into(),
        source: video.clone(),
    });
    let files = package_files(&input).unwrap();
    // Only a reference to the file, until the zip is written.
    assert_eq!(
        files["assets/talk00001.mp4"],
        haoua_packager::PackageEntry::File(video)
    );

    let zip_path = dir.path().join("course.zip");
    build_package(&input, &zip_path).unwrap();
    let mut archive = zip::ZipArchive::new(fs::File::open(&zip_path).unwrap()).unwrap();
    let mut entry = archive.by_name("assets/talk00001.mp4").unwrap();
    assert_eq!(entry.compression(), zip::CompressionMethod::Stored);
    let mut copied = Vec::new();
    entry.read_to_end(&mut copied).unwrap();
    assert!(copied == bytes, "the video came out changed");
}

#[test]
fn ships_everything_the_course_needs_and_lists_it_in_the_manifest() {
    let (_dir, input) = fixture();
    let files = package_files(&input).unwrap();
    let paths: Vec<&str> = files.keys().map(String::as_str).collect();
    assert_eq!(
        paths,
        [
            "assets/0274bddb.svg",
            "course.json",
            "fonts/fonts.css",
            "fonts/tajawal/OFL.txt",
            "fonts/tajawal/tajawal-arabic-400-normal.woff2",
            "haoua-player.css",
            "haoua-player.js",
            "imsmanifest.xml",
            "index.html",
        ]
    );
    let manifest = text(&files, "imsmanifest.xml");
    for path in paths.iter().filter(|path| **path != "imsmanifest.xml") {
        assert!(
            manifest.contains(&format!("<file href=\"{path}\"/>")),
            "{path} not listed"
        );
    }
}

#[test]
fn escapes_titles_and_keeps_arabic_intact() {
    let (_dir, mut input) = fixture();
    input.title = "Q&A <draft> \"sample\" / سؤال وجواب".into();
    let files = package_files(&input).unwrap();
    let manifest = text(&files, "imsmanifest.xml");
    assert!(
        manifest.contains("<title>Q&amp;A &lt;draft&gt; &quot;sample&quot; / سؤال وجواب</title>")
    );
    assert!(text(&files, "index.html").contains("<title>Q&amp;A &lt;draft&gt;"));
}

#[test]
fn says_which_asset_is_missing() {
    let (_dir, mut input) = fixture();
    input.assets[0].source = PathBuf::from("does-not-exist.svg");
    let error = package_files(&input).unwrap_err();
    assert!(matches!(error, PackageError::MissingAsset(ref name) if name == "email-mockup.svg"));
    assert!(
        error
            .to_string()
            .contains("\"email-mockup.svg\" is missing")
    );
}

#[test]
fn says_when_the_player_is_missing() {
    let (_dir, mut input) = fixture();
    input.player_dir = PathBuf::from("no-player-here");
    assert!(matches!(
        package_files(&input),
        Err(PackageError::MissingPlayer(_))
    ));
}

#[test]
fn writes_the_same_zip_every_time() {
    let (dir, input) = fixture();
    let first = dir.path().join("first.zip");
    let second = dir.path().join("second.zip");
    build_package(&input, &first).unwrap();
    build_package(&input, &second).unwrap();
    assert_eq!(fs::read(&first).unwrap(), fs::read(&second).unwrap());

    let mut archive = zip::ZipArchive::new(fs::File::open(&first).unwrap()).unwrap();
    let mut course = String::new();
    archive
        .by_name("course.json")
        .unwrap()
        .read_to_string(&mut course)
        .unwrap();
    assert!(course.starts_with(r#"{"formatVersion":1,"#));
}

#[test]
fn reads_id_title_and_assets_from_course_json() {
    let info = CourseInfo::from_json(
        r#"{"id":"c1","title":{"en":"Phishing","ar":"التصيّد"},"assets":[{"key":"k.svg","name":"a.svg"}]}"#,
    )
    .unwrap();
    assert_eq!(info.id, "c1");
    assert_eq!(info.title, "Phishing / التصيّد");
    assert_eq!(info.assets, vec![("k.svg".to_owned(), "a.svg".to_owned())]);
    assert_eq!(
        CourseInfo::from_json(r#"{"title":{"en":"","ar":"عنوان"}}"#)
            .unwrap()
            .title,
        "عنوان"
    );
    assert!(CourseInfo::from_json("not json").is_err());
}

/// The launch page names the languages of the player's labels for the messages shown when the
/// course can't start (ADR 0058): English and Arabic as before, with no attribute.
#[test]
fn launch_page_names_the_label_languages_when_not_both() {
    let (_dir, mut input) = fixture();
    let page = |input: &PackageInput| text(&package_files(input).unwrap(), "index.html");
    assert!(!page(&input).contains("data-labels"));
    input.course_json =
        r#"{"formatVersion":1,"settings":{"languages":"en","fonts":{"en":"Tajawal","ar":"Tajawal"}}}"#
            .into();
    assert!(page(&input).contains(r#"data-lms="scorm2004" data-labels="en"></script>"#));
    // Urdu with Arabic labels, alone and with English.
    input.course_json = r#"{"formatVersion":1,"settings":{"fonts":{"en":"Tajawal","ar":"Tajawal"},
        "packageLanguages":[{"id":"ur","slot":"ar","labels":"ar","font":"Tajawal"}]}}"#
        .into();
    assert!(page(&input).contains(r#" data-labels="ar"></script>"#));
    input.course_json = r#"{"formatVersion":1,"settings":{"fonts":{"en":"Tajawal","ar":"Tajawal"},
        "packageLanguages":[{"id":"en","slot":"en","labels":"en","font":"Tajawal"},
          {"id":"ur","slot":"ar","labels":"ar","font":"Tajawal"}]}}"#
        .into();
    assert!(!page(&input).contains("data-labels"));
}

/// A course.json with the tracking section Publish writes for cmi5 (ADR 0039).
fn cmi5_course(tracking: &str) -> String {
    format!(
        r#"{{"formatVersion":1,"id":"course000001","title":{{"en":"Phishing & you","ar":"التصيّد وأنت"}},"settings":{{"fonts":{{"en":"Tajawal","ar":"Tajawal"}}}},"tracking":{tracking}}}"#
    )
}

#[test]
fn cmi5_package_has_its_course_structure_and_no_scorm_manifest() {
    let (_dir, mut input) = fixture();
    input.standard = Standard::Cmi5;
    input.course_json = cmi5_course(
        r#"{"courseIri":"https://training.example/xapi/courses/course000001","level":"standard","cmi5":{"moveOn":"CompletedAndPassed","masteryScore":0.8,"launchMethod":"AnyWindow"}}"#,
    );
    let files = package_files(&input).expect("package");
    golden("cmi5.xml", &text(&files, "cmi5.xml"));
    assert!(!files.contains_key("imsmanifest.xml"));
    assert!(text(&files, "index.html").contains(r#"data-lms="cmi5""#));
}

#[test]
fn cmi5_course_without_a_result_completes_and_opens_in_its_own_window() {
    let (_dir, mut input) = fixture();
    input.standard = Standard::Cmi5;
    input.course_json = cmi5_course(
        r#"{"courseIri":"https://training.example/xapi/courses/course000001","level":"detailed","cmi5":{"moveOn":"Completed","masteryScore":null,"launchMethod":"OwnWindow"}}"#,
    );
    let xml = text(&package_files(&input).expect("package"), "cmi5.xml");
    assert!(xml.contains(r#"moveOn="Completed" launchMethod="OwnWindow""#));
    assert!(!xml.contains("masteryScore"));
}

/// Dialects (ADR 0053): a package playing Emirati Arabic in Arabic's place names it ar-AE.
#[test]
fn cmi5_names_a_dialect_by_its_own_tag() {
    let (_dir, mut input) = fixture();
    input.standard = Standard::Cmi5;
    input.course_json = cmi5_course(
        r#"{"courseIri":"https://training.example/xapi/courses/course000001","level":"standard","cmi5":{"moveOn":"Completed","masteryScore":null,"launchMethod":"AnyWindow"}}"#,
    )
    .replace(
        r#""settings":{"#,
        r#""settings":{"languageTags":{"ar":"ar-AE"},"#,
    );
    let xml = text(&package_files(&input).expect("package"), "cmi5.xml");
    assert!(xml.contains(r#"<langstring lang="ar-AE">"#), "{xml}");
    assert!(xml.contains(r#"<langstring lang="en">"#), "{xml}");
    assert!(!xml.contains(r#"<langstring lang="ar">"#), "{xml}");
}

/// Added languages (ADR 0053): a package names each language it plays, three or more, under
/// its own tag, and leaves out the ones it doesn't.
#[test]
fn cmi5_names_every_package_language() {
    let (_dir, mut input) = fixture();
    input.standard = Standard::Cmi5;
    input.course_json = cmi5_course(
        r#"{"courseIri":"https://training.example/xapi/courses/course000001","level":"standard","cmi5":{"moveOn":"Completed","masteryScore":null,"launchMethod":"AnyWindow"}}"#,
    )
    .replace(
        r#""title":{"en":"Phishing & you","ar":"التصيّد وأنت"}"#,
        r#""title":{"en":"Phishing & you","ar":"التصيّد وأنت","ur":"فشنگ","zh-Hans":"网络钓鱼"}"#,
    )
    .replace(
        r#""settings":{"#,
        r#""settings":{"packageLanguages":[{"id":"ar","tag":"ar"},{"id":"ur","tag":"ur-PK"},{"id":"zh-Hans","tag":"zh-Hans"}],"#,
    );
    let xml = text(&package_files(&input).expect("package"), "cmi5.xml");
    assert!(
        xml.contains(r#"<langstring lang="ar">التصيّد وأنت</langstring>"#),
        "{xml}"
    );
    assert!(
        xml.contains(r#"<langstring lang="ur-PK">فشنگ</langstring>"#),
        "{xml}"
    );
    assert!(
        xml.contains(r#"<langstring lang="zh-Hans">网络钓鱼</langstring>"#),
        "{xml}"
    );
    assert!(!xml.contains(r#"<langstring lang="en">"#), "{xml}");
    let info = CourseInfo::from_json(&input.course_json).unwrap();
    assert_eq!(info.title, "التصيّد وأنت / فشنگ / 网络钓鱼");
}

#[test]
fn cmi5_package_without_tracking_says_how_to_fix_it() {
    let (_dir, mut input) = fixture();
    input.standard = Standard::Cmi5;
    for tracking in [
        "null",
        r#"{"courseIri":"http://insecure.example/x","cmi5":{}}"#,
        r#"{"courseIri":"https://training.example/x","cmi5":{"moveOn":"Passed"}}"#,
    ] {
        input.course_json = cmi5_course(tracking);
        let error = package_files(&input).expect_err("no tracking");
        assert!(matches!(error, PackageError::MissingTracking));
        assert!(error.to_string().contains("TrackingDomain"));
    }
}

#[test]
fn reads_cmi5_as_a_standard() {
    assert_eq!(Standard::parse("cmi5"), Some(Standard::Cmi5));
}
