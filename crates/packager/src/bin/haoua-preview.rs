//! Writes the editor's preview page (ADR 0010) into a folder, with the headers a static
//! server must send, so the end-to-end tests can serve it from an origin of its own.

use std::path::PathBuf;
use std::process::ExitCode;

use haoua_packager::preview::write_preview_dir;

const USAGE: &str = "Usage: haoua-preview --player <folder> --fonts <folder> --out-dir <folder>";

fn main() -> ExitCode {
    match run() {
        Ok(message) => {
            println!("{message}");
            ExitCode::SUCCESS
        }
        Err(message) => {
            eprintln!("{message}");
            ExitCode::FAILURE
        }
    }
}

fn run() -> Result<String, String> {
    let mut player = None;
    let mut fonts = None;
    let mut out_dir = None;
    let mut args = std::env::args().skip(1);
    while let Some(flag) = args.next() {
        let value = args
            .next()
            .ok_or_else(|| format!("{flag} needs a value. {USAGE}"))?;
        let slot = match flag.as_str() {
            "--player" => &mut player,
            "--fonts" => &mut fonts,
            "--out-dir" => &mut out_dir,
            _ => return Err(format!("Unknown option {flag}. {USAGE}")),
        };
        *slot = Some(PathBuf::from(value));
    }
    let required = |value: Option<PathBuf>, name: &str| {
        value.ok_or_else(|| format!("{name} is missing. {USAGE}"))
    };
    let player = required(player, "--player")?;
    let fonts = required(fonts, "--fonts")?;
    let out_dir = required(out_dir, "--out-dir")?;
    write_preview_dir(&player, &fonts, &out_dir)
        .map_err(|error| format!("The preview page could not be written: {error}"))?;
    Ok(format!("Wrote the preview page to {}", out_dir.display()))
}
