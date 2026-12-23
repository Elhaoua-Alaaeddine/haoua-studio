//! Builds the SCORM or cmi5 zip from course.json, the player bundle, the fonts and the assets.

use std::collections::BTreeMap;
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, DateTime, ZipWriter};

use crate::images::compress_jpeg;
use crate::manifest::{Cmi5Course, cmi5_xml, index_html, scorm12_manifest, scorm2004_manifest};

/// The standard a package is published for (chosen at Publish; SCORM 2004 by default,
/// decision 65).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Standard {
    Scorm2004,
    Scorm12,
    Cmi5,
}

impl Standard {
    /// The `data-lms` value the player reads to pick its LMS adapter.
    fn lms_attribute(self) -> &'static str {
        match self {
            Standard::Scorm2004 => "scorm2004",
            Standard::Scorm12 => "scorm12",
            Standard::Cmi5 => "cmi5",
        }
    }

    /// Reads "2004", "1.2" or "cmi5", as the CLI and the editor name them.
    pub fn parse(name: &str) -> Option<Self> {
        match name {
            "2004" | "scorm2004" => Some(Standard::Scorm2004),
            "1.2" | "scorm12" => Some(Standard::Scorm12),
            "cmi5" => Some(Standard::Cmi5),
            _ => None,
        }
    }
}

/// One asset file: its content-addressed key in course.json and where it is on disk.
#[derive(Debug, Clone)]
pub struct AssetFile {
    pub key: String,
    /// The name the author knows it by, for error messages.
    pub name: String,
    pub source: PathBuf,
}

#[derive(Debug, Clone)]
pub struct PackageInput {
    pub course_json: String,
    /// Unique ID of the course; becomes the manifest identifier.
    pub course_id: String,
    pub title: String,
    pub standard: Standard,
    /// Folder holding haoua-player.js and haoua-player.css.
    pub player_dir: PathBuf,
    /// Folder holding fonts.css, the woff2 files and their licences.
    pub fonts_dir: PathBuf,
    pub assets: Vec<AssetFile>,
}

#[derive(Debug, thiserror::Error)]
pub enum PackageError {
    #[error("The player files are missing ({0}). Reinstall Haoua Studio, then publish again.")]
    MissingPlayer(String),
    #[error("The fonts folder {0} could not be read. Reinstall Haoua Studio, then publish again.")]
    MissingFonts(String),
    #[error(
        "The file \"{0}\" is missing from the project's assets folder. Import it again, then publish."
    )]
    MissingAsset(String),
    #[error("The package could not be written to {path}. {reason}")]
    Write { path: String, reason: String },
    #[error(
        "This cmi5 package has no tracking settings. Publish it again from Haoua Studio, with the company detail TrackingDomain filled in."
    )]
    MissingTracking,
}

/// One file of the package: bytes the packager made or changed (course.json, the manifest, a
/// recompressed photo), or a project file on disk, copied into the zip as it is written so
/// that a course with hundreds of megabytes of video is never held in memory (stage Z).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PackageEntry {
    Bytes(Vec<u8>),
    File(PathBuf),
}

impl PackageEntry {
    /// The file's contents; a file on disk is read for it. For tests and small files.
    pub fn bytes(&self) -> io::Result<Vec<u8>> {
        match self {
            PackageEntry::Bytes(bytes) => Ok(bytes.clone()),
            PackageEntry::File(path) => fs::read(path),
        }
    }

    /// Its size in bytes.
    pub fn len(&self) -> io::Result<u64> {
        match self {
            PackageEntry::Bytes(bytes) => Ok(bytes.len() as u64),
            PackageEntry::File(path) => Ok(fs::metadata(path)?.len()),
        }
    }

    pub fn is_empty(&self) -> io::Result<bool> {
        Ok(self.len()? == 0)
    }

    /// Writes its contents to `out`, a file on disk in chunks.
    pub fn copy_to(&self, out: &mut impl Write) -> io::Result<()> {
        match self {
            PackageEntry::Bytes(bytes) => out.write_all(bytes),
            PackageEntry::File(path) => {
                io::copy(&mut fs::File::open(path)?, out)?;
                Ok(())
            }
        }
    }
}

impl From<Vec<u8>> for PackageEntry {
    fn from(bytes: Vec<u8>) -> Self {
        PackageEntry::Bytes(bytes)
    }
}

/// Every file in the package, by path inside the zip. Sorted, so the zip and its manifest come
/// out the same every time for the same course.
pub type PackageFiles = BTreeMap<String, PackageEntry>;

/// Collects every file the package needs, plus the generated manifest and launch page.
pub fn package_files(input: &PackageInput) -> Result<PackageFiles, PackageError> {
    let mut files = PackageFiles::new();
    files.insert(
        "course.json".into(),
        input.course_json.clone().into_bytes().into(),
    );
    files.insert(
        "index.html".into(),
        index_html(
            &input.title,
            input.standard.lms_attribute(),
            &crate::manifest::label_languages(&input.course_json),
        )
        .into_bytes()
        .into(),
    );
    for name in ["haoua-player.js", "haoua-player.css"] {
        let path = input.player_dir.join(name);
        let bytes =
            fs::read(&path).map_err(|_| PackageError::MissingPlayer(path.display().to_string()))?;
        files.insert(name.into(), bytes.into());
    }
    // Only the fonts the course uses (user, 29 Oct).
    let families = crate::fonts::used_families(&input.course_json);
    crate::fonts::add_fonts(&input.fonts_dir, &families, &mut files)
        .map_err(|_| PackageError::MissingFonts(input.fonts_dir.display().to_string()))?;
    // Phosphor's MIT notice, when the course has icons (stage M).
    crate::licences::add_licences(&input.course_json, &mut files);
    // Each voiceover's captions as WebVTT too (stage N).
    crate::captions::add_captions(&input.course_json, &mut files);
    for asset in &input.assets {
        let missing = || PackageError::MissingAsset(asset.name.clone());
        // Photos are smaller at JPEG quality 80, as the current courses publish them; photos
        // are small enough to recompress in memory. Everything else is copied from disk when
        // the zip is written.
        let entry = if is_jpeg(&asset.key) {
            let bytes = fs::read(&asset.source).map_err(|_| missing())?;
            PackageEntry::Bytes(compress_jpeg(&bytes))
        } else {
            if !asset.source.is_file() {
                return Err(missing());
            }
            PackageEntry::File(asset.source.clone())
        };
        files.insert(format!("assets/{}", asset.key), entry);
    }

    let listed: Vec<String> = files.keys().cloned().collect();
    let identifier = format!("haoua-{}", input.course_id);
    match input.standard {
        Standard::Scorm2004 | Standard::Scorm12 => {
            let manifest = if input.standard == Standard::Scorm2004 {
                scorm2004_manifest(&identifier, &input.title, &listed)
            } else {
                scorm12_manifest(&identifier, &input.title, &listed)
            };
            files.insert("imsmanifest.xml".into(), manifest.into_bytes().into());
        }
        Standard::Cmi5 => {
            let course = cmi5_course(&input.course_json).ok_or(PackageError::MissingTracking)?;
            files.insert("cmi5.xml".into(), cmi5_xml(&course).into_bytes().into());
        }
    }
    Ok(files)
}

/// The course structure from course.json: its titles and the `tracking` section Publish wrote.
fn cmi5_course(course_json: &str) -> Option<Cmi5Course> {
    let course: serde_json::Value = serde_json::from_str(course_json).ok()?;
    let tracking = &course["tracking"];
    let iri = tracking["courseIri"].as_str()?.trim();
    if !iri.starts_with("https://") {
        return None;
    }
    let cmi5 = &tracking["cmi5"];
    let move_on = cmi5["moveOn"].as_str().unwrap_or("CompletedAndPassed");
    let launch_method = cmi5["launchMethod"].as_str().unwrap_or("AnyWindow");
    let known = |value: &str, allowed: &[&str]| allowed.contains(&value);
    if !known(move_on, &["CompletedAndPassed", "Completed"])
        || !known(launch_method, &["AnyWindow", "OwnWindow"])
    {
        return None;
    }
    Some(Cmi5Course {
        titles: package_titles(&course),
        course_iri: iri.to_owned(),
        move_on: move_on.to_owned(),
        mastery_score: cmi5["masteryScore"]
            .as_f64()
            .filter(|score| (0.0..=1.0).contains(score)),
        launch_method: launch_method.to_owned(),
    })
}

fn is_jpeg(key: &str) -> bool {
    let key = key.to_ascii_lowercase();
    key.ends_with(".jpg") || key.ends_with(".jpeg")
}

/// Every file under `dir`, except the README, at `prefix/<relative path>` with `/` separators.
/// Writes the package as a zip. Files are stored in path order with a fixed date, so
/// publishing the same course twice gives the same bytes.
pub fn write_zip(files: &PackageFiles, output: &Path) -> Result<(), PackageError> {
    let fail = |error: &(dyn std::error::Error + 'static)| PackageError::Write {
        path: output.display().to_string(),
        reason: haoua_errors::plain_reason(error),
    };
    let file = fs::File::create(output).map_err(|e| fail(&e))?;
    let mut zip = ZipWriter::new(file);
    let options = SimpleFileOptions::default()
        .compression_method(CompressionMethod::Deflated)
        .last_modified_time(DateTime::default());
    for (path, entry) in files {
        let lower = path.to_ascii_lowercase();
        // Video and sound are compressed already (stages Y and Z): deflating them again costs
        // time and saves nothing.
        let stored = [".mp4", ".m4a", ".mp3"]
            .iter()
            .any(|ext| lower.ends_with(ext));
        let size = entry.len().map_err(|e| fail(&e))?;
        let options = options
            .compression_method(if stored {
                CompressionMethod::Stored
            } else {
                CompressionMethod::Deflated
            })
            // Past 4 GB a file needs the zip64 format.
            .large_file(size >= u64::from(u32::MAX));
        zip.start_file(path.as_str(), options)
            .map_err(|e| fail(&e))?;
        entry.copy_to(&mut zip).map_err(|e| fail(&e))?;
    }
    zip.finish().map_err(|e| fail(&e))?;
    Ok(())
}

/// Builds the package and writes it to `output`. Returns the paths inside the zip.
pub fn build_package(input: &PackageInput, output: &Path) -> Result<Vec<String>, PackageError> {
    let files = package_files(input)?;
    write_zip(&files, output)?;
    Ok(files.keys().cloned().collect())
}

/// What the packager needs from course.json itself: ID, a title for the LMS catalogue, and
/// the assets it references.
pub struct CourseInfo {
    pub id: String,
    pub title: String,
    /// (key, name) of every referenced asset.
    pub assets: Vec<(String, String)>,
}

impl CourseInfo {
    pub fn from_json(course_json: &str) -> Result<Self, String> {
        let course: serde_json::Value = serde_json::from_str(course_json)
            .map_err(|error| format!("course.json is not valid JSON: {error}"))?;
        let text = |value: &serde_json::Value| value.as_str().unwrap_or_default().trim().to_owned();
        // Each language's title, joined: "Phishing / التصيّد / فشنگ".
        let titles: Vec<String> = package_titles(&course)
            .into_iter()
            .map(|(_, title)| title.trim().to_owned())
            .filter(|title| !title.is_empty())
            .collect();
        let title = if titles.is_empty() {
            "Haoua course".to_owned()
        } else {
            titles.join(" / ")
        };
        let assets = course["assets"]
            .as_array()
            .map(|assets| {
                assets
                    .iter()
                    .map(|asset| (text(&asset["key"]), text(&asset["name"])))
                    .collect()
            })
            .unwrap_or_default();
        Ok(Self {
            id: text(&course["id"]),
            title,
            assets,
        })
    }
}

/// The course's title in each language the package plays, with the tag it plays under. A package
/// with an added language lists its languages in `settings.packageLanguages` (ADR 0053), each
/// with its title under its own id; any other package plays English and Arabic.
fn package_titles(course: &serde_json::Value) -> Vec<(String, String)> {
    let text = |value: &serde_json::Value| value.as_str().unwrap_or_default().to_owned();
    if let Some(languages) = course["settings"]["packageLanguages"].as_array() {
        return languages
            .iter()
            .filter_map(|language| {
                let id = language["id"].as_str()?;
                Some((tag(&language["tag"], id), text(&course["title"][id])))
            })
            .collect();
    }
    ["en", "ar"]
        .iter()
        .map(|id| {
            (
                tag(&course["settings"]["languageTags"][id], id),
                text(&course["title"][id]),
            )
        })
        .collect()
}

/// A language tag from course.json (a dialect's, such as ar-AE), or the language's own code.
fn tag(value: &serde_json::Value, language: &str) -> String {
    value
        .as_str()
        .filter(|tag| !tag.is_empty() && tag.chars().all(|c| c.is_ascii_alphanumeric() || c == '-'))
        .unwrap_or(language)
        .to_owned()
}
