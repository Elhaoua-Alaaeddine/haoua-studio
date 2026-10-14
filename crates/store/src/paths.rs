//! Keeps every path the editor reads or writes inside the open project folder.
//!
//! Commands receive project-relative paths from the UI and resolve them here, so a bad or
//! malicious value (a `..` segment, an absolute path, a Windows device name, an NTFS
//! alternate data stream, or a link that leads out of the folder) is refused before any IO.

use std::path::{Component, Path, PathBuf};

#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum PathError {
    #[error("No file name was given.")]
    Empty,
    #[error("\"{0}\" points outside the project folder, so Haoua Studio will not open it.")]
    OutsideProject(String),
    #[error(
        "\"{0}\" uses a character or name that Windows does not allow in file names. Rename it and try again."
    )]
    InvalidName(String),
    #[error("The project folder {0} could not be found. It may have been moved or renamed.")]
    MissingRoot(String),
}

/// Characters Windows rejects in file names. `:` also blocks NTFS alternate data streams.
const FORBIDDEN_CHARS: &[char] = &['<', '>', ':', '"', '|', '?', '*', '/', '\\'];

/// Device names Windows reserves, with or without an extension.
const RESERVED_NAMES: &[&str] = &[
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

/// Resolves a project-relative path (`/` or `\` separators) to an absolute path inside `root`.
pub fn resolve_in_project(root: &Path, relative: &str) -> Result<PathBuf, PathError> {
    let mut resolved = root.to_path_buf();
    let mut depth = 0;
    for component in Path::new(relative).components() {
        match component {
            Component::Normal(name) => {
                let name = name
                    .to_str()
                    .filter(|name| is_valid_name(name))
                    .ok_or_else(|| PathError::InvalidName(relative.to_owned()))?;
                resolved.push(name);
                depth += 1;
            }
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(PathError::OutsideProject(relative.to_owned()));
            }
        }
    }
    if depth == 0 {
        return Err(PathError::Empty);
    }
    ensure_no_link_escape(root, &resolved, relative)?;
    Ok(resolved)
}

fn is_valid_name(name: &str) -> bool {
    if name.is_empty() || name.ends_with('.') || name.ends_with(' ') {
        return false;
    }
    if name
        .chars()
        .any(|c| c.is_control() || FORBIDDEN_CHARS.contains(&c))
    {
        return false;
    }
    let stem = name.split('.').next().unwrap_or(name).trim_end();
    !RESERVED_NAMES
        .iter()
        .any(|reserved| reserved.eq_ignore_ascii_case(stem))
}

/// Refuses paths whose deepest existing part is a symlink or junction leading outside `root`.
fn ensure_no_link_escape(root: &Path, resolved: &Path, relative: &str) -> Result<(), PathError> {
    let canonical_root = root
        .canonicalize()
        .map_err(|_| PathError::MissingRoot(root.display().to_string()))?;
    let mut existing = resolved;
    // symlink_metadata does not follow links, so a dangling link still counts as existing
    // and is then refused because it cannot be canonicalized.
    while existing.symlink_metadata().is_err() {
        existing = match existing.parent() {
            Some(parent) => parent,
            None => return Err(PathError::OutsideProject(relative.to_owned())),
        };
    }
    match existing.canonicalize() {
        Ok(canonical) if canonical.starts_with(&canonical_root) => Ok(()),
        _ => Err(PathError::OutsideProject(relative.to_owned())),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn project() -> tempfile::TempDir {
        tempfile::tempdir().expect("temp dir")
    }

    #[test]
    fn resolves_paths_inside_the_project() {
        let dir = project();
        let root = dir.path();
        assert_eq!(
            resolve_in_project(root, "assets/abc123.png"),
            Ok(root.join("assets").join("abc123.png"))
        );
        assert_eq!(
            resolve_in_project(root, "./updates/device1/000001.yupdate"),
            Ok(root.join("updates").join("device1").join("000001.yupdate"))
        );
    }

    #[test]
    fn accepts_arabic_file_names() {
        let dir = project();
        let path = resolve_in_project(dir.path(), "assets/صورة الغلاف.png").unwrap();
        assert!(path.ends_with("صورة الغلاف.png"));
    }

    #[test]
    fn refuses_empty_paths() {
        let dir = project();
        for path in ["", ".", "./"] {
            assert_eq!(
                resolve_in_project(dir.path(), path),
                Err(PathError::Empty),
                "{path:?}"
            );
        }
    }

    #[test]
    fn refuses_parent_segments() {
        let dir = project();
        for path in ["../outside.txt", "assets/../../outside.txt", "assets/.."] {
            assert!(
                matches!(
                    resolve_in_project(dir.path(), path),
                    Err(PathError::OutsideProject(_))
                ),
                "{path:?}"
            );
        }
    }

    #[cfg(windows)]
    #[test]
    fn refuses_absolute_and_drive_paths() {
        let dir = project();
        for path in [
            r"C:\Windows\win.ini",
            r"C:relative.txt",
            r"\rooted.txt",
            r"\\server\share\file.txt",
            r"\\?\C:\Windows\win.ini",
            "assets\\..\\..\\outside.txt",
        ] {
            assert!(
                matches!(
                    resolve_in_project(dir.path(), path),
                    Err(PathError::OutsideProject(_))
                ),
                "{path:?}"
            );
        }
    }

    #[test]
    fn refuses_names_windows_does_not_allow() {
        let dir = project();
        for path in [
            "assets/image.png:hidden",
            "CON",
            "assets/nul.txt",
            "aux",
            "Com1.json",
            "trailing-dot.",
            "trailing-space ",
            "what?.png",
            "star*.png",
            "tab\there.png",
        ] {
            assert!(
                matches!(
                    resolve_in_project(dir.path(), path),
                    Err(PathError::InvalidName(_))
                ),
                "{path:?}"
            );
        }
    }

    #[test]
    fn allows_names_that_only_resemble_reserved_ones() {
        let dir = project();
        for path in ["console.txt", "connect.png", "nullable.json", "com10.txt"] {
            assert!(resolve_in_project(dir.path(), path).is_ok(), "{path:?}");
        }
    }

    #[test]
    fn reports_a_missing_project_folder() {
        let dir = project();
        let missing = dir.path().join("moved-away");
        assert!(matches!(
            resolve_in_project(&missing, "assets/a.png"),
            Err(PathError::MissingRoot(_))
        ));
    }

    /// A directory junction: any Windows user can create one, unlike a symlink.
    #[cfg(windows)]
    fn link_dir(target: &Path, link: &Path) {
        let status = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(link)
            .arg(target)
            .stdout(std::process::Stdio::null())
            .status()
            .expect("run mklink");
        assert!(status.success(), "mklink /J failed");
    }

    #[cfg(unix)]
    fn link_dir(target: &Path, link: &Path) {
        std::os::unix::fs::symlink(target, link).expect("create symlink");
    }

    #[test]
    fn refuses_links_that_lead_outside_the_project() {
        let project_dir = project();
        let outside_dir = project();
        fs::write(outside_dir.path().join("secret.txt"), "outside").unwrap();
        link_dir(outside_dir.path(), &project_dir.path().join("assets"));

        for path in ["assets/secret.txt", "assets/new-file.png"] {
            assert!(
                matches!(
                    resolve_in_project(project_dir.path(), path),
                    Err(PathError::OutsideProject(_))
                ),
                "{path:?}"
            );
        }
    }
}
