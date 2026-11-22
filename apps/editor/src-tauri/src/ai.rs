//! Haoua for AI assistants (stage P, ADR 0037), the desktop side:
//! - `--mcp`: the mode AI apps start, which speaks MCP over standard input and output and
//!   reaches this window through a named pipe only this Windows user can open;
//! - the window's end of that pipe, served only while the author has the setting on: each
//!   request goes to the editor page, which asks the author when it must, and answers;
//! - the author's settings, and setting AI apps up to start Haoua.
//!
//! No network port is opened, and nothing here starts Haoua for an AI app.

use std::collections::HashMap;
use std::io::{BufReader, stdin, stdout};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Mutex, mpsc};
use std::time::Duration;

use haoua_mcp::settings::{self, AiSettings};
use haoua_mcp::{Server, Window, WindowAnswer, setup};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, Manager, State};

/// How long a request waits for the author, who may be reviewing an outline.
const AUTHOR_WAIT: Duration = Duration::from_secs(15 * 60);
/// A busy pipe is tried again for this long.
const BUSY_WAIT: Duration = Duration::from_secs(5);

/// True when Haoua was started by an AI app as its MCP server.
pub fn started_for_mcp() -> bool {
    std::env::args().skip(1).any(|arg| arg == "--mcp")
}

/// Serves MCP until the AI app closes its end. Never opens a window.
pub fn run_mcp() {
    let server = Server::new(PipeWindow(settings::pipe_name()), settings::settings_path())
        .with_version(env!("CARGO_PKG_VERSION"));
    haoua_mcp::serve(server, BufReader::new(stdin().lock()), stdout().lock());
}

/// The open window, through the pipe.
struct PipeWindow(String);

impl Window for PipeWindow {
    fn ask(&self, request: &Value) -> WindowAnswer {
        match haoua_pipe::request(&self.0, &request.to_string(), BUSY_WAIT) {
            Ok(line) => {
                let answer: Value = serde_json::from_str(&line).unwrap_or_default();
                WindowAnswer::Answered {
                    status: answer["status"]
                        .as_str()
                        .unwrap_or("unavailable")
                        .to_string(),
                    text: answer["text"].as_str().unwrap_or_default().to_string(),
                }
            }
            Err(_) => WindowAnswer::NoWindow,
        }
    }
}

/// What the editor page answers a request with.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Answer {
    /// `ok`, `refused` or `unavailable` (no project open).
    pub status: String,
    pub text: String,
}

/// A request, as the editor page receives it.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Request {
    id: u64,
    tool: String,
    arguments: Value,
    client: String,
}

/// The window's side: the pipe server while it runs, and requests waiting for an answer.
#[derive(Default)]
pub struct Assistants {
    server: Mutex<Option<haoua_pipe::Server>>,
    waiting: std::sync::Arc<Mutex<HashMap<u64, mpsc::Sender<Answer>>>>,
    next: std::sync::Arc<AtomicU64>,
    /// The editor page listens for requests.
    ready: std::sync::Arc<AtomicBool>,
}

impl Assistants {
    /// Starts serving the pipe, if it isn't already.
    fn start(&self, app: &AppHandle) -> Result<(), String> {
        let mut server = self.server.lock().map_err(|_| "busy".to_string())?;
        if server.is_some() {
            return Ok(());
        }
        let waiting = self.waiting.clone();
        let next = self.next.clone();
        let ready = self.ready.clone();
        let app = app.clone();
        let started = haoua_pipe::serve(&settings::pipe_name(), move |line| {
            let answer = answer_request(&app, &waiting, &next, &ready, &line);
            json!({ "status": answer.status, "text": answer.text }).to_string()
        })
        .map_err(|error| {
            format!("Haoua couldn't open its connection for AI apps ({error}). Is another copy of Haoua open?")
        })?;
        *server = Some(started);
        Ok(())
    }

    /// Stops serving: AI apps get "turned off" or "open Haoua" at once.
    fn stop(&self) {
        let server = self.server.lock().ok().and_then(|mut server| server.take());
        if let Some(server) = server {
            server.stop();
        }
        if let Ok(mut waiting) = self.waiting.lock() {
            for (_, reply) in waiting.drain() {
                let _ = reply.send(Answer {
                    status: "refused".into(),
                    text: settings_off_text(),
                });
            }
        }
    }
}

fn settings_off_text() -> String {
    haoua_mcp::TURNED_OFF.to_string()
}

/// Hands one request to the editor page and waits for its answer.
fn answer_request(
    app: &AppHandle,
    waiting: &Mutex<HashMap<u64, mpsc::Sender<Answer>>>,
    next: &AtomicU64,
    ready: &AtomicBool,
    line: &str,
) -> Answer {
    let unavailable = || Answer {
        status: "unavailable".into(),
        text: haoua_mcp::OPEN_HAOUA.into(),
    };
    let Ok(request) = serde_json::from_str::<Value>(line) else {
        return unavailable();
    };
    if !ready.load(Ordering::SeqCst) {
        return unavailable();
    }
    let id = next.fetch_add(1, Ordering::SeqCst) + 1;
    let (reply, answer) = mpsc::channel();
    if let Ok(mut waiting) = waiting.lock() {
        waiting.insert(id, reply);
    }
    let sent = app.emit_to(
        "main",
        "ai-request",
        Request {
            id,
            tool: request["tool"].as_str().unwrap_or_default().into(),
            arguments: request["arguments"].clone(),
            client: request["client"].as_str().unwrap_or("An AI app").into(),
        },
    );
    let result = if sent.is_ok() {
        answer.recv_timeout(AUTHOR_WAIT).unwrap_or(Answer {
            status: "refused".into(),
            text: "The author didn't answer in Haoua Studio within 15 minutes. Ask again when they're ready.".into(),
        })
    } else {
        unavailable()
    };
    if let Ok(mut waiting) = waiting.lock() {
        waiting.remove(&id);
    }
    result
}

/// At start-up: serve the pipe if the author left the setting on.
pub fn start_if_enabled(app: &AppHandle) {
    if settings::load(&settings::settings_path()).enabled {
        let assistants = app.state::<Assistants>();
        if let Err(problem) = assistants.start(app) {
            eprintln!("{problem}");
        }
    }
}

fn save(settings: &AiSettings) -> Result<(), String> {
    settings::save(&settings::settings_path(), settings)
        .map_err(|error| format!("Haoua couldn't save the AI assistant settings ({error})."))
}

#[tauri::command]
pub fn ai_settings() -> AiSettings {
    settings::load(&settings::settings_path())
}

/// Turns "Let AI apps on this PC use Haoua" on or off, opening or closing the pipe at once.
#[tauri::command]
pub fn ai_set_enabled(
    app: AppHandle,
    assistants: State<'_, Assistants>,
    enabled: bool,
) -> Result<AiSettings, String> {
    let mut current = settings::load(&settings::settings_path());
    current.enabled = enabled;
    save(&current)?;
    if enabled {
        assistants.start(&app)?;
    } else {
        assistants.stop();
    }
    Ok(current)
}

/// The author's answer for an app: allowed (true) or refused (false).
#[tauri::command]
pub fn ai_decide(app_name: String, allowed: bool) -> Result<AiSettings, String> {
    let mut current = settings::load(&settings::settings_path());
    current.apps.insert(app_name, allowed);
    save(&current)?;
    Ok(current)
}

/// Removes an app: it asks again the next time it connects.
#[tauri::command]
pub fn ai_remove(app_name: String) -> Result<AiSettings, String> {
    let mut current = settings::load(&settings::settings_path());
    current.apps.remove(&app_name);
    save(&current)?;
    Ok(current)
}

/// The editor page listens for requests from now on.
#[tauri::command]
pub fn ai_ready(assistants: State<'_, Assistants>) {
    assistants.ready.store(true, Ordering::SeqCst);
}

/// The editor page's answer to request `id`.
#[tauri::command]
pub fn ai_respond(assistants: State<'_, Assistants>, id: u64, answer: Answer) {
    let reply = assistants
        .waiting
        .lock()
        .ok()
        .and_then(|mut waiting| waiting.remove(&id));
    if let Some(reply) = reply {
        let _ = reply.send(answer);
    }
}

fn executable() -> Result<PathBuf, String> {
    std::env::current_exe()
        .map_err(|error| format!("Haoua couldn't find where it is installed ({error})."))
}

/// The settings text other AI apps take.
#[tauri::command]
pub fn ai_setup_text() -> Result<String, String> {
    Ok(setup::setup_json(&executable()?))
}

/// Sets an AI app up to start Haoua: `claude` writes a desktop extension and opens it, so
/// Claude Desktop asks the author to install it; `lmstudio` opens LM Studio's own link.
#[tauri::command]
pub fn ai_set_up(app_name: String) -> Result<(), String> {
    let exe = executable()?;
    let target = match app_name.as_str() {
        "claude" => {
            let path = settings::settings_path().with_file_name("Haoua Studio.mcpb");
            if let Some(dir) = path.parent() {
                std::fs::create_dir_all(dir).map_err(|error| error.to_string())?;
            }
            std::fs::write(
                &path,
                setup::claude_extension(&exe, env!("CARGO_PKG_VERSION")),
            )
            .map_err(|error| format!("Haoua couldn't write the extension for Claude ({error})."))?;
            path.display().to_string()
        }
        "lmstudio" => setup::lm_studio_link(&exe),
        _ => return Err(format!("Haoua can't set up {app_name}.")),
    };
    // Windows opens the file with Claude Desktop, or the link with LM Studio.
    std::process::Command::new("explorer")
        .arg(&target)
        .spawn()
        .map(|_| ())
        .map_err(|error| format!("Haoua couldn't open {target} ({error})."))
}
