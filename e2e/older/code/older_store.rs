//! `pnpm test:older-code` (stage AP): the last release's own project storage, built from its tag
//! as an example of its `haoua_store`, standing in for its Tauri commands
//! (apps/editor/src-tauri/src/project.rs at that tag). Copied into the tag's clone by
//! scripts/older-code.mjs; never part of this repository's build.
//!
//! One process is one session of the app, as the app's state is: it remembers the open
//! project and keeps one log writer, opened at the first append, and that writer's file is
//! what compaction keeps. It reads one JSON command per line on stdin and answers each with
//! one JSON line: `{"ok": …}` or `{"error": "…"}`. Bytes travel as hex.
//!
//!   older_store <device id> <session id>

use std::io::{BufRead, Write};
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use haoua_store::{
    DEFAULT_ROTATE_BYTES, LogWriter, ProjectContents, ProjectManifest, compact, create_project,
    find_manifest, import_asset_bytes, open_project, read_project, set_schema_version,
};
use serde_json::{Value, json};

struct Open {
    root: PathBuf,
    writer: Option<LogWriter>,
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn unhex(text: &str) -> Result<Vec<u8>, String> {
    if text.len() % 2 != 0 {
        return Err("odd hex".into());
    }
    (0..text.len())
        .step_by(2)
        .map(|at| u8::from_str_radix(&text[at..at + 2], 16).map_err(|error| error.to_string()))
        .collect()
}

/// The release's `read_project` reply (its frames.rs): each list's count, then each item as a
/// little-endian u32 length and its bytes; then the notes as JSON.
fn frames(contents: &ProjectContents) -> Vec<u8> {
    let mut bytes = Vec::new();
    for list in [&contents.snapshots, &contents.updates] {
        bytes.extend_from_slice(&(list.len() as u32).to_le_bytes());
        for item in list {
            bytes.extend_from_slice(&(item.len() as u32).to_le_bytes());
            bytes.extend_from_slice(item);
        }
    }
    bytes.extend_from_slice(&serde_json::to_vec(&contents.notes).unwrap_or_default());
    bytes
}

fn info(root: &Path, manifest_path: &Path, manifest: &ProjectManifest) -> Value {
    json!({
        "root": root.display().to_string(),
        "manifestPath": manifest_path.display().to_string(),
        "manifest": manifest,
    })
}

fn text<'a>(command: &'a Value, key: &str) -> Result<&'a str, String> {
    command[key].as_str().ok_or_else(|| format!("no {key}"))
}

fn run(
    command: &Value,
    device: &str,
    session: &str,
    open: &mut Option<Open>,
) -> Result<Value, String> {
    let error = |error: haoua_store::StoreError| error.to_string();
    match text(command, "cmd")? {
        "create" => {
            let manifest = ProjectManifest::new(
                text(command, "projectId")?,
                text(command, "name")?,
                command["schemaVersion"].as_u64().ok_or("no schemaVersion")? as u32,
                text(command, "createdAt")?,
            );
            let opened =
                create_project(Path::new(text(command, "parent")?), &manifest).map_err(error)?;
            let reply = info(&opened.root, &opened.manifest_path, &opened.manifest);
            *open = Some(Open {
                root: opened.root,
                writer: None,
            });
            Ok(reply)
        }
        "open" => {
            let opened = open_project(Path::new(text(command, "manifestPath")?)).map_err(error)?;
            let reply = info(&opened.root, &opened.manifest_path, &opened.manifest);
            *open = Some(Open {
                root: opened.root,
                writer: None,
            });
            Ok(reply)
        }
        "close" => {
            *open = None;
            Ok(Value::Null)
        }
        cmd => {
            let project = open.as_mut().ok_or("No project is open.")?;
            match cmd {
                "read" => Ok(json!(hex(&frames(
                    &read_project(&project.root).map_err(error)?
                )))),
                "importBytes" => {
                    let bytes = unhex(text(command, "hex")?)?;
                    let asset = import_asset_bytes(&project.root, &bytes, text(command, "name")?)
                        .map_err(error)?;
                    serde_json::to_value(asset).map_err(|error| error.to_string())
                }
                "append" => {
                    let update = unhex(text(command, "hex")?)?;
                    // `times`: the same update appended again and again in this session.
                    let times = command["times"].as_u64().unwrap_or(1);
                    if project.writer.is_none() {
                        project.writer = Some(
                            LogWriter::open(&project.root, device, session, DEFAULT_ROTATE_BYTES)
                                .map_err(error)?,
                        );
                    }
                    if let Some(writer) = project.writer.as_mut() {
                        for _ in 0..times {
                            writer.append(&update).map_err(error)?;
                        }
                    }
                    Ok(Value::Null)
                }
                "compact" => {
                    let snapshot = unhex(text(command, "hex")?)?;
                    let keep: Vec<String> = project
                        .writer
                        .iter()
                        .map(LogWriter::current_file_name)
                        .collect();
                    let report = compact(&project.root, device, &snapshot, &keep, SystemTime::now())
                        .map_err(error)?;
                    Ok(json!({ "snapshot": report.snapshot, "replaced": report.replaced }))
                }
                "setSchemaVersion" => {
                    let manifest = find_manifest(&project.root).map_err(error)?;
                    let version = command["version"].as_u64().ok_or("no version")? as u32;
                    set_schema_version(&manifest, version).map_err(error)?;
                    Ok(Value::Null)
                }
                other => Err(format!("unknown command {other}")),
            }
        }
    }
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let (Some(device), Some(session)) = (args.get(1), args.get(2)) else {
        eprintln!("usage: older_store <device id> <session id>");
        std::process::exit(2);
    };
    let mut open = None;
    let stdout = std::io::stdout();
    for line in std::io::stdin().lock().lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        let reply = match serde_json::from_str::<Value>(&line) {
            Ok(command) => match run(&command, device, session, &mut open) {
                Ok(value) => json!({ "ok": value }),
                Err(message) => json!({ "error": message }),
            },
            Err(message) => json!({ "error": message.to_string() }),
        };
        let mut out = stdout.lock();
        let _ = writeln!(out, "{reply}");
        let _ = out.flush();
    }
}
