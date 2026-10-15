use std::fs;
use std::path::Path;

use haoua_store::log::{LOG_EXTENSION, MAGIC, encode_record};
use haoua_store::read::{SNAPSHOT_EXTENSION, sha256_hex};
use haoua_store::{LogWriter, decode_log, read_project};

const DEVICE: &str = "dev000000001";

fn log_bytes(payloads: &[&[u8]]) -> Vec<u8> {
    let mut bytes = MAGIC.to_vec();
    for payload in payloads {
        bytes.extend(encode_record(payload));
    }
    bytes
}

#[test]
fn reads_back_every_record() {
    let log = decode_log(&log_bytes(&[b"one", b"", b"three"]));
    assert_eq!(
        log.records,
        vec![b"one".to_vec(), Vec::new(), b"three".to_vec()]
    );
    assert!(log.complete && log.recognised);
}

#[test]
fn keeps_the_records_before_a_torn_tail_wherever_the_cut_falls() {
    let whole = log_bytes(&[b"first", b"second update", b"third and last"]);
    let before_last = log_bytes(&[b"first", b"second update"]).len();
    for cut in before_last..whole.len() {
        let log = decode_log(&whole[..cut]);
        assert_eq!(log.records.len(), 2, "cut at {cut}");
        assert_eq!(log.complete, cut == before_last, "cut at {cut}");
    }
}

#[test]
fn stops_at_a_damaged_record() {
    let mut bytes = log_bytes(&[b"good", b"damaged", b"after"]);
    let second_payload = MAGIC.len() + 8 + 4 + 8;
    bytes[second_payload] ^= 0xFF;
    let log = decode_log(&bytes);
    assert_eq!(log.records, vec![b"good".to_vec()]);
    assert!(!log.complete);
}

#[test]
fn tells_a_half_written_header_from_a_foreign_file() {
    let partial = decode_log(&MAGIC[..5]);
    assert!(partial.recognised && !partial.complete && partial.records.is_empty());
    let foreign = decode_log(b"PK\x03\x04 a zip, not a log");
    assert!(!foreign.recognised);
}

#[test]
fn appends_and_reads_back_through_the_project() {
    let dir = tempfile::tempdir().unwrap();
    let mut writer = LogWriter::open(dir.path(), DEVICE, "session1", u64::MAX).unwrap();
    writer.append(b"update one").unwrap();
    writer.append(b"update two").unwrap();
    let contents = read_project(dir.path()).unwrap();
    assert_eq!(
        contents.updates,
        vec![b"update one".to_vec(), b"update two".to_vec()]
    );
    assert!(contents.notes.is_empty());
    assert_eq!(
        writer.current_file_name(),
        format!("session1-001.{LOG_EXTENSION}")
    );
}

#[test]
fn rotates_to_a_new_file_when_one_grows_past_the_limit() {
    let dir = tempfile::tempdir().unwrap();
    let mut writer = LogWriter::open(dir.path(), DEVICE, "session1", 64).unwrap();
    for i in 0..5 {
        writer
            .append(format!("update number {i} with some text").as_bytes())
            .unwrap();
    }
    let files = fs::read_dir(dir.path().join("updates").join(DEVICE))
        .unwrap()
        .count();
    assert!(files >= 3, "{files} files");
    assert_eq!(read_project(dir.path()).unwrap().updates.len(), 5);
}

#[test]
fn a_reopened_session_never_overwrites_its_earlier_file() {
    let dir = tempfile::tempdir().unwrap();
    LogWriter::open(dir.path(), DEVICE, "session1", u64::MAX)
        .unwrap()
        .append(b"before")
        .unwrap();
    let mut again = LogWriter::open(dir.path(), DEVICE, "session1", u64::MAX).unwrap();
    again.append(b"after").unwrap();
    assert_eq!(again.current_file_name(), "session1-002.ylog");
    assert_eq!(read_project(dir.path()).unwrap().updates.len(), 2);
}

#[test]
fn refuses_ids_that_could_escape_the_folder() {
    let dir = tempfile::tempdir().unwrap();
    assert!(LogWriter::open(dir.path(), "../outside00", "s1", u64::MAX).is_err());
    assert!(LogWriter::open(dir.path(), DEVICE, "../s1", u64::MAX).is_err());
}

fn write_snapshot(root: &Path, device: &str, bytes: &[u8], name: Option<&str>) {
    let dir = root.join("snapshots").join(device);
    fs::create_dir_all(&dir).unwrap();
    let name = name.map(str::to_owned).unwrap_or_else(|| sha256_hex(bytes));
    fs::write(dir.join(format!("{name}.{SNAPSHOT_EXTENSION}")), bytes).unwrap();
}

#[test]
fn reads_every_device_and_skips_partial_snapshots_and_stray_files() {
    let dir = tempfile::tempdir().unwrap();
    LogWriter::open(dir.path(), "devAAAAAAAAA", "s1", u64::MAX)
        .unwrap()
        .append(b"from A")
        .unwrap();
    LogWriter::open(dir.path(), "devBBBBBBBBB", "s1", u64::MAX)
        .unwrap()
        .append(b"from B")
        .unwrap();
    write_snapshot(dir.path(), "devAAAAAAAAA", b"snapshot A", None);
    write_snapshot(
        dir.path(),
        "devBBBBBBBBB",
        b"half of a snapsh",
        Some(&sha256_hex(b"whole")),
    );
    let stray = dir.path().join("updates").join("devAAAAAAAAA");
    fs::write(stray.join("desktop.ini"), "[.ShellClassInfo]").unwrap();
    fs::write(stray.join("s9-001.tmp"), "half written").unwrap();

    let contents = read_project(dir.path()).unwrap();
    assert_eq!(
        contents.updates,
        vec![b"from A".to_vec(), b"from B".to_vec()]
    );
    assert_eq!(contents.snapshots, vec![b"snapshot A".to_vec()]);
    assert_eq!(contents.notes.len(), 1, "{:?}", contents.notes);
    assert!(contents.notes[0].contains("incomplete or changed"));
}

#[test]
fn an_empty_project_reads_as_empty() {
    let dir = tempfile::tempdir().unwrap();
    let contents = read_project(dir.path()).unwrap();
    assert!(contents.updates.is_empty() && contents.snapshots.is_empty());
}
