//! Kills a real process while it appends to a log, then checks nothing complete was lost.

use std::fs;
use std::path::Path;
use std::process::Command;
use std::time::{Duration, Instant};

use haoua_store::{LogWriter, decode_log};

const CHILD_ENV: &str = "HAOUA_STORE_CRASH_CHILD";
const DEVICE: &str = "dev000000001";

fn payload(index: usize) -> Vec<u8> {
    format!("update {index:08} {}", "x".repeat(4000)).into_bytes()
}

/// The child: appends forever until the parent kills it. Ignored when run normally.
#[test]
#[ignore = "runs only as the child process of the crash test"]
fn crash_child_writer() {
    let Some(root) = std::env::var_os(CHILD_ENV) else {
        return;
    };
    let mut writer = LogWriter::open(Path::new(&root), DEVICE, "crash", u64::MAX).unwrap();
    let mut index = 0;
    loop {
        writer.append(&payload(index)).unwrap();
        index += 1;
    }
}

#[test]
fn killing_the_writer_mid_append_keeps_every_complete_record() {
    let dir = tempfile::tempdir().unwrap();
    let mut child = Command::new(std::env::current_exe().unwrap())
        .args(["crash_child_writer", "--exact", "--ignored", "--nocapture"])
        .env(CHILD_ENV, dir.path())
        .spawn()
        .unwrap();
    let log = dir
        .path()
        .join("updates")
        .join(DEVICE)
        .join("crash-001.ylog");
    let deadline = Instant::now() + Duration::from_secs(60);
    while fs::metadata(&log).map(|m| m.len()).unwrap_or(0) < 400_000 {
        assert!(Instant::now() < deadline, "the child never wrote enough");
        std::thread::sleep(Duration::from_millis(20));
    }
    child.kill().unwrap();
    child.wait().unwrap();

    let contents = decode_log(&fs::read(&log).unwrap());
    assert!(
        contents.records.len() >= 90,
        "{} records",
        contents.records.len()
    );
    for (index, record) in contents.records.iter().enumerate() {
        assert_eq!(record, &payload(index), "record {index}");
    }
}
