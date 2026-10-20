//! Publish for LMS (stage H7): the course as a SCORM zip, built by `haoua-packager` from the
//! course.json the editor exports, the open project's pictures, and the bundled player.

use std::fs;
use std::path::{Path, PathBuf};

use haoua_packager::{AssetFile, CourseInfo, PackageInput, Standard, build_package};
use haoua_store::manifest::ASSETS_DIR;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};

use crate::preview::PreviewDirs;
use crate::project::AppState;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishRequest {
    pub course_json: String,
    /// "scorm2004" or "scorm12".
    pub standard: String,
    /// The .zip the author chose in the save dialog.
    pub output: String,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Published {
    pub path: String,
    pub files: usize,
    pub bytes: u64,
}

#[tauri::command]
pub fn publish_package(
    app: AppHandle,
    state: State<'_, AppState>,
    request: PublishRequest,
) -> Result<Published, String> {
    let root = state
        .project_root()
        .ok_or("Open a project before publishing it.")?;
    publish(&root, &PreviewDirs::for_app(&app), &request)
}

/// Builds the package; every failure comes back as a sentence the author can act on.
pub fn publish(
    root: &Path,
    dirs: &PreviewDirs,
    request: &PublishRequest,
) -> Result<Published, String> {
    let standard = Standard::parse(&request.standard)
        .ok_or_else(|| format!("Haoua can't publish \"{}\".", request.standard))?;
    let mut output = PathBuf::from(&request.output);
    if !output
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("zip"))
    {
        output.set_extension("zip");
    }
    let info = CourseInfo::from_json(&request.course_json)?;
    let assets = info
        .assets
        .into_iter()
        .map(|(key, name)| AssetFile {
            source: root.join(ASSETS_DIR).join(&key),
            key,
            name,
        })
        .collect();
    let input = PackageInput {
        course_json: request.course_json.clone(),
        course_id: info.id,
        title: info.title,
        standard,
        player_dir: dirs.player.clone(),
        fonts_dir: dirs.fonts.clone(),
        assets,
    };
    let files = build_package(&input, &output).map_err(|error| error.to_string())?;
    let bytes = fs::metadata(&output).map(|m| m.len()).unwrap_or(0);
    Ok(Published {
        path: output.display().to_string(),
        files: files.len(),
        bytes,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn setup() -> (tempfile::TempDir, PreviewDirs, PathBuf) {
        let temp = tempfile::tempdir().unwrap();
        let dirs = PreviewDirs {
            player: temp.path().join("player"),
            fonts: temp.path().join("fonts"),
        };
        fs::create_dir_all(&dirs.player).unwrap();
        fs::create_dir_all(&dirs.fonts).unwrap();
        fs::write(dirs.player.join("haoua-player.js"), "js").unwrap();
        fs::write(dirs.player.join("haoua-player.css"), "css").unwrap();
        fs::write(dirs.fonts.join("fonts.css"), "fonts").unwrap();
        let project = temp.path().join("Course");
        fs::create_dir_all(project.join(ASSETS_DIR)).unwrap();
        fs::write(project.join(ASSETS_DIR).join("abc.png"), "picture").unwrap();
        (temp, dirs, project)
    }

    const COURSE: &str = r#"{"id":"course000001","title":{"en":"Sample","ar":""},
        "assets":[{"key":"abc.png","name":"inbox.png"}]}"#;

    #[test]
    fn writes_the_zip_the_author_chose_for_either_standard() {
        let (temp, dirs, project) = setup();
        for (standard, name) in [("scorm2004", "out-2004"), ("scorm12", "out-12.zip")] {
            let request = PublishRequest {
                course_json: COURSE.into(),
                standard: standard.into(),
                output: temp.path().join(name).display().to_string(),
            };
            let published = publish(&project, &dirs, &request).unwrap();
            assert!(published.path.ends_with(".zip"));
            assert_eq!(published.files, 7);
            assert!(published.bytes > 0);
            assert!(Path::new(&published.path).exists());
        }
    }

    #[test]
    fn says_what_went_wrong() {
        let (temp, dirs, project) = setup();
        let request = |standard: &str, course: &str| PublishRequest {
            course_json: course.into(),
            standard: standard.into(),
            output: temp.path().join("out.zip").display().to_string(),
        };
        assert!(
            publish(&project, &dirs, &request("aicc", COURSE))
                .unwrap_err()
                .contains("can't publish")
        );
        let missing = COURSE.replace("abc.png", "gone.png");
        assert!(
            publish(&project, &dirs, &request("scorm2004", &missing))
                .unwrap_err()
                .contains("\"inbox.png\" is missing")
        );
    }
}
