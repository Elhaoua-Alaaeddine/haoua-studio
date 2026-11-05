//! The local error log (rollout preparation, ADR 0028): problems the editor meets, crashes of
//! the app itself and failed commands, one line each, in
//! `%LOCALAPPDATA%\com.elhaoua.studio\logs\haoua.log`. It never leaves the machine: "Copy
//! diagnostics" puts the version, Windows, WebView2 and the latest lines on the clipboard for
//! the author to paste into a bug report. No telemetry.

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

use tauri::{AppHandle, Manager, State};

use crate::project::AppState;
use crate::updates::Updates;

/// Above this, the log starts again and keeps one older file.
const MAX_BYTES: u64 = 1024 * 1024;
/// How many of the latest lines "Copy diagnostics" includes.
const RECENT_LINES: usize = 100;

static LOG: OnceLock<Mutex<PathBuf>> = OnceLock::new();

/// Sets where the log goes and records crashes of the app there.
pub fn start(app: &AppHandle) {
    let Ok(folder) = app.path().app_log_dir() else {
        return;
    };
    if LOG.set(Mutex::new(folder.join("haoua.log"))).is_err() {
        return;
    }
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        record("crash", &info.to_string(), None);
        previous(info);
    }));
}

/// Appends one problem to the log. Never fails: a log that can't be written is no reason to
/// stop the author.
pub fn record(source: &str, message: &str, detail: Option<&str>) {
    let Some(path) = LOG.get().and_then(|log| log.lock().ok().map(|p| p.clone())) else {
        return;
    };
    let _ = append(&path, &line(now(), source, message, detail));
}

fn append(path: &Path, line: &str) -> std::io::Result<()> {
    if let Some(folder) = path.parent() {
        fs::create_dir_all(folder)?;
    }
    if fs::metadata(path).is_ok_and(|meta| meta.len() > MAX_BYTES) {
        fs::rename(path, path.with_extension("old.log"))?;
    }
    let mut file = OpenOptions::new().create(true).append(true).open(path)?;
    writeln!(file, "{line}")
}

/// One log line: when, where from, what; the detail (a stack) indented on the lines after.
fn line(at: String, source: &str, message: &str, detail: Option<&str>) -> String {
    let one = |text: &str| text.replace(['\r', '\n'], " ");
    let mut out = format!("{at} [{}] {}", one(source), one(message));
    if let Some(detail) = detail.filter(|d| !d.trim().is_empty()) {
        for part in detail.lines().take(20) {
            out.push_str("\n    ");
            out.push_str(part.trim_end());
        }
    }
    out
}

/// The time now, as `2026-11-05T09:30:00Z`.
fn now() -> String {
    let seconds = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    utc(seconds)
}

/// Seconds since 1970 as a UTC date and time (Howard Hinnant's civil-from-days).
fn utc(seconds: u64) -> String {
    let days = (seconds / 86_400) as i64;
    let rest = seconds % 86_400;
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}Z",
        rest / 3600,
        rest % 3600 / 60,
        rest % 60
    )
}

/// A problem the editor met: an error on the page, or a command that failed.
#[tauri::command]
pub fn log_problem(source: String, message: String, detail: Option<String>) {
    record(&source, &message, detail.as_deref());
}

/// What "Copy diagnostics" puts on the clipboard.
#[tauri::command]
pub fn diagnostics(
    app: AppHandle,
    state: State<'_, AppState>,
    updates: State<'_, Updates>,
) -> String {
    let path = LOG.get().and_then(|log| log.lock().ok().map(|p| p.clone()));
    let recent = path
        .as_deref()
        .and_then(|path| fs::read_to_string(path).ok())
        .map(|text| {
            let lines: Vec<&str> = text.lines().collect();
            lines[lines.len().saturating_sub(RECENT_LINES)..].join("\n")
        })
        .unwrap_or_default();
    report(
        &app.package_info().version.to_string(),
        &windows_version(),
        &tauri::webview_version().unwrap_or_else(|_| "unknown".into()),
        state.project_root().is_some(),
        updates.enabled,
        path.as_deref(),
        &recent,
    )
}

fn report(
    version: &str,
    windows: &str,
    webview: &str,
    project_open: bool,
    updates: bool,
    log: Option<&Path>,
    recent: &str,
) -> String {
    let yes = |value: bool| if value { "yes" } else { "no" };
    format!(
        "Haoua Studio {version}\nWindows: {windows}\nWebView2: {webview}\nA project is open: {}\nUpdates on: {}\nLog: {}\n\nRecent problems:\n{}\n",
        yes(project_open),
        yes(updates),
        log.map(|path| path.display().to_string())
            .unwrap_or_else(|| "none".into()),
        if recent.trim().is_empty() {
            "none"
        } else {
            recent
        },
    )
}

/// Windows' own version line ("Microsoft Windows [Version 10.0.26100.1]"), without a window.
fn windows_version() -> String {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        if let Ok(output) = std::process::Command::new("cmd")
            .args(["/c", "ver"])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        {
            let text = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if !text.is_empty() {
                return text;
            }
        }
    }
    std::env::consts::OS.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dates_are_utc() {
        assert_eq!(utc(0), "1970-01-01T00:00:00Z");
        assert_eq!(utc(1_793_871_000), "2026-11-05T09:30:00Z");
        assert_eq!(utc(951_825_600), "2000-02-29T12:00:00Z");
    }

    #[test]
    fn a_line_is_one_line_with_its_stack_indented() {
        assert_eq!(
            line("T".into(), "editor", "Something\nbroke", Some("at a\nat b")),
            "T [editor] Something broke\n    at a\n    at b"
        );
        assert_eq!(
            line("T".into(), "command", "Failed", None),
            "T [command] Failed"
        );
    }

    #[test]
    fn the_log_starts_again_past_its_size_keeping_one_older_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("logs").join("haoua.log");
        append(&path, "first").unwrap();
        fs::write(&path, vec![b'x'; (MAX_BYTES + 1) as usize]).unwrap();
        append(&path, "after").unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "after\n");
        assert!(path.with_extension("old.log").exists());
    }

    #[test]
    fn the_report_says_what_a_bug_report_needs() {
        let text = report("0.1.0", "Windows 11", "131.0", true, false, None, "");
        assert!(text.starts_with("Haoua Studio 0.1.0\nWindows: Windows 11\nWebView2: 131.0\n"));
        assert!(text.contains("A project is open: yes\nUpdates on: no\nLog: none"));
        assert!(text.ends_with("Recent problems:\nnone\n"));
    }
}
