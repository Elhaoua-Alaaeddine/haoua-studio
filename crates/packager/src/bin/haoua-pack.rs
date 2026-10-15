//! Builds a SCORM package from an exported course.json, for tests, CI and support.

use std::fs;
use std::path::PathBuf;
use std::process::ExitCode;

use haoua_packager::{AssetFile, CourseInfo, PackageInput, Standard, build_package};

const USAGE: &str = "Usage: haoua-pack --course <course.json> --assets <folder> --player <folder> --fonts <folder> --out <package.zip>";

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
    let mut course = None;
    let mut assets = None;
    let mut player = None;
    let mut fonts = None;
    let mut out = None;
    let mut args = std::env::args().skip(1);
    while let Some(flag) = args.next() {
        let value = args
            .next()
            .ok_or_else(|| format!("{flag} needs a value. {USAGE}"))?;
        let slot = match flag.as_str() {
            "--course" => &mut course,
            "--assets" => &mut assets,
            "--player" => &mut player,
            "--fonts" => &mut fonts,
            "--out" => &mut out,
            _ => return Err(format!("Unknown option {flag}. {USAGE}")),
        };
        *slot = Some(PathBuf::from(value));
    }
    let required = |value: Option<PathBuf>, name: &str| {
        value.ok_or_else(|| format!("{name} is missing. {USAGE}"))
    };
    let course = required(course, "--course")?;
    let assets_dir = required(assets, "--assets")?;
    let out = required(out, "--out")?;

    let course_json = fs::read_to_string(&course)
        .map_err(|error| format!("{} could not be read: {error}", course.display()))?;
    let info = CourseInfo::from_json(&course_json)?;
    let assets = info
        .assets
        .into_iter()
        .map(|(key, name)| {
            // A project's assets folder names files by key; a sample folder by their own name.
            let by_key = assets_dir.join(&key);
            let source = if by_key.exists() {
                by_key
            } else {
                assets_dir.join(&name)
            };
            AssetFile { key, name, source }
        })
        .collect();
    let input = PackageInput {
        course_json,
        course_id: info.id,
        title: info.title,
        standard: Standard::Scorm2004,
        player_dir: required(player, "--player")?,
        fonts_dir: required(fonts, "--fonts")?,
        assets,
    };
    let files = build_package(&input, &out).map_err(|error| error.to_string())?;
    Ok(format!("Wrote {} ({} files)", out.display(), files.len()))
}
