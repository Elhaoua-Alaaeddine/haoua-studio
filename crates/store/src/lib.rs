//! Reads and writes a Haoua project folder: the `.haoua` manifest, per-device update logs,
//! snapshots and content-addressed assets. Safe inside a OneDrive-synced folder because no
//! file ever has two writers. The store never parses the course itself: the editor merges
//! the Yjs updates it hands back.

pub mod assets;
pub mod compaction;
pub mod crc32;
pub mod device;
pub mod error;
pub mod fs_util;
pub mod haouapkg;
pub mod kit;
pub mod log;
pub mod manifest;
pub mod paths;
pub mod read;
pub mod recordings;

pub use assets::{ImportedAsset, import_asset, import_asset_bytes, read_asset};
pub use compaction::{CompactionReport, RETENTION, compact};
pub use device::ensure_device_id;
pub use error::{Result, StoreError};
pub use haouapkg::{copy_project, export_package, import_package};
pub use kit::{
    FontSource, KIT_EXTENSION, KitEntry, KitFont, KitListing, KitLogo, LogoSource,
    OLD_PROFILES_FOLDER, PROFILES_FOLDER, ProfilesFolder, import_kit_fonts, import_kit_logos,
    list_kits, profiles_folder, read_kit, read_kit_logo, save_kit, save_kit_with_fonts,
};
pub use log::{DEFAULT_ROTATE_BYTES, LogWriter, decode_log};
pub use manifest::{
    FreeName, OpenedProject, ProjectManifest, create_project, find_manifest, free_project_name,
    open_project, set_schema_version,
};
pub use read::{ProjectContents, read_project, sha256_hex};

/// Extension of the manifest file the user double-clicks to open a project (decision 15).
pub const MANIFEST_EXTENSION: &str = "haoua";

/// Extension of the zipped single-file export (decision 15).
pub const PACKAGE_EXTENSION: &str = "haouapkg";

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extensions_match_decision_15() {
        assert_eq!(MANIFEST_EXTENSION, "haoua");
        assert_eq!(PACKAGE_EXTENSION, "haouapkg");
    }
}
