//! Haoua for AI assistants (stage P, ADR 0037): the local MCP server that AI apps start as
//! `Haoua Studio.exe --mcp`, the author's settings it obeys, and the outline check it can do
//! without the Haoua window. The window's side and the pipe between them are in the editor.

pub mod precheck;
pub mod server;
pub mod settings;
pub mod setup;

use std::io::{BufRead, Write};

pub use server::{OPEN_HAOUA, Server, TURNED_OFF, Window, WindowAnswer};

/// Serves MCP over `input` and `output`, one message per line, until `input` ends.
pub fn serve<W: Window>(mut server: Server<W>, input: impl BufRead, mut output: impl Write) {
    for line in input.lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        if let Some(reply) = server.handle(&line)
            && writeln!(output, "{reply}")
                .and_then(|()| output.flush())
                .is_err()
        {
            break;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    struct NoWindow;
    impl Window for NoWindow {
        fn ask(&self, _: &Value) -> WindowAnswer {
            WindowAnswer::NoWindow
        }
    }

    #[test]
    fn answers_each_request_on_its_own_line() {
        let dir = tempfile::tempdir().unwrap();
        let server = Server::new(NoWindow, dir.path().join("ai-assistants.json"));
        let input = concat!(
            r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"clientInfo":{"name":"t"}}}"#,
            "\n\n",
            r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#,
            "\n",
            r#"{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"get_course_outline"}}"#,
            "\n",
        );
        let mut output = Vec::new();
        serve(server, input.as_bytes(), &mut output);
        let lines: Vec<Value> = String::from_utf8(output)
            .unwrap()
            .lines()
            .map(|line| serde_json::from_str(line).unwrap())
            .collect();
        assert_eq!(lines.len(), 2);
        assert_eq!(lines[0]["id"], 1);
        // Settings missing: off.
        assert_eq!(lines[1]["result"]["content"][0]["text"], TURNED_OFF);
    }
}
