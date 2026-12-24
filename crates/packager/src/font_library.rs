//! The fonts installed on this computer (stage AQ, ADR 0060): Windows' own folder and the
//! user's, read once and remembered while a file is unchanged, grouped by family, with the
//! languages each family lacks letters for; and a family's faces, read whole and written as
//! WOFF2, for a course to keep its own copy.

use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::BufReader;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use crate::font_file::{Face, FontError, describe_file, faces};

/// The folders fonts are installed in: Windows' own, then the one each user installs into.
pub fn font_folders() -> Vec<PathBuf> {
    let mut folders = Vec::new();
    if let Some(windows) = std::env::var_os("WINDIR") {
        folders.push(Path::new(&windows).join("Fonts"));
    }
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        folders.push(
            Path::new(&local)
                .join("Microsoft")
                .join("Windows")
                .join("Fonts"),
        );
    }
    folders
}

/// The font files Haoua reads by their extension.
const FONT_FILES: [&str; 5] = ["ttf", "otf", "ttc", "otc", "woff2"];

struct Entry {
    modified: Option<SystemTime>,
    length: u64,
    faces: Vec<Face>,
}

/// An installed family, as the font menu lists it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InstalledFamily {
    pub family: String,
    /// How many faces it has: Regular, Bold, Italic…
    pub faces: usize,
    /// The languages (the keys of the letters asked about) whose letters it can't all show.
    pub missing: Vec<String>,
}

/// What this computer's font folders hold, read as it changes. Kept in path order, so that
/// among faces alike the same one is always taken.
#[derive(Default)]
pub struct FontLibrary {
    files: BTreeMap<PathBuf, Entry>,
}

impl FontLibrary {
    /// Reads the font files in `folders` that are new or changed since last time, and forgets
    /// those that are gone. A file that isn't a font Haoua reads is remembered as having none.
    pub fn refresh(&mut self, folders: &[PathBuf]) {
        let mut seen = Vec::new();
        for folder in folders {
            let Ok(listing) = fs::read_dir(folder) else {
                continue;
            };
            for item in listing.flatten() {
                let path = item.path();
                let is_font = path
                    .extension()
                    .and_then(|ext| ext.to_str())
                    .is_some_and(|ext| FONT_FILES.contains(&ext.to_ascii_lowercase().as_str()));
                let Ok(meta) = item.metadata() else {
                    continue;
                };
                if !is_font || !meta.is_file() {
                    continue;
                }
                let modified = meta.modified().ok();
                let fresh = self
                    .files
                    .get(&path)
                    .is_some_and(|held| held.modified == modified && held.length == meta.len());
                if !fresh {
                    let faces = File::open(&path)
                        .ok()
                        .and_then(|file| describe_file(&mut BufReader::new(file)).ok())
                        .unwrap_or_default();
                    self.files.insert(
                        path.clone(),
                        Entry {
                            modified,
                            length: meta.len(),
                            faces,
                        },
                    );
                }
                seen.push(path);
            }
        }
        self.files.retain(|path, _| seen.contains(path));
    }

    /// Every family, sorted by name, with the languages in `letters` (language id to the
    /// letters its text needs) whose letters its regular face can't all show.
    pub fn families(&self, letters: &BTreeMap<String, String>) -> Vec<InstalledFamily> {
        let mut families: BTreeMap<String, (String, Vec<&Face>)> = BTreeMap::new();
        for entry in self.files.values() {
            for face in &entry.faces {
                families
                    .entry(face.family.to_lowercase())
                    .or_insert_with(|| (face.family.clone(), Vec::new()))
                    .1
                    .push(face);
            }
        }
        families
            .into_values()
            .map(|(family, faces)| {
                let regular = regular_face(&faces);
                let missing = letters
                    .iter()
                    .filter(|(_, text)| {
                        text.chars()
                            .filter(|letter| !letter.is_whitespace() && !letter.is_control())
                            .any(|letter| !regular.has(letter))
                    })
                    .map(|(language, _)| language.clone())
                    .collect();
                InstalledFamily {
                    family,
                    faces: unique_styles(&faces).len(),
                    missing,
                }
            })
            .collect()
    }

    /// The faces of an installed family, read whole: Regular, Bold, Italic…, one of each
    /// weight and style. An error when this computer has no such family.
    pub fn family_faces(&self, family: &str) -> Result<Vec<Face>, FontError> {
        let wanted = family.to_lowercase();
        let mut paths: Vec<&PathBuf> = self
            .files
            .iter()
            .filter(|(_, entry)| {
                entry
                    .faces
                    .iter()
                    .any(|face| face.family.to_lowercase() == wanted)
            })
            .map(|(path, _)| path)
            .collect();
        paths.sort();
        let mut read = Vec::new();
        for path in paths {
            let Ok(bytes) = fs::read(path) else {
                continue;
            };
            read.extend(
                faces(&bytes)?
                    .into_iter()
                    .filter(|face| face.family.to_lowercase() == wanted),
            );
        }
        let read = unique_styles(&read.iter().collect::<Vec<_>>())
            .into_iter()
            .cloned()
            .collect::<Vec<_>>();
        if read.is_empty() {
            return Err(FontError::NotAFont);
        }
        Ok(read)
    }
}

/// One face of each weight (or weight range) and style, the first found.
fn unique_styles<'a>(faces: &[&'a Face]) -> Vec<&'a Face> {
    let mut kept: Vec<&Face> = Vec::new();
    for face in faces {
        let same = |held: &&Face| {
            held.weight == face.weight
                && held.italic == face.italic
                && held.weight_range == face.weight_range
        };
        if !kept.iter().any(same) {
            kept.push(face);
        }
    }
    kept
}

/// The face a family's text is drawn in when it isn't bold or italic: upright, weight nearest
/// 400. `faces` is never empty.
pub fn regular_face<'a>(faces: &[&'a Face]) -> &'a Face {
    faces
        .iter()
        .min_by_key(|face| {
            let weight = match face.weight_range {
                Some((low, high)) if (low..=high).contains(&400) => 400,
                _ => face.weight,
            };
            (face.italic, weight.abs_diff(400))
        })
        .copied()
        .expect("a family has a face")
}

/// Each face written as WOFF2, several at once: a big family takes a second or two a face.
pub fn woff2_faces(faces: &[Face]) -> Vec<Vec<u8>> {
    std::thread::scope(|scope| {
        let writing: Vec<_> = faces
            .iter()
            .map(|face| scope.spawn(move || face.woff2().unwrap_or_default()))
            .collect();
        writing
            .into_iter()
            .map(|handle| handle.join().unwrap_or_default())
            .collect()
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::font_file::tests::font;

    fn letters(pairs: &[(&str, &str)]) -> BTreeMap<String, String> {
        pairs
            .iter()
            .map(|(id, text)| (id.to_string(), text.to_string()))
            .collect()
    }

    #[test]
    fn lists_families_with_the_languages_they_lack() {
        let folder = tempfile::tempdir().unwrap();
        let latin = [(0x20, 0x7e)];
        let both = [(0x20, 0x7e), (0x600, 0x6ff)];
        for (name, bytes) in [
            (
                "brand.ttf",
                font("Brand Sans", "Regular", 400, false, &latin),
            ),
            (
                "brandbd.ttf",
                font("Brand Sans", "Bold", 700, false, &latin),
            ),
            ("naskh.otf", font("Naskh", "Regular", 400, false, &both)),
            ("notes.txt", b"not a font".to_vec()),
            ("broken.ttf", b"broken".to_vec()),
        ] {
            fs::write(folder.path().join(name), bytes).unwrap();
        }
        let mut library = FontLibrary::default();
        library.refresh(&[folder.path().to_path_buf()]);
        let asked = letters(&[("en", "Hello"), ("ar", "مرحبا")]);
        assert_eq!(
            library.families(&asked),
            [
                InstalledFamily {
                    family: "Brand Sans".into(),
                    faces: 2,
                    missing: vec!["ar".into()],
                },
                InstalledFamily {
                    family: "Naskh".into(),
                    faces: 1,
                    missing: vec![],
                },
            ]
        );
        let faces = library.family_faces("brand sans").unwrap();
        assert_eq!(
            faces.iter().map(|face| face.weight).collect::<Vec<_>>(),
            [400, 700]
        );
        assert!(library.family_faces("Missing").is_err());

        // A font removed from the folder is gone from the list.
        fs::remove_file(folder.path().join("naskh.otf")).unwrap();
        library.refresh(&[folder.path().to_path_buf()]);
        assert_eq!(library.families(&asked).len(), 1);
    }

    #[test]
    fn writes_every_face_of_a_family() {
        let faces = faces(&font("Brand Sans", "Regular", 400, false, &[(0x41, 0x5a)])).unwrap();
        let written = woff2_faces(&faces);
        assert_eq!(written.len(), 1);
        assert_eq!(&written[0][..4], b"wOF2");
    }

    /// Windows' own fonts, listed as the font menu lists them: Windows only.
    #[test]
    #[cfg(windows)]
    fn lists_windows_own_fonts() {
        let mut library = FontLibrary::default();
        let started = std::time::Instant::now();
        library.refresh(&font_folders());
        let families = library.families(&letters(&[("en", "Hello"), ("ar", "مرحبا")]));
        let arial = families
            .iter()
            .find(|family| family.family == "Arial")
            .expect("Windows has Arial");
        assert!(arial.faces >= 4 && arial.missing.is_empty(), "{arial:?}");
        // Arial Narrow, whose typographic family is Arial, is listed apart.
        let faces = library.family_faces("Arial").unwrap();
        let styles: Vec<&str> = faces.iter().map(|face| face.style.as_str()).collect();
        assert!(faces.iter().all(|face| face.family == "Arial"));
        assert!(
            styles.iter().all(|style| !style.contains("Narrow")),
            "{styles:?}"
        );
        let wingdings = families.iter().find(|family| family.family == "Wingdings");
        if let Some(wingdings) = wingdings {
            assert!(wingdings.missing.contains(&"ar".to_string()));
        }
        eprintln!("{} families in {:?}", families.len(), started.elapsed());
    }
}
