use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use haoua_store::read::sha256_hex;
use haoua_store::{LogWriter, RETENTION, compact, read_project};

const ME: &str = "devAAAAAAAAA";
const OTHER: &str = "devBBBBBBBBB";
const DAY: Duration = Duration::from_secs(24 * 60 * 60);

fn start() -> SystemTime {
    SystemTime::UNIX_EPOCH + Duration::from_secs(1_760_000_000)
}

fn log_dir(root: &Path, device: &str) -> PathBuf {
    root.join("updates").join(device)
}

fn snapshot_path(root: &Path, device: &str, bytes: &[u8]) -> PathBuf {
    root.join("snapshots")
        .join(device)
        .join(format!("{}.ysnap", sha256_hex(bytes)))
}

fn write_session(root: &Path, device: &str, session: &str, payloads: &[&[u8]]) -> String {
    let mut writer = LogWriter::open(root, device, session, u64::MAX).unwrap();
    for payload in payloads {
        writer.append(payload).unwrap();
    }
    writer.current_file_name()
}

#[test]
fn writes_a_snapshot_named_by_its_content_and_keeps_the_replaced_logs_for_now() {
    let dir = tempfile::tempdir().unwrap();
    let first = write_session(dir.path(), ME, "s1", &[b"a", b"b"]);
    let report = compact(dir.path(), ME, b"snapshot one", &[], start()).unwrap();
    assert_eq!(report.snapshot, sha256_hex(b"snapshot one"));
    assert_eq!(report.replaced, vec![first.clone()]);
    assert!(report.deleted_logs.is_empty());
    assert!(snapshot_path(dir.path(), ME, b"snapshot one").exists());
    assert!(log_dir(dir.path(), ME).join(&first).exists());
    let index = fs::read_to_string(log_dir(dir.path(), ME).join("compaction.json")).unwrap();
    assert!(index.contains(&first));
}

#[test]
fn deletes_replaced_logs_14_days_after_the_snapshot_and_not_a_day_sooner() {
    let dir = tempfile::tempdir().unwrap();
    let old = write_session(dir.path(), ME, "s1", &[b"a"]);
    compact(dir.path(), ME, b"snapshot one", &[], start()).unwrap();

    let early = compact(
        dir.path(),
        ME,
        b"snapshot one",
        &[],
        start() + RETENTION - DAY,
    )
    .unwrap();
    assert!(early.deleted_logs.is_empty());
    assert!(log_dir(dir.path(), ME).join(&old).exists());

    let due = compact(dir.path(), ME, b"snapshot one", &[], start() + RETENTION).unwrap();
    assert_eq!(due.deleted_logs, vec![old.clone()]);
    assert!(!log_dir(dir.path(), ME).join(&old).exists());
}

#[test]
fn leaves_the_log_still_being_written_alone() {
    let dir = tempfile::tempdir().unwrap();
    let old = write_session(dir.path(), ME, "s1", &[b"a"]);
    let current = write_session(dir.path(), ME, "s2", &[b"b"]);
    let report = compact(
        dir.path(),
        ME,
        b"snap",
        std::slice::from_ref(&current),
        start(),
    )
    .unwrap();
    assert_eq!(report.replaced, vec![old]);
    let later = compact(
        dir.path(),
        ME,
        b"snap",
        std::slice::from_ref(&current),
        start() + RETENTION * 2,
    )
    .unwrap();
    assert!(!later.deleted_logs.contains(&current));
    assert!(log_dir(dir.path(), ME).join(&current).exists());
}

#[test]
fn deletes_an_older_snapshot_14_days_after_a_newer_one_supersedes_it() {
    let dir = tempfile::tempdir().unwrap();
    write_session(dir.path(), ME, "s1", &[b"a"]);
    compact(dir.path(), ME, b"snapshot one", &[], start()).unwrap();
    write_session(dir.path(), ME, "s2", &[b"b"]);
    let second_written = start() + RETENTION;
    compact(dir.path(), ME, b"snapshot two", &[], second_written).unwrap();
    assert!(snapshot_path(dir.path(), ME, b"snapshot one").exists());

    let report = compact(
        dir.path(),
        ME,
        b"snapshot two",
        &[],
        second_written + RETENTION,
    )
    .unwrap();
    assert_eq!(report.deleted_snapshots, vec![sha256_hex(b"snapshot one")]);
    assert!(!snapshot_path(dir.path(), ME, b"snapshot one").exists());
    assert!(snapshot_path(dir.path(), ME, b"snapshot two").exists());
}

#[test]
fn never_touches_another_devices_files() {
    let dir = tempfile::tempdir().unwrap();
    let theirs = write_session(dir.path(), OTHER, "t1", &[b"theirs"]);
    compact(dir.path(), OTHER, b"their snapshot", &[], start()).unwrap();
    write_session(dir.path(), ME, "s1", &[b"mine"]);
    let report = compact(dir.path(), ME, b"my snapshot", &[], start() + RETENTION * 3).unwrap();
    assert!(!report.replaced.contains(&theirs));
    assert!(log_dir(dir.path(), OTHER).join(&theirs).exists());
    assert!(snapshot_path(dir.path(), OTHER, b"their snapshot").exists());
}

#[test]
fn the_same_course_twice_gives_one_snapshot_file() {
    let dir = tempfile::tempdir().unwrap();
    compact(dir.path(), ME, b"same", &[], start()).unwrap();
    compact(dir.path(), ME, b"same", &[], start() + DAY).unwrap();
    let files = fs::read_dir(dir.path().join("snapshots").join(ME))
        .unwrap()
        .count();
    assert_eq!(files, 1);
}

#[test]
fn removes_temporary_files_a_crash_left_behind() {
    let dir = tempfile::tempdir().unwrap();
    fs::create_dir_all(log_dir(dir.path(), ME)).unwrap();
    let leftover = log_dir(dir.path(), ME).join("compaction.tmp");
    fs::write(&leftover, "half written").unwrap();
    compact(dir.path(), ME, b"snap", &[], SystemTime::now() + DAY * 2).unwrap();
    assert!(!leftover.exists());
}

#[test]
fn the_project_still_loads_everything_after_cleanup() {
    let dir = tempfile::tempdir().unwrap();
    write_session(dir.path(), ME, "s1", &[b"old update"]);
    write_session(dir.path(), OTHER, "s1", &[b"their update"]);
    compact(dir.path(), ME, b"snapshot with old update", &[], start()).unwrap();
    compact(
        dir.path(),
        ME,
        b"snapshot with old update",
        &[],
        start() + RETENTION,
    )
    .unwrap();
    let contents = read_project(dir.path()).unwrap();
    assert_eq!(
        contents.snapshots,
        vec![b"snapshot with old update".to_vec()]
    );
    assert_eq!(contents.updates, vec![b"their update".to_vec()]);
}

#[test]
fn refuses_a_device_id_that_could_escape_the_folder() {
    let dir = tempfile::tempdir().unwrap();
    assert!(compact(dir.path(), "../escape000", b"x", &[], start()).is_err());
}

/// ADR 0061: the index keeps the fields a newer Haoua wrote in it, and in its records.
#[test]
fn the_index_keeps_fields_it_doesnt_know() {
    let dir = tempfile::tempdir().unwrap();
    write_session(dir.path(), ME, "s1", &[b"a"]);
    compact(dir.path(), ME, b"snapshot one", &[], start()).unwrap();
    let path = log_dir(dir.path(), ME).join("compaction.json");
    let mut index: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
    index["future"] = serde_json::json!({"kept": true});
    index["records"][0]["note"] = serde_json::json!("from a newer Haoua");
    fs::write(&path, serde_json::to_string(&index).unwrap()).unwrap();

    write_session(dir.path(), ME, "s2", &[b"b"]);
    compact(dir.path(), ME, b"snapshot two", &[], start() + DAY).unwrap();
    let index: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
    assert_eq!(index["future"], serde_json::json!({"kept": true}));
    assert_eq!(index["records"][0]["note"], "from a newer Haoua");
    assert_eq!(index["records"].as_array().unwrap().len(), 2);
}
