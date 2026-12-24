//! Builds the SCORM zip for a published course: manifest, player bundle, course.json,
//! assets, fonts and the licences of what the course uses.

pub mod captions;
pub mod font_file;
pub mod font_library;
pub mod fonts;
pub mod images;
pub mod licences;
pub mod manifest;
pub mod package;
pub mod preview;

pub use package::{
    AssetFile, CourseInfo, PackageEntry, PackageError, PackageFiles, PackageInput, Standard,
    build_package, package_files, write_zip,
};

/// `schemaversion` written into a SCORM 2004 4th edition imsmanifest.xml.
pub const SCORM_2004_SCHEMA_VERSION: &str = "2004 4th Edition";

/// `schemaversion` written into a SCORM 1.2 imsmanifest.xml.
pub const SCORM_12_SCHEMA_VERSION: &str = "1.2";

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn schema_versions_match_the_scorm_specs() {
        assert_eq!(SCORM_2004_SCHEMA_VERSION, "2004 4th Edition");
        assert_eq!(SCORM_12_SCHEMA_VERSION, "1.2");
    }
}
