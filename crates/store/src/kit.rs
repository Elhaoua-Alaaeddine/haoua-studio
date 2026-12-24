//! Client profiles (stage J2, ADR 0035): `<Name>.haouakit` files, one per client,
//! in a shared folder (OneDrive or SharePoint works). A kit is a zip of `kit.json` and its
//! logos under `logos/`, and its brand fonts under `fonts/` (stage AQ, ADR 0060). What
//! `kit.json` means is the editor's business; this module lists kits, saves one, and reads or
//! imports its logos and fonts. Only `logos/<file>` and `fonts/<file>.woff2` entries are read.

use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, DateTime, ZipArchive, ZipWriter};

use crate::assets::{ImportedAsset, import_asset_bytes};
use crate::error::{Result, StoreError};
use crate::fs_util::{TEMP_EXTENSION, is_valid_file_name};

pub const KIT_EXTENSION: &str = "haouakit";
/// The shared folder's name (ADR 0035); it was "Brand kits" before 21 Nov 2026.
pub const PROFILES_FOLDER: &str = "Client profiles";
pub const OLD_PROFILES_FOLDER: &str = "Brand kits";
const KIT_JSON: &str = "kit.json";
const LOGOS_DIR: &str = "logos";
const FONTS_DIR: &str = "fonts";
/// A kit's logos are pictures; the largest real logo is far smaller.
const MAX_LOGO_BYTES: u64 = 20 * 1024 * 1024;
/// A brand font's face, as WOFF2; the largest real ones (Chinese, Japanese) are far smaller.
const MAX_FONT_BYTES: u64 = 64 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KitEntry {
    pub path: String,
    pub kit: Value,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KitListing {
    pub kits: Vec<KitEntry>,
    /// Kit files that couldn't be read, by file name: damaged, or still syncing.
    pub problems: Vec<String>,
}

/// One logo to save: `source` is a picture file on disk, `kit:logos/<file>` to keep one from
/// the kit being replaced, or `asset:<key>` for a picture of the open project ("New from this
/// course").
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogoSource {
    /// `client` or `ours`.
    pub slot: String,
    /// `base` or `ar`.
    pub language: String,
    pub source: String,
}

/// One face of a brand font to save (stage AQ): `entry` is its file name under `fonts/`,
/// `source` `asset:<key>` for a WOFF2 file of the open project, or `kit:fonts/<file>` to keep
/// one from the kit being replaced.
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FontSource {
    pub entry: String,
    pub source: String,
}

/// A brand font's face copied into a project: its entry in the kit and the asset it is now.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KitFont {
    pub entry: String,
    pub asset: ImportedAsset,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KitLogo {
    pub slot: String,
    pub language: String,
    pub asset: ImportedAsset,
}

fn damaged(path: &Path) -> StoreError {
    StoreError::NotAKit(path.display().to_string())
}

fn is_kit(path: &Path) -> bool {
    path.extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case(KIT_EXTENSION))
}

/// The kits in `folder`, sorted by file name. A folder that isn't there yet has none.
pub fn list_kits(folder: &Path) -> Result<KitListing> {
    let mut listing = KitListing::default();
    let Ok(entries) = fs::read_dir(folder) else {
        return Ok(listing);
    };
    let mut paths: Vec<PathBuf> = entries
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| path.is_file() && is_kit(path))
        .collect();
    paths.sort();
    for path in paths {
        match read_kit(&path) {
            Ok(kit) => listing.kits.push(KitEntry {
                path: path.display().to_string(),
                kit,
            }),
            Err(_) => listing.problems.push(
                path.file_name()
                    .map(|name| name.to_string_lossy().into_owned())
                    .unwrap_or_default(),
            ),
        }
    }
    Ok(listing)
}

fn open_kit(path: &Path) -> Result<ZipArchive<File>> {
    if !is_kit(path) {
        return Err(damaged(path));
    }
    let file = File::open(path).map_err(|error| StoreError::io("open", path, error))?;
    ZipArchive::new(file).map_err(|_| damaged(path))
}

pub fn read_kit(path: &Path) -> Result<Value> {
    let mut zip = open_kit(path)?;
    let mut text = String::new();
    zip.by_name(KIT_JSON)
        .map_err(|_| damaged(path))?
        .read_to_string(&mut text)
        .map_err(|_| damaged(path))?;
    serde_json::from_str(&text).map_err(|_| damaged(path))
}

/// `logos/<file>`, where the file name is plain.
fn is_logo_entry(entry: &str) -> bool {
    entry
        .strip_prefix(&format!("{LOGOS_DIR}/"))
        .is_some_and(|name| is_valid_file_name(name) && !name.contains('/'))
}

/// `fonts/<file>.woff2`, where the file name is plain.
fn is_font_entry(entry: &str) -> bool {
    entry
        .strip_prefix(&format!("{FONTS_DIR}/"))
        .is_some_and(|name| {
            is_valid_file_name(name) && !name.contains('/') && extension_of(name) == "woff2"
        })
}

/// The logo slots this version saves; a newer Haoua's other slots are kept as they are.
const LOGO_SLOTS: &[&str] = &["client", "ours"];

/// ADR 0061 (user, 24 Dec 2026): from the kit being replaced, what this version doesn't know:
/// every entry outside `kit.json`, `logos/` and `fonts/`, and the logos of slots it doesn't
/// know, with their place in `kit.json`'s logos map. 0.8.9 dropped 0.8.10's brand fonts
/// this way. Entries this save writes itself win.
fn keep_unknown_entries(
    from: &Path,
    files: &mut Vec<(String, Vec<u8>)>,
    logos: &mut serde_json::Map<String, Value>,
) -> Result<()> {
    let old = read_kit(from)?;
    let mut kept_logos: Vec<String> = Vec::new();
    if let Some(map) = old.get("logos").and_then(Value::as_object) {
        for (slot, entries) in map {
            if LOGO_SLOTS.contains(&slot.as_str()) || logos.contains_key(slot) {
                continue;
            }
            logos.insert(slot.clone(), entries.clone());
            if let Some(entries) = entries.as_object() {
                kept_logos.extend(entries.values().filter_map(Value::as_str).map(String::from));
            }
        }
    }
    let mut zip = open_kit(from)?;
    let names = zip
        .file_names()
        .map(|name| name.map(|name| name.to_string()))
        .collect::<std::result::Result<Vec<String>, _>>()
        .map_err(|_| damaged(from))?;
    for name in names {
        let top = name.split('/').next().unwrap_or_default();
        let unknown = name != KIT_JSON
            && !name.ends_with('/')
            && (![LOGOS_DIR, FONTS_DIR].contains(&top) || kept_logos.contains(&name));
        if !unknown || files.iter().any(|(each, _)| *each == name) {
            continue;
        }
        let mut file = zip.by_name(&name).map_err(|_| damaged(from))?;
        if file.size() > MAX_FONT_BYTES {
            return Err(damaged(from));
        }
        let mut bytes = Vec::new();
        (&mut file)
            .take(MAX_FONT_BYTES)
            .read_to_end(&mut bytes)
            .map_err(|_| damaged(from))?;
        files.push((name, bytes));
    }
    Ok(())
}

/// An entry's bytes, refused past `max`.
fn read_entry(path: &Path, entry: &str, max: u64) -> Result<Vec<u8>> {
    let mut zip = open_kit(path)?;
    let file = zip.by_name(entry).map_err(|_| damaged(path))?;
    if file.size() > max {
        return Err(damaged(path));
    }
    let mut bytes = Vec::new();
    file.take(max)
        .read_to_end(&mut bytes)
        .map_err(|_| damaged(path))?;
    Ok(bytes)
}

/// A logo's bytes, for the editor's previews.
pub fn read_kit_logo(path: &Path, entry: &str) -> Result<Vec<u8>> {
    if !is_logo_entry(entry) {
        return Err(damaged(path));
    }
    let mut zip = open_kit(path)?;
    let file = zip.by_name(entry).map_err(|_| damaged(path))?;
    if file.size() > MAX_LOGO_BYTES {
        return Err(damaged(path));
    }
    let mut bytes = Vec::new();
    file.take(MAX_LOGO_BYTES)
        .read_to_end(&mut bytes)
        .map_err(|_| damaged(path))?;
    Ok(bytes)
}

fn extension_of(name: &str) -> String {
    Path::new(name)
        .extension()
        .and_then(|ext| ext.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase()
}

const LOGO_TYPES: &[&str] = &["png", "jpg", "jpeg", "gif", "webp", "svg"];

/// Saves a kit: over `replacing` when given, else as `<folder>/<file name>.haouakit`, or
/// `<file name> (2).haouakit` when that is taken. `kit.json` gets a `logos` map of what was
/// saved. Written to a temporary file first, so a synced folder never sees half a kit.
pub fn save_kit(
    folder: &Path,
    replacing: Option<&Path>,
    assets: Option<&Path>,
    file_name: &str,
    kit: &Value,
    logos: &[LogoSource],
) -> Result<String> {
    save_kit_with_fonts(folder, replacing, assets, file_name, kit, logos, &[])
}

/// `save_kit`, with the faces of the profile's brand fonts under `fonts/` (stage AQ), which
/// `kit.json` names by entry.
pub fn save_kit_with_fonts(
    folder: &Path,
    replacing: Option<&Path>,
    assets: Option<&Path>,
    file_name: &str,
    kit: &Value,
    logos: &[LogoSource],
    fonts: &[FontSource],
) -> Result<String> {
    if !is_valid_file_name(file_name) {
        return Err(StoreError::InvalidName(file_name.to_string()));
    }
    let output = match replacing {
        Some(path) if is_kit(path) => path.to_path_buf(),
        Some(path) => return Err(damaged(path)),
        None => {
            fs::create_dir_all(folder).map_err(|error| StoreError::io("create", folder, error))?;
            let mut candidate = folder.join(format!("{file_name}.{KIT_EXTENSION}"));
            let mut number = 2;
            while candidate.exists() {
                candidate = folder.join(format!("{file_name} ({number}).{KIT_EXTENSION}"));
                number += 1;
            }
            candidate
        }
    };

    let mut files: Vec<(String, Vec<u8>)> = Vec::new();
    let mut map = serde_json::Map::new();
    for logo in logos {
        if !["client", "ours"].contains(&logo.slot.as_str())
            || !["base", "ar"].contains(&logo.language.as_str())
        {
            return Err(StoreError::InvalidName(format!(
                "{}/{}",
                logo.slot, logo.language
            )));
        }
        let (bytes, ext) = if let Some(key) = logo.source.strip_prefix("asset:") {
            let dir = assets.ok_or_else(|| damaged(&output))?;
            if !is_valid_file_name(key) || key.contains('/') {
                return Err(StoreError::InvalidName(key.to_string()));
            }
            let path = dir.join(key);
            let bytes = fs::read(&path).map_err(|error| StoreError::io("open", &path, error))?;
            (bytes, extension_of(key))
        } else if let Some(entry) = logo.source.strip_prefix("kit:") {
            let from = replacing.ok_or_else(|| damaged(&output))?;
            (read_kit_logo(from, entry)?, extension_of(entry))
        } else {
            let source = Path::new(&logo.source);
            let ext = extension_of(&logo.source);
            if !LOGO_TYPES.contains(&ext.as_str()) {
                return Err(StoreError::UnsupportedFile(ext));
            }
            let bytes = fs::read(source).map_err(|error| StoreError::io("open", source, error))?;
            (bytes, ext)
        };
        let entry = format!("{LOGOS_DIR}/{}-{}.{ext}", logo.slot, logo.language);
        map.entry(logo.slot.clone())
            .or_insert_with(|| Value::Object(serde_json::Map::new()))
            .as_object_mut()
            .map(|slot| slot.insert(logo.language.clone(), Value::String(entry.clone())));
        files.push((entry, bytes));
    }
    for font in fonts {
        let entry = format!("{FONTS_DIR}/{}", font.entry);
        if !is_font_entry(&entry) {
            return Err(StoreError::InvalidName(font.entry.clone()));
        }
        let bytes = if let Some(key) = font.source.strip_prefix("asset:") {
            let dir = assets.ok_or_else(|| damaged(&output))?;
            if !is_valid_file_name(key) || key.contains('/') {
                return Err(StoreError::InvalidName(key.to_string()));
            }
            let path = dir.join(key);
            fs::read(&path).map_err(|error| StoreError::io("open", &path, error))?
        } else if let Some(from_entry) = font.source.strip_prefix("kit:") {
            let from = replacing.ok_or_else(|| damaged(&output))?;
            if !is_font_entry(from_entry) {
                return Err(damaged(from));
            }
            read_entry(from, from_entry, MAX_FONT_BYTES)?
        } else {
            return Err(StoreError::InvalidName(font.source.clone()));
        };
        if !files.iter().any(|(name, _)| *name == entry) {
            files.push((entry, bytes));
        }
    }
    // ADR 0061: what a newer Haoua put in the kit this version doesn't know stays.
    if let Some(from) = replacing.filter(|path| path.exists()) {
        keep_unknown_entries(from, &mut files, &mut map)?;
    }
    let mut kit = kit.clone();
    if let Some(object) = kit.as_object_mut() {
        object.insert("logos".into(), Value::Object(map));
    }
    let json = serde_json::to_vec_pretty(&kit).map_err(|_| damaged(&output))?;
    files.insert(0, (KIT_JSON.into(), json));

    let temp = output.with_extension(TEMP_EXTENSION);
    let write = || -> std::io::Result<()> {
        let mut zip = ZipWriter::new(File::create(&temp)?);
        let options = SimpleFileOptions::default()
            .compression_method(CompressionMethod::Deflated)
            .last_modified_time(DateTime::default());
        for (name, bytes) in &files {
            zip.start_file(name.as_str(), options)?;
            zip.write_all(bytes)?;
        }
        zip.finish()?.sync_all()?;
        fs::rename(&temp, &output)
    };
    write().map_err(|error| {
        let _ = fs::remove_file(&temp);
        StoreError::io("save", &output, error)
    })?;
    Ok(output.display().to_string())
}

/// Copies the kit's logos into the project's assets, so the course keeps them without the kit.
pub fn import_kit_logos(root: &Path, path: &Path) -> Result<Vec<KitLogo>> {
    let kit = read_kit(path)?;
    let mut imported = Vec::new();
    let Some(logos) = kit.get("logos").and_then(Value::as_object) else {
        return Ok(imported);
    };
    for (slot, languages) in logos {
        let Some(languages) = languages.as_object() else {
            continue;
        };
        for (language, entry) in languages {
            let Some(entry) = entry.as_str() else {
                continue;
            };
            let bytes = read_kit_logo(path, entry)?;
            let name = entry.rsplit('/').next().unwrap_or(entry);
            imported.push(KitLogo {
                slot: slot.clone(),
                language: language.clone(),
                asset: import_asset_bytes(root, &bytes, name)?,
            });
        }
    }
    Ok(imported)
}

/// Copies the kit's brand fonts into the project's assets (stage AQ), so the course keeps its own
/// copy: every `fonts/<file>.woff2` entry.
pub fn import_kit_fonts(root: &Path, path: &Path) -> Result<Vec<KitFont>> {
    let entries: Vec<String> = {
        let zip = open_kit(path)?;
        zip.file_names()
            .filter_map(|name| name.ok())
            .filter(|name| is_font_entry(name))
            .map(|name| name.into_owned())
            .collect()
    };
    let mut imported = Vec::new();
    for entry in entries {
        let bytes = read_entry(path, &entry, MAX_FONT_BYTES)?;
        let name = entry.rsplit('/').next().unwrap_or(&entry);
        imported.push(KitFont {
            asset: import_asset_bytes(root, &bytes, name)?,
            entry,
        });
    }
    imported.sort_by(|a, b| a.entry.cmp(&b.entry));
    Ok(imported)
}

/// Where the profiles are, and what changed to find them there.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfilesFolder {
    pub folder: String,
    /// `renamed`: the "Brand kits" folder was renamed "Client profiles". `kept`: it couldn't
    /// be (open in another program, or a synced folder that refused), so it is read where it
    /// is. `followed`: this computer remembered "Brand kits", which someone else renamed.
    pub change: Option<&'static str>,
}

/// The profiles folder for `folder` (the one this computer remembers, or the default under
/// the projects folder), moving from the old name "Brand kits" to "Client profiles" (ADR
/// 0035). A folder with any other name is used as it is.
pub fn profiles_folder(folder: &Path) -> ProfilesFolder {
    let named = |path: &Path| ProfilesFolder {
        folder: path.display().to_string(),
        change: None,
    };
    let (Some(name), Some(parent)) = (folder.file_name(), folder.parent()) else {
        return named(folder);
    };
    let remembered_old = name == OLD_PROFILES_FOLDER;
    if !remembered_old && name != PROFILES_FOLDER {
        return named(folder);
    }
    let new = parent.join(PROFILES_FOLDER);
    let old = parent.join(OLD_PROFILES_FOLDER);
    if new.is_dir() {
        return ProfilesFolder {
            change: remembered_old.then_some("followed"),
            ..named(&new)
        };
    }
    if old.is_dir() {
        return match fs::rename(&old, &new) {
            Ok(()) => ProfilesFolder {
                change: Some("renamed"),
                ..named(&new)
            },
            Err(_) => ProfilesFolder {
                change: Some("kept"),
                ..named(&old)
            },
        };
    }
    named(&new)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn moves_the_brand_kits_folder_to_client_profiles() {
        let dir = tempfile::tempdir().unwrap();
        let old = dir.path().join(OLD_PROFILES_FOLDER);
        let new = dir.path().join(PROFILES_FOLDER);
        // Nothing yet: the new name, nothing to say.
        assert_eq!(
            profiles_folder(&new),
            ProfilesFolder {
                folder: new.display().to_string(),
                change: None
            }
        );
        // An old folder is renamed, with its profiles.
        fs::create_dir(&old).unwrap();
        fs::write(old.join("Contoso.haouakit"), b"kit").unwrap();
        let moved = profiles_folder(&new);
        assert_eq!(moved.change, Some("renamed"));
        assert!(new.join("Contoso.haouakit").is_file());
        assert!(!old.exists());
        // Next time there is nothing to say.
        assert_eq!(profiles_folder(&new).change, None);
        // A computer that remembered the old name follows the rename.
        let followed = profiles_folder(&old);
        assert_eq!(
            followed,
            ProfilesFolder {
                folder: new.display().to_string(),
                change: Some("followed")
            }
        );
        // Any other folder is used as it is.
        let other = dir.path().join("Clients");
        assert_eq!(profiles_folder(&other).folder, other.display().to_string());
    }

    #[cfg(windows)]
    #[test]
    fn keeps_reading_brand_kits_when_it_cant_be_renamed() {
        let dir = tempfile::tempdir().unwrap();
        let old = dir.path().join(OLD_PROFILES_FOLDER);
        fs::create_dir(&old).unwrap();
        // A file held open inside it stops Windows from renaming the folder.
        let held = File::create(old.join("Contoso.haouakit")).unwrap();
        let found = profiles_folder(&dir.path().join(PROFILES_FOLDER));
        assert_eq!(
            found,
            ProfilesFolder {
                folder: old.display().to_string(),
                change: Some("kept")
            }
        );
        drop(held);
    }

    #[test]
    fn saves_lists_and_replaces_kits_with_their_logos() {
        let dir = tempfile::tempdir().unwrap();
        let folder = dir.path().join(PROFILES_FOLDER);
        let logo = dir.path().join("logo.svg");
        fs::write(&logo, "<svg/>").unwrap();
        let kit = json!({"formatVersion": 1, "name": "Contoso", "clientName": "Contoso"});
        let first = save_kit(
            &folder,
            None,
            None,
            "Contoso",
            &kit,
            &[LogoSource {
                slot: "client".into(),
                language: "base".into(),
                source: logo.display().to_string(),
            }],
        )
        .unwrap();
        assert!(first.ends_with("Contoso.haouakit"));
        // The same name again makes "Contoso (2)", never overwrites.
        let second = save_kit(&folder, None, None, "Contoso", &kit, &[]).unwrap();
        assert!(second.ends_with("Contoso (2).haouakit"));

        let listing = list_kits(&folder).unwrap();
        assert_eq!(listing.kits.len(), 2);
        let saved = listing
            .kits
            .iter()
            .find(|entry| entry.path == first)
            .unwrap();
        assert_eq!(
            saved.kit["logos"],
            json!({"client": {"base": "logos/client-base.svg"}})
        );
        assert_eq!(
            read_kit_logo(Path::new(&first), "logos/client-base.svg").unwrap(),
            b"<svg/>"
        );

        // Replacing keeps a logo from the old kit.
        let renamed = json!({"formatVersion": 1, "name": "Contoso Ltd"});
        save_kit(
            &folder,
            Some(Path::new(&first)),
            None,
            "ignored",
            &renamed,
            &[LogoSource {
                slot: "client".into(),
                language: "ar".into(),
                source: "kit:logos/client-base.svg".into(),
            }],
        )
        .unwrap();
        let kit = read_kit(Path::new(&first)).unwrap();
        assert_eq!(kit["name"], "Contoso Ltd");
        assert_eq!(
            kit["logos"],
            json!({"client": {"ar": "logos/client-ar.svg"}})
        );
    }

    /// ADR 0061: a kit saved over one a newer Haoua wrote keeps what this version doesn't know.
    #[test]
    fn replacing_a_kit_keeps_entries_and_logo_slots_it_doesnt_know() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("Newer.haouakit");
        let mut zip = ZipWriter::new(File::create(&path).unwrap());
        let options = SimpleFileOptions::default();
        let newer = json!({
            "name": "Newer",
            "logos": {
                "client": {"base": "logos/client-base.svg"},
                "partner": {"base": "logos/partner-base.png"}
            }
        });
        for (name, bytes) in [
            ("kit.json", serde_json::to_vec(&newer).unwrap()),
            ("logos/client-base.svg", b"<svg/>".to_vec()),
            ("logos/partner-base.png", b"partner".to_vec()),
            ("icons/arrow.svg", b"<svg>arrow</svg>".to_vec()),
            ("fonts/gone.woff2", b"wOF2 gone".to_vec()),
        ] {
            zip.start_file(name, options).unwrap();
            zip.write_all(&bytes).unwrap();
        }
        zip.finish().unwrap();

        save_kit(
            dir.path(),
            Some(&path),
            None,
            "Newer",
            &json!({"name": "Newer Ltd"}),
            &[LogoSource {
                slot: "client".into(),
                language: "base".into(),
                source: "kit:logos/client-base.svg".into(),
            }],
        )
        .unwrap();
        let kit = read_kit(&path).unwrap();
        assert_eq!(kit["name"], "Newer Ltd");
        assert_eq!(
            kit["logos"],
            json!({
                "client": {"base": "logos/client-base.svg"},
                "partner": {"base": "logos/partner-base.png"}
            })
        );
        assert_eq!(
            read_entry(&path, "icons/arrow.svg", 100).unwrap(),
            b"<svg>arrow</svg>"
        );
        assert_eq!(
            read_entry(&path, "logos/partner-base.png", 100).unwrap(),
            b"partner"
        );
        // A brand font this version knows of, and the profile no longer names, goes.
        assert!(read_entry(&path, "fonts/gone.woff2", 100).is_err());
    }

    #[test]
    fn saves_brand_fonts_and_imports_them_into_a_project() {
        let dir = tempfile::tempdir().unwrap();
        let assets = dir.path().join("assets");
        fs::create_dir_all(&assets).unwrap();
        fs::write(assets.join("abc.woff2"), b"wOF2 regular").unwrap();
        let fonts = [FontSource {
            entry: "abc.woff2".into(),
            source: "asset:abc.woff2".into(),
        }];
        let first = save_kit_with_fonts(
            dir.path(),
            None,
            Some(&assets),
            "Brand",
            &json!({"customFonts": [{"family": "Brand Sans", "faces": [{"asset": "fonts/abc.woff2", "weight": 400}]}]}),
            &[],
            &fonts,
        )
        .unwrap();
        // Saved again over itself, the font is kept from the kit.
        let path = save_kit_with_fonts(
            dir.path(),
            Some(Path::new(&first)),
            None,
            "Brand",
            &json!({}),
            &[],
            &[FontSource {
                entry: "abc.woff2".into(),
                source: "kit:fonts/abc.woff2".into(),
            }],
        )
        .unwrap();
        let project = dir.path().join("project");
        fs::create_dir_all(&project).unwrap();
        let imported = import_kit_fonts(&project, Path::new(&path)).unwrap();
        assert_eq!(imported.len(), 1);
        assert_eq!(imported[0].entry, "fonts/abc.woff2");
        assert_eq!(imported[0].asset.ext, "woff2");
        // Only WOFF2 files with plain names.
        for entry in ["x.ttf", "../kit.json"] {
            let refused = save_kit_with_fonts(
                dir.path(),
                None,
                Some(&assets),
                "Other",
                &json!({}),
                &[],
                &[FontSource {
                    entry: entry.into(),
                    source: "asset:abc.woff2".into(),
                }],
            );
            assert!(refused.is_err(), "{entry}");
        }
    }

    #[test]
    fn imports_logos_into_the_project_and_reads_nothing_outside_logos() {
        let dir = tempfile::tempdir().unwrap();
        let logo = dir.path().join("ours.png");
        fs::write(&logo, [137u8, 80, 78, 71]).unwrap();
        let path = save_kit(
            dir.path(),
            None,
            None,
            "Ours",
            &json!({}),
            &[LogoSource {
                slot: "ours".into(),
                language: "base".into(),
                source: logo.display().to_string(),
            }],
        )
        .unwrap();
        let project = dir.path().join("project");
        fs::create_dir_all(&project).unwrap();
        let logos = import_kit_logos(&project, Path::new(&path)).unwrap();
        assert_eq!(logos.len(), 1);
        assert_eq!(logos[0].slot, "ours");
        assert_eq!(logos[0].asset.ext, "png");
        assert!(read_kit_logo(Path::new(&path), "kit.json").is_err());
        assert!(read_kit_logo(Path::new(&path), "logos/../kit.json").is_err());
    }

    #[test]
    fn lists_unreadable_kits_as_problems_and_a_missing_folder_as_empty() {
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join("Broken.haouakit"), "not a zip").unwrap();
        let listing = list_kits(dir.path()).unwrap();
        assert!(listing.kits.is_empty());
        assert_eq!(listing.problems, ["Broken.haouakit"]);
        assert!(
            list_kits(&dir.path().join("nowhere"))
                .unwrap()
                .kits
                .is_empty()
        );
    }

    #[test]
    fn takes_a_logo_from_the_open_projects_assets() {
        let dir = tempfile::tempdir().unwrap();
        let assets = dir.path().join("assets");
        fs::create_dir_all(&assets).unwrap();
        fs::write(assets.join("abc.png"), [137u8, 80]).unwrap();
        let logo = |source: &str| LogoSource {
            slot: "client".into(),
            language: "base".into(),
            source: source.into(),
        };
        let path = save_kit(
            dir.path(),
            None,
            Some(&assets),
            "Kit",
            &json!({}),
            &[logo("asset:abc.png")],
        )
        .unwrap();
        assert_eq!(
            read_kit_logo(Path::new(&path), "logos/client-base.png").unwrap(),
            [137, 80]
        );
        let outside = save_kit(
            dir.path(),
            None,
            Some(&assets),
            "Kit",
            &json!({}),
            &[logo("asset:../kit.json")],
        );
        assert!(matches!(outside, Err(StoreError::InvalidName(_))));
    }

    #[test]
    fn refuses_logos_that_are_not_pictures() {
        let dir = tempfile::tempdir().unwrap();
        let text = dir.path().join("notes.txt");
        fs::write(&text, "hi").unwrap();
        let error = save_kit(
            dir.path(),
            None,
            None,
            "Kit",
            &json!({}),
            &[LogoSource {
                slot: "client".into(),
                language: "base".into(),
                source: text.display().to_string(),
            }],
        )
        .unwrap_err();
        assert!(matches!(error, StoreError::UnsupportedFile(_)));
    }
}
