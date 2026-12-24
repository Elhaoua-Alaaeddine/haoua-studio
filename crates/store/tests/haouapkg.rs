use std::fs;
use std::io::Write;
use std::path::Path;
use std::time::SystemTime;

use haoua_store::read::sha256_hex;
use haoua_store::{
    LogWriter, ProjectManifest, StoreError, compact, create_project, export_package, import_asset,
    import_package, read_project,
};
use zip::ZipWriter;
use zip::write::SimpleFileOptions;

const DEVICE: &str = "devAAAAAAAAA";

/// A project with logs, a compaction snapshot and one asset; returns its root and snapshot sha.
fn project_with_content(parent: &Path, name: &str) -> (std::path::PathBuf, String) {
    let manifest = ProjectManifest::new("project00001", name, 1, "2026-10-15");
    let root = create_project(parent, &manifest).unwrap().root;
    let mut writer = LogWriter::open(&root, DEVICE, "s1", u64::MAX).unwrap();
    writer.append(b"update").unwrap();
    let report = compact(&root, DEVICE, b"whole course", &[], SystemTime::now()).unwrap();
    let picture = parent.join("cover.png");
    fs::write(&picture, b"PNG cover").unwrap();
    import_asset(&root, &picture).unwrap();
    (root, report.snapshot)
}

#[test]
fn exports_and_reopens_a_project_elsewhere() {
    let here = tempfile::tempdir().unwrap();
    let there = tempfile::tempdir().unwrap();
    let (root, snapshot) = project_with_content(here.path(), "دورة التصيّد");
    let package = here.path().join("دورة التصيّد.haouapkg");
    assert_eq!(
        export_package(&root, DEVICE, &snapshot, &package).unwrap(),
        3
    );

    let opened = import_package(&package, there.path()).unwrap();
    assert_eq!(opened.root, there.path().join("دورة التصيّد"));
    assert_eq!(opened.manifest.project_id, "project00001");
    let contents = read_project(&opened.root).unwrap();
    assert_eq!(contents.snapshots, vec![b"whole course".to_vec()]);
    assert!(
        contents.updates.is_empty(),
        "the snapshot replaces the logs in a package"
    );
    let asset = format!("{}.png", sha256_hex(b"PNG cover"));
    assert_eq!(
        fs::read(opened.root.join("assets").join(asset)).unwrap(),
        b"PNG cover"
    );
}

#[test]
fn opens_beside_a_project_that_is_already_there_as_name_2_then_name_3() {
    let here = tempfile::tempdir().unwrap();
    let (root, snapshot) = project_with_content(here.path(), "Course");
    let package = here.path().join("Course.haouapkg");
    export_package(&root, DEVICE, &snapshot, &package).unwrap();
    let original = fs::read(root.join("Course.haoua")).unwrap();

    let second = import_package(&package, here.path()).unwrap();
    assert_eq!(second.root, here.path().join("Course (2)"));
    assert_eq!(second.manifest_path, second.root.join("Course (2).haoua"));
    assert_eq!(second.manifest.name, "Course (2)");
    assert_eq!(second.manifest.project_id, "project00001");
    assert_eq!(
        read_project(&second.root).unwrap().snapshots,
        vec![b"whole course".to_vec()]
    );

    let third = import_package(&package, here.path()).unwrap();
    assert_eq!(third.root, here.path().join("Course (3)"));
    // The project that was already there is untouched.
    assert_eq!(fs::read(root.join("Course.haoua")).unwrap(), original);
    assert!(!second.root.join("Course.haoua").exists());
}

fn hostile_package(dir: &Path, entries: &[(&str, &[u8])]) -> std::path::PathBuf {
    let path = dir.join("hostile.haouapkg");
    let mut zip = ZipWriter::new(fs::File::create(&path).unwrap());
    for (name, bytes) in entries {
        zip.start_file(*name, SimpleFileOptions::default()).unwrap();
        zip.write_all(bytes).unwrap();
    }
    zip.finish().unwrap();
    path
}

fn manifest_json(name: &str) -> Vec<u8> {
    serde_json::to_vec(&ProjectManifest::new("p1", name, 1, "2026-10-15")).unwrap()
}

#[test]
fn refuses_entries_that_would_escape_or_do_not_belong() {
    let dir = tempfile::tempdir().unwrap();
    let parent = dir.path().join("projects");
    fs::create_dir_all(&parent).unwrap();
    for bad in [
        "../escaped.txt",
        "assets/../../escaped.txt",
        "scripts/run.bat",
        "C:/x.haoua",
    ] {
        let manifest = manifest_json("Course");
        let package = hostile_package(dir.path(), &[("Course.haoua", &manifest), (bad, b"x")]);
        assert!(
            matches!(
                import_package(&package, &parent),
                Err(StoreError::NotAProject(_))
            ),
            "{bad}"
        );
    }
    assert!(!dir.path().join("escaped.txt").exists());
    assert_eq!(
        fs::read_dir(&parent).unwrap().count(),
        0,
        "nothing unpacked"
    );
}

#[test]
fn refuses_a_snapshot_whose_content_does_not_match_its_name() {
    let dir = tempfile::tempdir().unwrap();
    let manifest = manifest_json("Course");
    let wrong = format!("snapshots/{DEVICE}/{}.ysnap", sha256_hex(b"original"));
    let package = hostile_package(
        dir.path(),
        &[("Course.haoua", &manifest), (&wrong, b"tampered")],
    );
    assert!(matches!(
        import_package(&package, dir.path()),
        Err(StoreError::NotAProject(_))
    ));
}

#[test]
fn refuses_files_that_are_not_packages() {
    let dir = tempfile::tempdir().unwrap();
    let not_zip = dir.path().join("notes.haouapkg");
    fs::write(&not_zip, "just text").unwrap();
    assert!(matches!(
        import_package(&not_zip, dir.path()),
        Err(StoreError::NotAProject(_))
    ));
    let no_manifest = hostile_package(dir.path(), &[("assets/a.png", b"PNG")]);
    assert!(matches!(
        import_package(&no_manifest, dir.path()),
        Err(StoreError::NotAProject(_))
    ));
}

#[test]
fn export_says_when_the_snapshot_is_missing() {
    let dir = tempfile::tempdir().unwrap();
    let (root, _) = project_with_content(dir.path(), "Course");
    let missing = sha256_hex(b"never written");
    let error =
        export_package(&root, DEVICE, &missing, &dir.path().join("x.haouapkg")).unwrap_err();
    assert!(matches!(
        error,
        StoreError::Io {
            action: "export",
            ..
        }
    ));
    assert!(!dir.path().join("x.haouapkg").exists());
}

/// ADR 0061: opened beside a project of its name, a package's manifest keeps the fields a
/// newer Haoua wrote in it.
#[test]
fn a_renamed_manifest_keeps_fields_it_doesnt_know() {
    let here = tempfile::tempdir().unwrap();
    let (root, snapshot) = project_with_content(here.path(), "Course");
    let manifest_path = root.join("Course.haoua");
    let mut json: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(&manifest_path).unwrap()).unwrap();
    json["workspace"] = serde_json::json!({"team": "Elearning"});
    fs::write(&manifest_path, json.to_string()).unwrap();
    let package = here.path().join("Course.haouapkg");
    export_package(&root, DEVICE, &snapshot, &package).unwrap();

    let second = import_package(&package, here.path()).unwrap();
    assert_eq!(second.manifest.name, "Course (2)");
    let json: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(&second.manifest_path).unwrap()).unwrap();
    assert_eq!(json["name"], "Course (2)");
    assert_eq!(json["workspace"], serde_json::json!({"team": "Elearning"}));
}
