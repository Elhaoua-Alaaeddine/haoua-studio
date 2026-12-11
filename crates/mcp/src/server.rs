//! The MCP side of `Haoua Studio.exe --mcp` (stage P, ADR 0037): JSON-RPC 2.0 messages, one
//! per line, over standard input and output, as local MCP servers speak. Four methods are
//! enough: `initialize`, `ping`, `tools/list` and `tools/call`. Notifications get no answer.
//!
//! The tools that need the open project go to the Haoua window, which asks the author. Reading
//! the guide and checking an outline also work without the window, for apps the author has
//! allowed. Nothing here starts Haoua.

use std::path::PathBuf;

use serde_json::{Value, json};

use crate::precheck;
use crate::settings::{self, AiSettings};

/// The guide with Haoua's default colours, generated from the code (`pnpm guide`).
const GUIDE: &str = include_str!("../../../docs/guides/ai-authoring-guide.md");

/// Protocol versions this server can speak, newest first.
const VERSIONS: &[&str] = &["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

pub const TURNED_OFF: &str = "Haoua Studio doesn't let AI apps use it at the moment. The author can turn this on in Haoua: Help › AI assistants…";
pub const OPEN_HAOUA: &str = "Open Haoua Studio and your project, then ask again.";

/// What the window said, or that there was no window to ask.
#[derive(Debug, Clone, PartialEq)]
pub enum WindowAnswer {
    /// `status` is `ok`, `refused` or `unavailable` (the window is open but no project is).
    Answered { status: String, text: String },
    /// Haoua isn't open, or isn't serving AI apps.
    NoWindow,
}

/// The open Haoua window, as `--mcp` reaches it: through the named pipe in Haoua, a stand-in
/// in tests.
pub trait Window {
    fn ask(&self, request: &Value) -> WindowAnswer;
}

pub struct Server<W: Window> {
    window: W,
    settings_path: PathBuf,
    /// The name the AI app reported when it connected.
    client: String,
    /// Haoua Studio's version, which the AI app is told when it connects.
    version: String,
}

/// A tool: what it's called, what it does, and whether it needs the open project.
struct Tool {
    name: &'static str,
    title: &'static str,
    description: &'static str,
    outline: bool,
}

const TOOLS: &[Tool] = &[
    Tool {
        name: "get_authoring_guide",
        title: "Haoua's authoring guide",
        description: "Haoua Studio's guide to writing a course outline: the rules (copy on-screen text from the script word for word), the outline format, the layouts, icons, illustrations and animation presets. Read it before writing an outline.",
        outline: false,
    },
    Tool {
        name: "get_course_outline",
        title: "The open course as an outline",
        description: "The course open in Haoua Studio as an outline: each slide's id, its script (each part's code and words in English and Arabic), its title and what is on it now. Design the content slides and keep each slide's id.",
        outline: false,
    },
    Tool {
        name: "check_outline",
        title: "Check an outline",
        description: "Checks an outline as Haoua would before building it, and returns its messages. Fix exactly what they say and check again. Changes nothing.",
        outline: true,
    },
    Tool {
        name: "import_outline",
        title: "Build an outline into the open course",
        description: "Shows the outline to the author in Haoua Studio, each on-screen text beside the script passage it came from. Nothing changes until the author clicks Build; building is one step they can undo. Returns what was built and what was left out.",
        outline: true,
    },
    Tool {
        name: "new_project_from_outline",
        title: "Start a new project from an outline",
        description: "Opens Haoua Studio's New project dialog with this outline waiting. The author confirms the project's name, folder and client profile, then reviews the outline before it is built. The outline needs each slide's \"script\".",
        outline: true,
    },
];

impl<W: Window> Server<W> {
    pub fn new(window: W, settings_path: PathBuf) -> Self {
        Self {
            window,
            settings_path,
            client: "An AI app".into(),
            version: env!("CARGO_PKG_VERSION").into(),
        }
    }

    /// Reports `version` to AI apps: the app's own, not this crate's.
    pub fn with_version(mut self, version: &str) -> Self {
        self.version = version.into();
        self
    }

    /// Answers one line, or nothing for a notification.
    pub fn handle(&mut self, line: &str) -> Option<String> {
        let message: Value = match serde_json::from_str(line) {
            Ok(message) => message,
            Err(_) => return Some(error(Value::Null, -32700, "The message isn't valid JSON.")),
        };
        let id = message.get("id").cloned()?;
        let method = message
            .get("method")
            .and_then(Value::as_str)
            .unwrap_or_default();
        let params = message.get("params").cloned().unwrap_or(Value::Null);
        let reply = match method {
            "initialize" => self.initialize(&params),
            "ping" => json!({}),
            "tools/list" => tools_list(),
            "tools/call" => self.call(&params),
            _ => {
                return Some(error(
                    id,
                    -32601,
                    &format!("Haoua has no method called {method}."),
                ));
            }
        };
        Some(json!({ "jsonrpc": "2.0", "id": id, "result": reply }).to_string())
    }

    fn initialize(&mut self, params: &Value) -> Value {
        if let Some(name) = params
            .pointer("/clientInfo/title")
            .or_else(|| params.pointer("/clientInfo/name"))
            .and_then(Value::as_str)
            .filter(|name| !name.trim().is_empty())
        {
            self.client = name.trim().chars().take(80).collect();
        }
        let asked = params.get("protocolVersion").and_then(Value::as_str);
        let version = asked
            .filter(|v| VERSIONS.contains(v))
            .unwrap_or(VERSIONS[0]);
        json!({
            "protocolVersion": version,
            "capabilities": { "tools": { "listChanged": false } },
            "serverInfo": {
                "name": "haoua-studio",
                "title": "Haoua Studio",
                "version": self.version,
            },
            "instructions": "Haoua Studio builds bilingual (English and Arabic) e-learning courses. Read get_authoring_guide first. On-screen text must be copied from the course's script word for word; Haoua checks this itself and leaves out anything it can't find. The author confirms every change in Haoua.",
        })
    }

    fn call(&mut self, params: &Value) -> Value {
        let name = params
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or_default();
        let arguments = params
            .get("arguments")
            .cloned()
            .unwrap_or_else(|| json!({}));
        let Some(tool) = TOOLS.iter().find(|tool| tool.name == name) else {
            return result(true, &format!("Haoua has no tool called {name}."));
        };
        let current: AiSettings = settings::load(&self.settings_path);
        if !current.enabled {
            return result(true, TURNED_OFF);
        }
        if current.decision(&self.client) == Some(false) {
            return result(
                true,
                &format!(
                    "The author hasn't allowed {} to use Haoua Studio. They can allow it in Haoua: Help › AI assistants…",
                    self.client
                ),
            );
        }
        let outline_text = if tool.outline {
            match outline_argument(&arguments) {
                Ok(text) => Some(text),
                Err(problem) => return result(true, &problem),
            }
        } else {
            None
        };
        let request = json!({
            "tool": tool.name,
            "arguments": arguments,
            "client": self.client,
        });
        let answer = self.window.ask(&request);
        // Read again: the window may just have asked the author about this app.
        let allowed = settings::load(&self.settings_path).decision(&self.client) == Some(true);
        match answer {
            WindowAnswer::Answered { status, text } if status == "ok" => result(false, &text),
            WindowAnswer::Answered { status, text } if status == "refused" => result(true, &text),
            // No project in the window, or no window: some tools still work for allowed apps.
            _ if allowed && tool.name == "get_authoring_guide" => result(false, GUIDE),
            _ if allowed && tool.name == "check_outline" => {
                check_without_window(outline_text.as_deref().unwrap_or_default())
            }
            _ => result(true, OPEN_HAOUA),
        }
    }
}

/// The outline from the tool's arguments: as text, or as JSON the app sent directly.
fn outline_argument(arguments: &Value) -> Result<String, String> {
    match arguments.get("outline") {
        Some(Value::String(text)) => Ok(text.clone()),
        Some(value @ Value::Object(_)) => Ok(value.to_string()),
        _ => Err(r#"Send the outline as "outline": the whole outline, as JSON."#.into()),
    }
}

fn check_without_window(text: &str) -> Value {
    let outline = match precheck::parse(text) {
        Ok(outline) => outline,
        Err(problem) => return result(true, &problem),
    };
    let checked = precheck::check(&outline);
    let note = "Checked without the Haoua window: the format, the names, and each on-screen text against the script in this outline. Haoua checks it again against the project's own script when it is imported.";
    let list = |items: &[String]| {
        items
            .iter()
            .map(|item| format!("- {item}"))
            .collect::<Vec<_>>()
            .join("\n")
    };
    // Session 3 (ADR 0048): changes beyond the defaults, which the author approves.
    let changes = if checked.changes.is_empty() {
        String::new()
    } else {
        format!(
            "These are changes beyond the defaults. The author approves each one in Haoua before it is built. If the author didn't ask for one, send the whole outline again without it.\n{}\n\n",
            list(&checked.changes)
        )
    };
    if checked.problems.is_empty() {
        result(false, &format!("No problems found.\n\n{changes}{note}"))
    } else {
        result(
            false,
            &format!(
                "Haoua can't build this outline yet: fix exactly these, then send the whole outline again.\n{}\n\n{changes}{note}",
                list(&checked.problems)
            ),
        )
    }
}

fn tools_list() -> Value {
    let outline_input = json!({
        "type": "object",
        "properties": {
            "outline": { "type": "string", "description": "The whole outline, as JSON." },
        },
        "required": ["outline"],
    });
    let tools: Vec<Value> = TOOLS
        .iter()
        .map(|tool| {
            json!({
                "name": tool.name,
                "title": tool.title,
                "description": tool.description,
                "inputSchema": if tool.outline { outline_input.clone() } else { json!({ "type": "object", "properties": {} }) },
            })
        })
        .collect();
    json!({ "tools": tools })
}

fn result(is_error: bool, text: &str) -> Value {
    json!({ "content": [{ "type": "text", "text": text }], "isError": is_error })
}

fn error(id: Value, code: i64, message: &str) -> String {
    json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": message } }).to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;
    use std::rc::Rc;

    /// A stand-in window: answers from a script, and remembers what it was asked.
    #[derive(Clone, Default)]
    struct FakeWindow {
        answer: Rc<RefCell<Option<WindowAnswer>>>,
        asked: Rc<RefCell<Vec<Value>>>,
    }

    impl Window for FakeWindow {
        fn ask(&self, request: &Value) -> WindowAnswer {
            self.asked.borrow_mut().push(request.clone());
            self.answer
                .borrow()
                .clone()
                .unwrap_or(WindowAnswer::NoWindow)
        }
    }

    fn server(
        enabled: bool,
        apps: &[(&str, bool)],
    ) -> (Server<FakeWindow>, FakeWindow, tempfile::TempDir) {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("ai-assistants.json");
        let mut settings = AiSettings {
            enabled,
            ..Default::default()
        };
        for (name, allowed) in apps {
            settings.apps.insert((*name).into(), *allowed);
        }
        settings::save(&path, &settings).unwrap();
        let window = FakeWindow::default();
        (Server::new(window.clone(), path), window, dir)
    }

    fn send(server: &mut Server<FakeWindow>, message: Value) -> Value {
        serde_json::from_str(&server.handle(&message.to_string()).unwrap()).unwrap()
    }

    fn initialize(server: &mut Server<FakeWindow>, name: &str) -> Value {
        send(
            server,
            json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {
                "protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": { "name": name, "version": "1.0" }
            }}),
        )
    }

    fn call(server: &mut Server<FakeWindow>, tool: &str, arguments: Value) -> (bool, String) {
        let reply = send(
            server,
            json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": { "name": tool, "arguments": arguments }}),
        );
        let result = &reply["result"];
        (
            result["isError"].as_bool().unwrap(),
            result["content"][0]["text"].as_str().unwrap().to_string(),
        )
    }

    #[test]
    fn introduces_itself_and_lists_its_tools() {
        let (server, _, _dir) = server(true, &[]);
        // The app's version, not this crate's.
        let mut server = server.with_version("9.8.7");
        let reply = initialize(&mut server, "Test app");
        assert_eq!(reply["result"]["protocolVersion"], "2025-06-18");
        assert_eq!(reply["result"]["serverInfo"]["name"], "haoua-studio");
        assert_eq!(reply["result"]["serverInfo"]["version"], "9.8.7");
        // A notification gets no answer; ping does.
        assert_eq!(
            server.handle(r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#),
            None
        );
        assert_eq!(
            send(
                &mut server,
                json!({ "jsonrpc": "2.0", "id": 3, "method": "ping" })
            )["result"],
            json!({})
        );
        let tools = send(
            &mut server,
            json!({ "jsonrpc": "2.0", "id": 4, "method": "tools/list" }),
        );
        let names: Vec<&str> = tools["result"]["tools"]
            .as_array()
            .unwrap()
            .iter()
            .map(|t| t["name"].as_str().unwrap())
            .collect();
        assert_eq!(
            names,
            [
                "get_authoring_guide",
                "get_course_outline",
                "check_outline",
                "import_outline",
                "new_project_from_outline"
            ]
        );
        // Nothing that deletes, publishes or reads files.
        for name in names {
            assert!(
                !name.contains("delete") && !name.contains("publish") && !name.contains("file")
            );
        }
        assert_eq!(
            send(
                &mut server,
                json!({ "jsonrpc": "2.0", "id": 5, "method": "files/read" })
            )["error"]["code"],
            -32601
        );
        assert_eq!(
            server.handle("{oops").map(|r| r.contains("-32700")),
            Some(true)
        );
    }

    #[test]
    fn does_nothing_while_turned_off() {
        let (mut server, window, _dir) = server(false, &[("Test app", true)]);
        initialize(&mut server, "Test app");
        assert_eq!(
            call(&mut server, "get_authoring_guide", json!({})),
            (true, TURNED_OFF.to_string())
        );
        assert!(window.asked.borrow().is_empty());
    }

    #[test]
    fn a_refused_app_is_told_how_to_be_allowed() {
        let (mut server, window, _dir) = server(true, &[("Test app", false)]);
        initialize(&mut server, "Test app");
        let (error, text) = call(&mut server, "get_course_outline", json!({}));
        assert!(error);
        assert!(text.contains("hasn't allowed Test app"));
        assert!(window.asked.borrow().is_empty());
    }

    #[test]
    fn without_the_window_an_allowed_app_gets_the_guide_and_the_check_only() {
        let (mut server, _window, _dir) = server(true, &[("Test app", true)]);
        initialize(&mut server, "Test app");
        let (error, guide) = call(&mut server, "get_authoring_guide", json!({}));
        assert!(!error);
        assert!(guide.contains("## Keep client material confidential"));
        let (error, checked) = call(
            &mut server,
            "check_outline",
            json!({ "outline": "{\"format\":\"haoua-outline\",\"version\":1,\"slides\":[{\"layout\":\"titleAndBody\"}]}" }),
        );
        assert!(!error);
        assert!(checked.contains("can't tell which slide of the script each is"));
        assert!(checked.contains("Checked without the Haoua window"));
        assert_eq!(
            call(&mut server, "get_course_outline", json!({})),
            (true, OPEN_HAOUA.to_string())
        );
        assert_eq!(
            call(&mut server, "import_outline", json!({ "outline": "{}" })),
            (true, OPEN_HAOUA.to_string())
        );
    }

    #[test]
    fn a_new_app_needs_the_window_to_ask_the_author() {
        let (mut server, _window, _dir) = server(true, &[]);
        initialize(&mut server, "New app");
        assert_eq!(
            call(&mut server, "get_authoring_guide", json!({})),
            (true, OPEN_HAOUA.to_string())
        );
    }

    #[test]
    fn the_window_answers_with_the_app_s_name() {
        let (mut server, window, _dir) = server(true, &[]);
        initialize(&mut server, "Claude");
        *window.answer.borrow_mut() = Some(WindowAnswer::Answered {
            status: "ok".into(),
            text: "{\"slides\":[]}".into(),
        });
        assert_eq!(
            call(&mut server, "get_course_outline", json!({})),
            (false, "{\"slides\":[]}".into())
        );
        assert_eq!(window.asked.borrow()[0]["client"], "Claude");
        assert_eq!(window.asked.borrow()[0]["tool"], "get_course_outline");
        *window.answer.borrow_mut() = Some(WindowAnswer::Answered {
            status: "refused".into(),
            text: "This client's courses don't allow AI assistants.".into(),
        });
        assert_eq!(
            call(&mut server, "get_course_outline", json!({})),
            (
                true,
                "This client's courses don't allow AI assistants.".into()
            )
        );
        // An outline tool without its outline is answered here.
        assert!(
            call(&mut server, "import_outline", json!({}))
                .1
                .contains(r#"Send the outline as "outline""#)
        );
    }
}
