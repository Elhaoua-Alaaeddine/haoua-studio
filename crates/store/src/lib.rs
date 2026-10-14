//! Reads and writes a Haoua project folder: the `.haoua` manifest, per-device update logs,
//! snapshots and content-addressed assets. Safe inside a OneDrive-synced folder because no
//! file ever has two writers.

pub mod paths;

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
