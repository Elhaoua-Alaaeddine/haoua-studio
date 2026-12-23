//! Only the fonts a course uses go into its package (user, 29 Oct 2026): each language's font
//! and every font a run of text names. Stage AP (ADR 0054): an added language's font too, such as
//! Noto Nastaliq Urdu, named in `settings.packageLanguages`. `fonts.css` keeps the rules of those families, and
//! only the files those rules load ship, with each family's licence. ADR 0056 (23 Dec 2026): the
//! languages the package offers, and no others: an English-only package carries no Arabic font, so
//! the letters check warns about an Arabic word in it.

use std::collections::BTreeSet;
use std::fs;
use std::path::Path;

use serde_json::Value;

use crate::package::PackageFiles;

/// The families course.json uses: the fonts of each language the package offers (its own, from
/// `settings.packageLanguages`, its layout's and its labels' in `settings.fonts`; without that
/// list, the course font of each of `settings.languages`), and every `font` mark.
pub fn used_families(course_json: &str) -> BTreeSet<String> {
    let mut families = BTreeSet::new();
    let Ok(course) = serde_json::from_str::<Value>(course_json) else {
        return families;
    };
    let course_font = |slot: &str| {
        course
            .pointer(&format!("/settings/fonts/{slot}"))
            .and_then(Value::as_str)
            .map(String::from)
    };
    if let Some(languages) = course
        .pointer("/settings/packageLanguages")
        .and_then(Value::as_array)
    {
        for language in languages {
            let id = language.get("id").and_then(Value::as_str);
            let slot = language.get("slot").and_then(Value::as_str).or(id);
            families.extend(
                language
                    .get("font")
                    .and_then(Value::as_str)
                    .map(String::from),
            );
            families.extend(slot.and_then(course_font));
            // Its labels' course font too (ADR 0058): a Hindi package with Arabic labels
            // carries the Arabic one.
            families.extend(
                language
                    .get("labels")
                    .and_then(Value::as_str)
                    .and_then(course_font),
            );
        }
    } else {
        match course
            .pointer("/settings/languages")
            .and_then(Value::as_str)
        {
            Some(only @ ("en" | "ar")) => families.extend(course_font(only)),
            _ => families.extend(["en", "ar"].into_iter().filter_map(course_font)),
        }
    }
    collect_marks(&course, &mut families);
    families
}

fn collect_marks(value: &Value, families: &mut BTreeSet<String>) {
    match value {
        Value::Object(map) => {
            if let Some(font) = map
                .get("marks")
                .and_then(|marks| marks.get("font"))
                .and_then(Value::as_str)
            {
                families.insert(font.to_string());
            }
            for child in map.values() {
                collect_marks(child, families);
            }
        }
        Value::Array(items) => {
            for item in items {
                collect_marks(item, families);
            }
        }
        _ => {}
    }
}

/// One `@font-face` rule: its family and the file it loads (`tajawal/x.woff2`).
struct Rule<'a> {
    text: &'a str,
    family: Option<String>,
    file: Option<String>,
}

fn rules(css: &str) -> (String, Vec<Rule<'_>>) {
    let mut parts = css.split("@font-face");
    let head = parts.next().unwrap_or_default().trim_end().to_string();
    let rules = parts
        .map(|text| {
            let value = |name: &str| {
                let at = text.find(name)? + name.len();
                let rest = &text[at..];
                let end = rest.find([';', ')'])?;
                Some(
                    rest[..end]
                        .trim()
                        .trim_matches('"')
                        .trim_matches('\'')
                        .to_string(),
                )
            };
            Rule {
                text,
                family: value("font-family:"),
                file: value("url("),
            }
        })
        .collect();
    (head, rules)
}

/// Adds `fonts/fonts.css` with the used families' rules, their files and their licences.
pub fn add_fonts(
    fonts_dir: &Path,
    families: &BTreeSet<String>,
    files: &mut PackageFiles,
) -> std::io::Result<()> {
    let css = fs::read_to_string(fonts_dir.join("fonts.css"))?;
    let (head, rules) = rules(&css);
    let mut out = head;
    out.push('\n');
    let mut folders = BTreeSet::new();
    for rule in rules {
        let Some(family) = &rule.family else { continue };
        if !families.contains(family) {
            continue;
        }
        out.push_str("\n@font-face");
        out.push_str(rule.text.trim_end());
        out.push('\n');
        if let Some(file) = &rule.file {
            let path = fonts_dir.join(file);
            files.insert(format!("fonts/{file}"), fs::read(&path)?.into());
            if let Some((folder, _)) = file.split_once('/') {
                folders.insert(folder.to_string());
            }
        }
    }
    for folder in folders {
        let licence = fonts_dir.join(&folder).join("OFL.txt");
        files.insert(format!("fonts/{folder}/OFL.txt"), fs::read(licence)?.into());
    }
    files.insert("fonts/fonts.css".into(), out.into_bytes().into());
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_language_fonts_and_every_font_mark() {
        let json = r#"{"settings":{"fonts":{"en":"Raleway","ar":"Tajawal"}},
            "slides":[{"content":{"en":[{"type":"paragraph","content":[
              {"type":"text","text":"Hi","marks":{"bold":true,"font":"Lato"}}]}]}}]}"#;
        assert_eq!(
            used_families(json).into_iter().collect::<Vec<_>>(),
            ["Lato", "Raleway", "Tajawal"]
        );
    }

    #[test]
    fn finds_an_added_languages_font() {
        let json = r#"{"settings":{"fonts":{"en":"Raleway","ar":"Tajawal"},
            "packageLanguages":[{"id":"en","slot":"en","font":"Raleway"},
              {"id":"ur","slot":"ar","font":"Noto Nastaliq Urdu"},
              {"id":"hi","slot":"en","font":"Noto Sans Devanagari"}]},
            "slides":[]}"#;
        assert_eq!(
            used_families(json).into_iter().collect::<Vec<_>>(),
            [
                "Noto Nastaliq Urdu",
                "Noto Sans Devanagari",
                "Raleway",
                "Tajawal"
            ]
        );
    }

    #[test]
    fn carries_only_the_offered_languages_fonts() {
        // An English-only copy: no Arabic font, whatever its text holds (ADR 0056).
        let english = r#"{"settings":{"fonts":{"en":"Raleway","ar":"Tajawal"},"languages":"en"},
            "slides":[]}"#;
        assert_eq!(
            used_families(english).into_iter().collect::<Vec<_>>(),
            ["Raleway"]
        );
        let arabic = r#"{"settings":{"fonts":{"en":"Raleway","ar":"Tajawal"},"languages":"ar"},
            "slides":[]}"#;
        assert_eq!(
            used_families(arabic).into_iter().collect::<Vec<_>>(),
            ["Tajawal"]
        );
        // English and Hindi, both laid out left to right: no Arabic font either.
        let hindi = r#"{"settings":{"fonts":{"en":"Raleway","ar":"Tajawal"},
            "packageLanguages":[{"id":"en","slot":"en","font":"Raleway"},
              {"id":"hi","slot":"en","font":"Noto Sans Devanagari"}]},
            "slides":[]}"#;
        assert_eq!(
            used_families(hindi).into_iter().collect::<Vec<_>>(),
            ["Noto Sans Devanagari", "Raleway"]
        );
    }

    #[test]
    fn carries_the_course_font_of_each_label_language() {
        // Hindi with Arabic labels (ADR 0058): the Arabic course font for its labels.
        let hindi = r#"{"settings":{"fonts":{"en":"Raleway","ar":"Tajawal"},
            "packageLanguages":[{"id":"hi","slot":"en","labels":"ar",
              "font":"Noto Sans Devanagari"}]},
            "slides":[]}"#;
        assert_eq!(
            used_families(hindi).into_iter().collect::<Vec<_>>(),
            ["Noto Sans Devanagari", "Raleway", "Tajawal"]
        );
        // Urdu with English labels: the English one.
        let urdu = r#"{"settings":{"fonts":{"en":"Raleway","ar":"Tajawal"},
            "packageLanguages":[{"id":"ur","slot":"ar","labels":"en",
              "font":"Noto Nastaliq Urdu"}]},
            "slides":[]}"#;
        assert_eq!(
            used_families(urdu).into_iter().collect::<Vec<_>>(),
            ["Noto Nastaliq Urdu", "Raleway", "Tajawal"]
        );
    }

    #[test]
    fn keeps_only_the_used_families_rules_files_and_licences() {
        let dir = tempfile::tempdir().unwrap();
        for folder in ["tajawal", "lato"] {
            fs::create_dir_all(dir.path().join(folder)).unwrap();
            fs::write(dir.path().join(folder).join("OFL.txt"), folder).unwrap();
            fs::write(dir.path().join(folder).join("a.woff2"), [1u8]).unwrap();
        }
        fs::write(
            dir.path().join("fonts.css"),
            "/* fonts */\n\n@font-face {\n  font-family: \"Tajawal\";\n  src: url(\"tajawal/a.woff2\") format(\"woff2\");\n}\n\n@font-face {\n  font-family: \"Lato\";\n  src: url(\"lato/a.woff2\") format(\"woff2\");\n}\n",
        )
        .unwrap();
        let mut files = PackageFiles::new();
        let used = BTreeSet::from(["Tajawal".to_string()]);
        add_fonts(dir.path(), &used, &mut files).unwrap();
        assert_eq!(
            files.keys().collect::<Vec<_>>(),
            [
                "fonts/fonts.css",
                "fonts/tajawal/OFL.txt",
                "fonts/tajawal/a.woff2"
            ]
        );
        let css = String::from_utf8(files["fonts/fonts.css"].bytes().unwrap()).unwrap();
        assert!(css.starts_with("/* fonts */"));
        assert!(css.contains("Tajawal") && !css.contains("Lato"));
    }
}
