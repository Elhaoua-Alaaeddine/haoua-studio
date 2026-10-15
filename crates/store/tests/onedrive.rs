//! A project folder shared by two machines through a sync service, simulated with copies:
//! files arrive late, partly, out of order, or as conflict copies. Every machine must keep
//! opening the project and end up reading every update once sync catches up.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use haoua_store::read::sha256_hex;
use haoua_store::{
    LogWriter, ProjectManifest, RETENTION, compact, create_project, open_project, read_project,
};

const A: &str = "devAAAAAAAAA";
const B: &str = "devBBBBBBBBB";

/// Copies every file under `from` into `to` that `to` lacks or has shorter: what a sync client
/// eventually does. Deletions are not copied here; `sync_deletions` does that.
fn sync(from: &Path, to: &Path) {
    for entry in walk(from) {
        let relative = entry.strip_prefix(from).unwrap();
        let target = to.join(relative);
        let newer = fs::metadata(&target).map(|m| m.len()).unwrap_or(0)
            < fs::metadata(&entry).map(|m| m.len()).unwrap_or(0);
        if newer || !target.exists() {
            fs::create_dir_all(target.parent().unwrap()).unwrap();
            fs::copy(&entry, &target).unwrap();
        }
    }
}

/// Removes from `to` the files of `device` that `from` no longer has.
fn sync_deletions(from: &Path, to: &Path, device: &str) {
    for dir in ["updates", "snapshots"] {
        for entry in walk(&to.join(dir).join(device)) {
            let relative = entry.strip_prefix(to).unwrap();
            if !from.join(relative).exists() {
                fs::remove_file(entry).unwrap();
            }
        }
    }
}

fn walk(dir: &Path) -> Vec<PathBuf> {
    let mut files = Vec::new();
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                files.extend(walk(&path));
            } else {
                files.push(path);
            }
        }
    }
    files.sort();
    files
}

fn new_project(parent: &Path) -> PathBuf {
    let manifest = ProjectManifest::new("project00001", "Course", 1, "2026-10-15");
    create_project(parent, &manifest).unwrap().root
}

fn updates(root: &Path) -> Vec<Vec<u8>> {
    let mut all = read_project(root).unwrap().updates;
    all.sort();
    all.dedup();
    all
}

#[test]
fn a_copied_project_opens_on_the_second_machine_and_merges_back() {
    let machine_a = tempfile::tempdir().unwrap();
    let machine_b = tempfile::tempdir().unwrap();
    let on_a = new_project(machine_a.path());
    LogWriter::open(&on_a, A, "s1", u64::MAX)
        .unwrap()
        .append(b"from A")
        .unwrap();

    let on_b = machine_b.path().join("Course");
    sync(&on_a, &on_b);
    let opened = open_project(&on_b.join("Course.haoua")).unwrap();
    assert_eq!(opened.manifest.project_id, "project00001");
    assert_eq!(updates(&on_b), vec![b"from A".to_vec()]);

    LogWriter::open(&on_b, B, "s1", u64::MAX)
        .unwrap()
        .append(b"from B")
        .unwrap();
    sync(&on_b, &on_a);
    assert_eq!(updates(&on_a), vec![b"from A".to_vec(), b"from B".to_vec()]);
}

#[test]
fn the_two_machines_never_write_the_same_file() {
    let machine_a = tempfile::tempdir().unwrap();
    let on_a = new_project(machine_a.path());
    let machine_b = tempfile::tempdir().unwrap();
    let on_b = machine_b.path().join("Course");
    sync(&on_a, &on_b);
    let before: Vec<PathBuf> = walk(&on_a)
        .iter()
        .map(|p| p.strip_prefix(&on_a).unwrap().into())
        .collect();

    LogWriter::open(&on_a, A, "s1", u64::MAX)
        .unwrap()
        .append(b"a")
        .unwrap();
    compact(&on_a, A, b"snapshot from A", &[], SystemTime::now()).unwrap();
    LogWriter::open(&on_b, B, "s1", u64::MAX)
        .unwrap()
        .append(b"b")
        .unwrap();
    compact(&on_b, B, b"snapshot from B", &[], SystemTime::now()).unwrap();

    let written = |root: &Path| -> Vec<PathBuf> {
        walk(root)
            .iter()
            .map(|p| PathBuf::from(p.strip_prefix(root).unwrap()))
            .filter(|p| !before.contains(p))
            .collect()
    };
    let (by_a, by_b) = (written(&on_a), written(&on_b));
    assert!(!by_a.is_empty() && !by_b.is_empty());
    assert!(
        by_a.iter().all(|path| !by_b.contains(path)),
        "{by_a:?} / {by_b:?}"
    );
}

#[test]
fn a_log_still_uploading_is_read_up_to_where_it_has_arrived() {
    let machine_a = tempfile::tempdir().unwrap();
    let on_a = new_project(machine_a.path());
    let mut writer = LogWriter::open(&on_a, A, "s1", u64::MAX).unwrap();
    for i in 0..10u8 {
        writer.append(&[i; 300]).unwrap();
    }
    let log = on_a
        .join("updates")
        .join(A)
        .join(writer.current_file_name());
    let full = fs::read(&log).unwrap();

    let machine_b = tempfile::tempdir().unwrap();
    let on_b = machine_b.path().join("Course");
    sync(&on_a, &on_b);
    let partial = on_b
        .join("updates")
        .join(A)
        .join(writer.current_file_name());
    for cut in [5, 400, 1500, full.len() - 1] {
        fs::write(&partial, &full[..cut]).unwrap();
        let contents = read_project(&on_b).unwrap();
        assert!(contents.updates.len() < 10, "cut at {cut}");
        assert!(
            contents
                .notes
                .iter()
                .any(|note| note.contains("incomplete")),
            "cut at {cut}"
        );
    }
    sync(&on_a, &on_b);
    assert_eq!(read_project(&on_b).unwrap().updates.len(), 10);
}

#[test]
fn half_uploaded_snapshots_and_conflict_copies_never_stop_the_project_opening() {
    let machine_a = tempfile::tempdir().unwrap();
    let on_a = new_project(machine_a.path());
    let session = LogWriter::open(&on_a, A, "s1", u64::MAX)
        .unwrap()
        .current_file_name();
    let mut writer = LogWriter::open(&on_a, A, "s2", u64::MAX).unwrap();
    writer.append(b"kept").unwrap();
    compact(
        &on_a,
        A,
        b"the whole course",
        &[writer.current_file_name()],
        SystemTime::now(),
    )
    .unwrap();

    let snapshot = on_a
        .join("snapshots")
        .join(A)
        .join(format!("{}.ysnap", sha256_hex(b"the whole course")));
    fs::write(&snapshot, b"the whole").unwrap();
    let log_dir = on_a.join("updates").join(A);
    fs::copy(
        log_dir.join(writer.current_file_name()),
        log_dir.join("s2-001-DESKTOP-7Q2.ylog"),
    )
    .unwrap();
    fs::write(
        on_a.join("snapshots")
            .join(A)
            .join("course-DESKTOP-7Q2.ysnap"),
        b"conflict copy",
    )
    .unwrap();

    let contents = read_project(&on_a).unwrap();
    assert!(contents.snapshots.is_empty());
    assert_eq!(contents.updates, vec![b"kept".to_vec(), b"kept".to_vec()]);
    assert_eq!(contents.notes.len(), 2, "{:?}", contents.notes);
    assert!(log_dir.join(session).exists());
}

#[test]
fn deletions_that_arrive_before_the_snapshot_lose_nothing_once_sync_catches_up() {
    let machine_a = tempfile::tempdir().unwrap();
    let on_a = new_project(machine_a.path());
    LogWriter::open(&on_a, A, "s1", u64::MAX)
        .unwrap()
        .append(b"early work")
        .unwrap();
    let machine_b = tempfile::tempdir().unwrap();
    let on_b = machine_b.path().join("Course");
    sync(&on_a, &on_b);

    // On A: compact, then 14 days later the replaced log is deleted.
    let written = SystemTime::now();
    compact(&on_a, A, b"early work, as a snapshot", &[], written).unwrap();
    compact(
        &on_a,
        A,
        b"early work, as a snapshot",
        &[],
        written + RETENTION,
    )
    .unwrap();
    assert!(read_project(&on_a).unwrap().updates.is_empty());

    // B gets the deletion first: for a moment it has neither the log nor the snapshot...
    sync_deletions(&on_a, &on_b, A);
    assert!(read_project(&on_b).unwrap().updates.is_empty());
    // ...and once the snapshot arrives, everything is back.
    sync(&on_a, &on_b);
    assert_eq!(
        read_project(&on_b).unwrap().snapshots,
        vec![b"early work, as a snapshot".to_vec()]
    );
}
