use std::fs;

use haoua_store::manifest::{ASSETS_DIR, SNAPSHOTS_DIR, UPDATES_DIR};
use haoua_store::{
    ProjectManifest, StoreError, create_project, ensure_device_id, find_manifest,
    free_project_name, open_project, set_schema_version,
};

fn manifest(name: &str) -> ProjectManifest {
    ProjectManifest::new("project00001", name, 1, "2026-10-15T10:00:00.000Z")
}

#[test]
fn creates_the_project_folder_with_its_manifest() {
    let dir = tempfile::tempdir().unwrap();
    let project = create_project(dir.path(), &manifest("Phishing basics")).unwrap();
    assert_eq!(project.root, dir.path().join("Phishing basics"));
    assert_eq!(
        project.manifest_path,
        project.root.join("Phishing basics.haoua")
    );
    for sub in [UPDATES_DIR, SNAPSHOTS_DIR, ASSETS_DIR] {
        assert!(project.root.join(sub).is_dir(), "{sub}");
    }
    let text = fs::read_to_string(&project.manifest_path).unwrap();
    assert!(text.contains("\"format\": \"haoua-project\""));
    assert!(text.contains("\"projectId\": \"project00001\""));
    assert!(!project.root.join("Phishing basics.tmp").exists());
}

#[test]
fn accepts_arabic_project_names() {
    let dir = tempfile::tempdir().unwrap();
    let project = create_project(dir.path(), &manifest("أساسيات التصيّد")).unwrap();
    assert!(project.manifest_path.ends_with("أساسيات التصيّد.haoua"));
    assert_eq!(
        open_project(&project.manifest_path).unwrap().manifest.name,
        "أساسيات التصيّد"
    );
}

#[test]
fn refuses_names_windows_cannot_use_and_existing_projects() {
    let dir = tempfile::tempdir().unwrap();
    for name in ["Bad: name", "CON", "trailing.", ""] {
        assert!(
            matches!(
                create_project(dir.path(), &manifest(name)),
                Err(StoreError::InvalidName(_))
            ),
            "{name:?}"
        );
    }
    create_project(dir.path(), &manifest("Course")).unwrap();
    let again = create_project(dir.path(), &manifest("Course"));
    assert_eq!(again, Err(StoreError::AlreadyExists("Course".into())));
    assert!(
        again
            .unwrap_err()
            .to_string()
            .contains("Choose another name or folder")
    );
}

#[test]
fn opens_a_project_and_restores_folders_a_copy_dropped() {
    let dir = tempfile::tempdir().unwrap();
    let created = create_project(dir.path(), &manifest("Course")).unwrap();
    fs::remove_dir(created.root.join(SNAPSHOTS_DIR)).unwrap();
    let opened = open_project(&created.manifest_path).unwrap();
    assert_eq!(opened.manifest, created.manifest);
    assert!(opened.root.join(SNAPSHOTS_DIR).is_dir());
    assert_eq!(find_manifest(&opened.root).unwrap(), created.manifest_path);
}

#[test]
fn refuses_files_that_are_not_projects_or_are_too_new() {
    let dir = tempfile::tempdir().unwrap();
    let other = dir.path().join("notes.haoua");
    fs::write(&other, "{\"hello\": 1}").unwrap();
    assert!(matches!(
        open_project(&other),
        Err(StoreError::NotAProject(_))
    ));

    let created = create_project(dir.path(), &manifest("Course")).unwrap();
    let text = fs::read_to_string(&created.manifest_path).unwrap();
    fs::write(
        &created.manifest_path,
        text.replace("\"formatVersion\": 1", "\"formatVersion\": 9"),
    )
    .unwrap();
    assert_eq!(
        open_project(&created.manifest_path),
        Err(StoreError::NewerFormat)
    );
}

#[test]
fn rewrites_the_manifest_only_when_the_schema_version_changes() {
    let dir = tempfile::tempdir().unwrap();
    let created = create_project(dir.path(), &manifest("Course")).unwrap();
    let before = fs::metadata(&created.manifest_path)
        .unwrap()
        .modified()
        .unwrap();
    set_schema_version(&created.manifest_path, 1).unwrap();
    assert_eq!(
        fs::metadata(&created.manifest_path)
            .unwrap()
            .modified()
            .unwrap(),
        before
    );
    assert_eq!(
        set_schema_version(&created.manifest_path, 2)
            .unwrap()
            .schema_version,
        2
    );
    assert_eq!(
        open_project(&created.manifest_path)
            .unwrap()
            .manifest
            .schema_version,
        2
    );
}

#[test]
fn keeps_the_first_device_id_for_good() {
    let dir = tempfile::tempdir().unwrap();
    let first = ensure_device_id(dir.path(), "dev000000001", "2026-10-15").unwrap();
    let second = ensure_device_id(dir.path(), "dev000000002", "2026-10-16").unwrap();
    assert_eq!(
        (first.as_str(), second.as_str()),
        ("dev000000001", "dev000000001")
    );
}

#[test]
fn replaces_a_damaged_device_file_and_refuses_bad_ids() {
    let dir = tempfile::tempdir().unwrap();
    fs::write(dir.path().join("device.json"), "garbage").unwrap();
    assert_eq!(
        ensure_device_id(dir.path(), "dev000000003", "now").unwrap(),
        "dev000000003"
    );
    let fresh = tempfile::tempdir().unwrap();
    assert!(ensure_device_id(fresh.path(), "../escape", "now").is_err());
}

#[test]
fn offers_a_free_name_and_the_project_already_there() {
    let dir = tempfile::tempdir().unwrap();
    let free = free_project_name(dir.path(), " Phishing basics ");
    assert_eq!(free.free, "Phishing basics");
    assert_eq!(free.existing, None);

    let project = create_project(dir.path(), &manifest("Phishing basics")).unwrap();
    fs::create_dir(dir.path().join("Phishing basics 2")).unwrap();
    let free = free_project_name(dir.path(), "Phishing basics");
    assert_eq!(free.free, "Phishing basics 3");
    assert_eq!(
        free.existing.as_deref(),
        Some(project.manifest_path.to_string_lossy().as_ref())
    );
    // A folder that isn't a project is only a name that's taken.
    assert_eq!(
        free_project_name(dir.path(), "Phishing basics 2").existing,
        None
    );
}

/// ADR 0061: a manifest keeps the fields a newer Haoua wrote when this version writes it.
#[test]
fn the_manifest_keeps_fields_it_doesnt_know() {
    let dir = tempfile::tempdir().unwrap();
    let project = create_project(dir.path(), &manifest("Newer")).unwrap();
    let mut json: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(&project.manifest_path).unwrap()).unwrap();
    json["workspace"] = serde_json::json!({"team": "Elearning"});
    fs::write(&project.manifest_path, json.to_string()).unwrap();

    let opened = open_project(&project.manifest_path).unwrap();
    assert_eq!(opened.manifest.extra["workspace"]["team"], "Elearning");
    set_schema_version(&project.manifest_path, 2).unwrap();
    let json: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(&project.manifest_path).unwrap()).unwrap();
    assert_eq!(json["schemaVersion"], 2);
    assert_eq!(json["workspace"], serde_json::json!({"team": "Elearning"}));
}

/// ADR 0061: this device's file is never written again once it can be read, so a newer
/// Haoua's fields in it stay.
#[test]
fn the_device_file_keeps_fields_it_doesnt_know() {
    let dir = tempfile::tempdir().unwrap();
    let text = r#"{"deviceId":"devAAAAAAAAA","createdAt":"2026-12-24","label":"Laptop"}"#;
    fs::write(dir.path().join("device.json"), text).unwrap();
    assert_eq!(
        ensure_device_id(dir.path(), "devBBBBBBBBB", "2026-12-25").unwrap(),
        "devAAAAAAAAA"
    );
    assert_eq!(
        fs::read_to_string(dir.path().join("device.json")).unwrap(),
        text
    );
}
