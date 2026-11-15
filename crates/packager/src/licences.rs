//! Licences that travel with what a course uses (stage M, ADR 0019). Phosphor's icons are MIT
//! licensed, and the MIT licence asks for its notice in every copy: a course with an icon
//! carries it at `licences/phosphor-icons.txt`. Our own illustrations need nothing.

use serde_json::Value;

use crate::package::PackageFiles;

/// Phosphor's licence, as @phosphor-icons/core 2.1.1 ships it.
pub const PHOSPHOR_LICENCE: &str = include_str!("../licences/phosphor-icons-LICENSE.txt");

/// Where the notice goes inside the package.
pub const PHOSPHOR_PATH: &str = "licences/phosphor-icons.txt";

/// True when some slide of course.json has an icon, on any layer.
pub fn uses_icons(course_json: &str) -> bool {
    let Ok(course) = serde_json::from_str::<Value>(course_json) else {
        return false;
    };
    let slides = course["slides"].as_array().into_iter().flatten();
    slides.into_iter().any(|slide| {
        let layers =
            std::iter::once(&slide["base"]).chain(slide["layers"].as_array().into_iter().flatten());
        layers
            .flat_map(|layer| layer["objects"].as_array().into_iter().flatten())
            .any(|object| object["type"] == "icon")
    })
}

/// Adds the licences the course needs.
pub fn add_licences(course_json: &str, files: &mut PackageFiles) {
    if uses_icons(course_json) {
        files.insert(
            PHOSPHOR_PATH.into(),
            PHOSPHOR_LICENCE.as_bytes().to_vec().into(),
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_course_with_an_icon_carries_phosphors_notice() {
        let on_a_layer = r#"{"slides":[{"base":{"objects":[{"type":"text"}]},
            "layers":[{"objects":[{"type":"icon"}]}]}]}"#;
        let mut files = PackageFiles::new();
        add_licences(on_a_layer, &mut files);
        let notice = String::from_utf8(files[PHOSPHOR_PATH].bytes().unwrap()).unwrap();
        assert!(notice.contains("Copyright (c) 2023 Phosphor Icons"));
        assert!(notice.contains("MIT License"));
    }

    #[test]
    fn a_course_without_icons_carries_nothing() {
        let mut files = PackageFiles::new();
        add_licences(
            r#"{"slides":[{"base":{"objects":[{"type":"illustration"}]},"layers":[]}]}"#,
            &mut files,
        );
        add_licences("not json", &mut files);
        assert!(files.is_empty());
    }
}
