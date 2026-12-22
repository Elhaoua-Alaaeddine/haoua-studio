//! Checking an outline without the Haoua window (stage P, ADR 0037). The window's checker is
//! the full one: it compares the outline with the open project's own script. Here, with no
//! project, the outline is checked for what doesn't need one:
//! - its format, its slides and their IDs;
//! - the layouts, icons and illustrations it names;
//! - each on-screen text against the script the outline carries, found as the window finds it
//!   (ignoring spaces, invisible marks, tatweel, diacritics, the letter variants أ/إ/آ/ٱ/ا,
//!   ى/ي and ة/ه, and quote marks), and each word of a question marked on a content slide
//!   (stage AD, ADR 0044). The window checks the rest: the right answer, a number, the shape.
//!
//! Since Session 3 (ADR 0048) words not from the script aren't problems: the author may have
//! asked for them. They are listed as changes the author approves in Haoua. A slide with no
//! "id" is a new slide, whose words may come from any slide's script.

use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

use serde::Deserialize;
use serde_json::Value;

/// Generated with the AI guide (`pnpm guide`) from the code, so the names match the window's.
const NAMES: &str = include_str!("outline-names.json");

#[derive(Deserialize)]
struct Names {
    layouts: Vec<String>,
    icons: Vec<String>,
    illustrations: Vec<String>,
    /// Session 3 (ADR 0051): ours for icon names from other icon sets.
    #[serde(rename = "iconSynonyms", default)]
    icon_synonyms: HashMap<String, String>,
}

/// How many letters must change to turn `a` into `b`.
fn distance(a: &str, b: &str) -> usize {
    let b: Vec<char> = b.chars().collect();
    let mut row: Vec<usize> = (0..=b.len()).collect();
    for (i, ca) in a.chars().enumerate() {
        let mut previous = row[0];
        row[0] = i + 1;
        for (j, cb) in b.iter().enumerate() {
            let current = row[j + 1];
            row[j + 1] = (row[j + 1] + 1)
                .min(row[j] + 1)
                .min(previous + usize::from(ca != *cb));
            previous = current;
        }
    }
    row[b.len()]
}

/// Session 3 (ADR 0051): the real name closest to an unknown one, as the window suggests it:
/// the same picture's name in our set, else the nearest by spelling.
fn suggest(name: &str, known: &HashSet<&str>, synonyms: &HashMap<String, String>) -> String {
    let wanted = name.trim().to_lowercase();
    let found = synonyms
        .get(&wanted)
        .filter(|ours| known.contains(ours.as_str()))
        .map(String::as_str)
        .or_else(|| {
            known
                .iter()
                .map(|candidate| (distance(&wanted, candidate), *candidate))
                .filter(|(slips, candidate)| *slips <= 2.max(candidate.chars().count() / 4))
                .min()
                .map(|(_, candidate)| candidate)
        });
    found
        .map(|near| format!(r#" Did you mean "{near}"?"#))
        .unwrap_or_default()
}

fn names() -> &'static Names {
    static NAMES_PARSED: OnceLock<Names> = OnceLock::new();
    NAMES_PARSED.get_or_init(|| serde_json::from_str(NAMES).expect("outline-names.json is valid"))
}

pub const FORMAT: &str = "haoua-outline";
pub const VERSION: u64 = 1;

fn is_invisible(c: char) -> bool {
    matches!(c as u32,
        0x00AD | 0x061C | 0x180E | 0x200B..=0x200F | 0x202A..=0x202E | 0x2060..=0x2069 | 0xFEFF)
}

fn is_quote(c: char) -> bool {
    matches!(
        c as u32,
        0x22 | 0x27
            | 0x60
            | 0x2018
            | 0x2019
            | 0x201A
            | 0x201B
            | 0x02BC
            | 0x2032
            | 0x201C
            | 0x201D
            | 0x201E
            | 0x201F
            | 0x00AB
            | 0x00BB
            | 0x2033
    )
}

/// Combining marks the finder drops: Arabic harakat and Quranic marks, and Latin accents.
fn is_mark(c: char) -> bool {
    matches!(c as u32,
        0x0300..=0x036F | 0x0610..=0x061A | 0x064B..=0x065F | 0x0670 | 0x06D6..=0x06DC
            | 0x06DF..=0x06E4 | 0x06E7 | 0x06E8 | 0x06EA..=0x06ED)
}

/// A letter as the finder compares it: Arabic variants folded, Latin accents taken off.
fn fold(c: char) -> char {
    match c {
        // Alef with hamza or madda, and alef wasla.
        '\u{0622}' | '\u{0623}' | '\u{0625}' | '\u{0671}' => '\u{0627}',
        // Alef maksura, and yeh with hamza above.
        '\u{0649}' => '\u{064A}',
        // Taa marbuta.
        '\u{0629}' => '\u{0647}',
        'À'..='Å' | 'à'..='å' | 'Ā'..='ą' => latin_base(c),
        'Ç' | 'ç' | 'Ć'..='č' => latin_base(c),
        'È'..='Ë' | 'è'..='ë' | 'Ē'..='ě' => latin_base(c),
        'Ì'..='Ï' | 'ì'..='ï' | 'Ĩ'..='ı' => latin_base(c),
        'Ñ' | 'ñ' | 'Ń'..='ň' => latin_base(c),
        'Ò'..='Ö' | 'ò'..='ö' | 'Ø' | 'ø' | 'Ō'..='ő' => latin_base(c),
        'Ù'..='Ü' | 'ù'..='ü' | 'Ũ'..='ų' => latin_base(c),
        'Ý' | 'ý' | 'ÿ' | 'Ŷ'..='Ÿ' => latin_base(c),
        _ => c,
    }
}

/// The base letter of an accented Latin letter, keeping its case.
fn latin_base(c: char) -> char {
    let upper = c.is_uppercase();
    let lower = c.to_lowercase().next().unwrap_or(c);
    let base = match lower {
        'à'..='å' | 'ā' | 'ă' | 'ą' => 'a',
        'ç' | 'ć' | 'ĉ' | 'ċ' | 'č' => 'c',
        'è'..='ë' | 'ē' | 'ĕ' | 'ė' | 'ę' | 'ě' => 'e',
        'ì'..='ï' | 'ĩ' | 'ī' | 'ĭ' | 'į' | 'ı' => 'i',
        'ñ' | 'ń' | 'ņ' | 'ň' => 'n',
        'ò'..='ö' | 'ø' | 'ō' | 'ŏ' | 'ő' => 'o',
        'ù'..='ü' | 'ũ' | 'ū' | 'ŭ' | 'ů' | 'ű' | 'ų' => 'u',
        'ý' | 'ÿ' | 'ŷ' => 'y',
        other => other,
    };
    if upper {
        base.to_ascii_uppercase()
    } else {
        base
    }
}

/// The text as the finder compares it.
pub fn normalise(text: &str) -> String {
    text.chars()
        .filter(|c| !c.is_whitespace() && !is_invisible(*c) && *c != '\u{0640}' && !is_quote(*c))
        .filter(|c| !is_mark(*c))
        .map(fold)
        .collect()
}

/// Whether `needle` is in one of `texts`, as the window's finder would find it.
pub fn found_in(needle: &str, texts: &[&str]) -> bool {
    let wanted = normalise(needle);
    !wanted.is_empty() && texts.iter().any(|text| normalise(text).contains(&wanted))
}

/// Reads an outline: JSON, or JSON inside a Markdown code block, as assistants send it.
pub fn parse(text: &str) -> Result<Value, String> {
    let source = match text.find("```") {
        Some(start) => {
            let after = &text[start + 3..];
            let after = after.strip_prefix("json").unwrap_or(after);
            after.split("```").next().unwrap_or(after)
        }
        None => text,
    };
    serde_json::from_str(source.trim()).map_err(|error| {
        format!(
            "The outline isn't valid JSON ({error}). Send the whole outline again as one JSON code block, with nothing left out."
        )
    })
}

fn text_of<'a>(value: &'a Value, language: &str) -> Option<&'a str> {
    value.get(language).and_then(Value::as_str)
}

/// What a check without the window finds.
#[derive(Debug, Default, PartialEq)]
pub struct Checked {
    /// What stops Haoua building the outline.
    pub problems: Vec<String>,
    /// Changes beyond the defaults, which the author approves in Haoua (Session 3).
    pub changes: Vec<String>,
}

/// The problems Haoua would report for this outline that it can find without a project, and
/// the changes beyond the defaults it would ask the author to approve.
pub fn check(outline: &Value) -> Checked {
    let mut checked = Checked::default();
    let problems = &mut checked.problems;
    let changes = &mut checked.changes;
    if !outline.is_object() {
        problems.push(
            r#"The outline must be a JSON object with "format", "version" and "slides"."#.into(),
        );
        return checked;
    }
    if outline.get("format").and_then(Value::as_str) != Some(FORMAT)
        || outline.get("version").and_then(Value::as_u64) != Some(VERSION)
    {
        problems.push(format!(
            r#""format" must be "{FORMAT}" and "version" must be {VERSION}."#
        ));
    }
    let Some(slides) = outline
        .get("slides")
        .and_then(Value::as_array)
        .filter(|s| !s.is_empty())
    else {
        problems.push(r#""slides" must be a list with at least one slide."#.into());
        return checked;
    };
    let names = names();
    let layouts: HashSet<&str> = names.layouts.iter().map(String::as_str).collect();
    let icons: HashSet<&str> = names.icons.iter().map(String::as_str).collect();
    let illustrations: HashSet<&str> = names.illustrations.iter().map(String::as_str).collect();
    let mut seen = HashSet::new();
    // Dialects and added languages (ADR 0053): their words, under their code, come from their
    // own script; a dialect's from its language's where its own has none.
    let others = other_languages(outline);
    // A new slide's words may come from any slide's script, or any slide's title.
    let every_script: Vec<&Value> = slides
        .iter()
        .flat_map(|slide| {
            slide
                .get("script")
                .and_then(Value::as_array)
                .map(|parts| parts.iter().collect::<Vec<_>>())
                .unwrap_or_default()
        })
        .chain(slides.iter().filter_map(|slide| slide.get("slideTitle")))
        .collect();
    if !slides
        .iter()
        .any(|slide| slide.get("id").and_then(Value::as_str).is_some())
    {
        problems.push(
            r#"None of the outline's slides has an "id", so Haoua can't tell which slide of the script each is. Keep every slide's "id" from the outline Haoua exported, and copy its points from that slide's "script". Only a new slide has no "id"."#.into(),
        );
    }
    for (index, slide) in slides.iter().enumerate() {
        let at = format!("Slide {}", index + 1);
        if !slide.is_object() {
            problems.push(format!("{at}: each slide must be a JSON object."));
            continue;
        }
        let new = match slide.get("id").and_then(Value::as_str) {
            Some(id) if !seen.insert(id.to_string()) => {
                problems.push(format!(
                    r#"{at}: the "id" "{id}" is used twice. Each slide appears once."#
                ));
                false
            }
            Some(_) => false,
            // Session 3: a new slide.
            None => true,
        };
        let flag = |key: &str| slide.get(key).and_then(Value::as_bool) == Some(true);
        if flag("remove") || flag("languageChoice") || flag("scenarioVideo") {
            // Removed, the language choice as exported, and a scenario video (stage AE).
            continue;
        }
        let kind = slide
            .get("kind")
            .and_then(Value::as_str)
            .unwrap_or("content");
        if kind == "result" {
            // A result slide has no on-screen words an outline gives.
            continue;
        }
        if let Some(layout) = slide.get("layout").and_then(Value::as_str)
            && kind == "content"
            && layout != "custom"
            && !layouts.contains(layout)
        {
            problems.push(format!(
                r#"{at}: there is no layout called "{layout}". Use one of the guide's layouts."#
            ));
        }
        if let Some(name) = slide.get("illustration").and_then(Value::as_str)
            && !illustrations.contains(name)
        {
            let near = suggest(name, &illustrations, &HashMap::new());
            problems.push(format!(
                r#"{at}: there is no illustration called "{name}".{near} Use one the guide lists."#
            ));
        }
        // What the slide's words may come from: its script and its title; any slide's for a
        // new slide.
        let script: Vec<&Value> = if new {
            every_script.clone()
        } else {
            slide
                .get("script")
                .and_then(Value::as_array)
                .map(|parts| parts.iter().collect())
                .unwrap_or_default()
        };
        let title = slide.get("slideTitle");
        for (label, text) in texts_of(slide) {
            if let Some(icon) = text.get("icon").and_then(Value::as_str)
                && !icons.contains(icon)
            {
                let near = suggest(icon, &icons, &names.icon_synonyms);
                problems.push(format!(
                    r#"{at}, {label}: there is no icon called "{icon}".{near}"#
                ));
            }
            for (language, name) in [("en", "English"), ("ar", "Arabic")] {
                let Some(typed) = text_of(text, language).filter(|t| !t.trim().is_empty()) else {
                    continue;
                };
                let mut sources: Vec<&str> = script
                    .iter()
                    .filter_map(|part| text_of(part, language))
                    .collect();
                if let Some(title) = title.and_then(|t| text_of(t, language)) {
                    sources.push(title);
                }
                // Session 3 (ADR 0049): words the author asked to change ("edited": true) are
                // matched exactly, so the lenient match can't undo the edit.
                let edited = text.get("edited").and_then(Value::as_bool) == Some(true);
                let found = if edited {
                    let wanted = typed.trim();
                    sources.iter().any(|source| source.contains(wanted))
                } else {
                    found_in(typed, &sources)
                };
                if !found {
                    changes.push(format!(
                        r#"Words not from the script: {at}, {label} ({name}): "{typed}"."#
                    ));
                }
            }
            for (code, parent) in &others {
                let Some(typed) = text_of(text, code).filter(|t| !t.trim().is_empty()) else {
                    continue;
                };
                let sources: Vec<&str> = script
                    .iter()
                    .filter_map(|part| {
                        text_of(part, code)
                            .filter(|own| !own.trim().is_empty())
                            .or_else(|| parent.as_deref().and_then(|p| text_of(part, p)))
                    })
                    .collect();
                let edited = text.get("edited").and_then(Value::as_bool) == Some(true);
                let found = if edited {
                    let wanted = typed.trim();
                    sources.iter().any(|source| source.contains(wanted))
                } else {
                    found_in(typed, &sources)
                };
                if !found {
                    changes.push(format!(
                        r#"Words not from the script: {at}, {label} ({code}): "{typed}"."#
                    ));
                }
            }
        }
    }
    checked
}

/// The outline's dialects and added languages, by code, a dialect with its language (ADR 0053).
fn other_languages(outline: &Value) -> Vec<(String, Option<String>)> {
    let listed = |key: &str| {
        outline
            .get(key)
            .and_then(Value::as_array)
            .map(|list| list.iter().collect::<Vec<_>>())
            .unwrap_or_default()
    };
    let mut out: Vec<(String, Option<String>)> = Vec::new();
    for language in listed("languages") {
        if let Some(code) = language.get("code").and_then(Value::as_str) {
            out.push((code.to_string(), None));
        }
    }
    for dialect in listed("dialects") {
        if let Some(code) = dialect.get("code").and_then(Value::as_str) {
            let parent = dialect.get("language").and_then(Value::as_str);
            out.push((code.to_string(), parent.map(str::to_string)));
        }
    }
    out.retain(|(code, _)| code != "en" && code != "ar");
    out
}

/// Every on-screen text an outline slide holds, with where it is, as the window labels them.
fn texts_of<'a>(slide: &'a Value) -> Vec<(String, &'a Value)> {
    let mut out: Vec<(String, &'a Value)> = Vec::new();
    let mut add = |label: String, value: Option<&'a Value>| {
        if let Some(value) = value.filter(|v| v.is_object()) {
            out.push((label, value));
        }
    };
    add("title".into(), slide.get("title"));
    add("subtitle".into(), slide.get("subtitle"));
    if let Some(list) = slide.get("points").and_then(Value::as_array) {
        for (i, point) in list.iter().enumerate() {
            add(format!("point {}", i + 1), Some(point));
        }
    }
    if let Some(list) = slide.get("secondColumn").and_then(Value::as_array) {
        for (i, point) in list.iter().enumerate() {
            add(format!("second column, point {}", i + 1), Some(point));
        }
    }
    add(
        "scrolling, confirm button".into(),
        slide.get("scrolling").and_then(|s| s.get("confirm")),
    );
    if let Some(layers) = slide.get("layers").and_then(Value::as_array) {
        for (i, layer) in layers.iter().enumerate() {
            add(format!("layer {}, button", i + 1), layer.get("button"));
            if let Some(list) = layer.get("points").and_then(Value::as_array) {
                for (j, point) in list.iter().enumerate() {
                    add(format!("layer {}, point {}", i + 1, j + 1), Some(point));
                }
            }
        }
    }
    // Stage AD: a question marked on a content slide, every word from the script.
    if let Some(question) = slide.get("question") {
        add("question, prompt".into(), question.get("prompt"));
        for (name, label) in [
            ("choices", "choice"),
            ("places", "place"),
            ("answers", "answer"),
        ] {
            if let Some(list) = question.get(name).and_then(Value::as_array) {
                for (i, item) in list.iter().enumerate() {
                    add(format!("question, {label} {}", i + 1), Some(item));
                }
            }
        }
        if let Some(feedback) = question.get("feedback") {
            add(
                "question, feedback if right".into(),
                feedback.get("correct"),
            );
            add(
                "question, feedback if wrong".into(),
                feedback.get("incorrect"),
            );
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn outline(slides: Value) -> Value {
        json!({ "format": FORMAT, "version": VERSION, "slides": slides })
    }

    fn script_slide(points: Value) -> Value {
        json!({
            "id": "s1",
            "layout": "titleAndBody",
            "slideTitle": { "en": "Account safety", "ar": "أمان الحساب" },
            "script": [
                { "code": "S02_01", "en": "Lock your screen when you leave your desk.", "ar": "اقفل شاشتك عند مغادرة مكتبك." },
                { "code": "S02_02", "en": "Report odd emails with the “Report” button.", "ar": "أبلغ عن الرسائل الغريبة بزر \"الإبلاغ\"." }
            ],
            "title": { "en": "Account safety", "ar": "أمان الحساب" },
            "points": points
        })
    }

    #[test]
    fn checks_the_words_of_a_question_marked_on_a_content_slide() {
        let mut slide = script_slide(json!([]));
        slide.as_object_mut().unwrap().remove("points");
        slide["question"] = json!({
            "type": "multipleChoice",
            "prompt": { "en": "Lock your screen when you leave your desk.", "ar": "اقفل شاشتك عند مغادرة مكتبك." },
            "choices": [
                { "en": "Report odd emails", "ar": "أبلغ عن الرسائل الغريبة", "right": true },
                { "en": "Share your password", "ar": "شارك كلمة مرورك" }
            ],
            "feedback": { "correct": { "en": "Lock your screen", "ar": "اقفل شاشتك" } }
        });
        let checked = check(&outline(json!([slide])));
        assert_eq!(checked.problems, Vec::<String>::new());
        let changes = checked.changes;
        assert_eq!(changes.len(), 2, "{changes:?}");
        assert!(changes[0].contains("question, choice 2 (English): \"Share your password\""));
        assert!(changes[1].contains("question, choice 2 (Arabic)"));
    }

    #[test]
    fn checks_an_added_language_against_its_own_script_and_a_dialect_against_its_language() {
        let mut slide = script_slide(json!([
            { "en": "Lock your screen when you leave your desk.", "ar": "اقفل شاشتك عند مغادرة مكتبك.", "ur": "جاتے وقت اسکرین لاک کریں۔", "ar-ae": "اقفل شاشتك عند مغادرة مكتبك." },
            { "en": "Report odd emails", "ar": "أبلغ عن الرسائل الغريبة", "ur": "عجیب ای میل" }
        ]));
        slide["script"][0]["ur"] = json!("جاتے وقت اسکرین لاک کریں۔");
        let mut whole = outline(json!([slide]));
        whole["languages"] = json!([{ "code": "ur", "name": "Urdu", "direction": "rtl" }]);
        whole["dialects"] = json!([{ "code": "ar-ae", "language": "ar", "name": "Emirati" }]);
        let checked = check(&whole);
        assert_eq!(checked.problems, Vec::<String>::new());
        // Urdu's second point isn't in Urdu's script: it never borrows Arabic's or English's.
        assert_eq!(
            checked.changes,
            vec![r#"Words not from the script: Slide 1, point 2 (ur): "عجیب ای میل"."#.to_string()]
        );
    }

    #[test]
    fn leaves_a_scenario_video_as_it_is() {
        let mut slide = script_slide(json!([{ "en": "Not in the script", "ar": "ليس في النص" }]));
        slide["scenarioVideo"] = json!(true);
        assert_eq!(check(&outline(json!([slide]))), Checked::default());
        // So is the language choice, and a slide to remove.
        let mut choice = script_slide(json!([{ "en": "Choose your language", "ar": "اختر لغتك" }]));
        choice["languageChoice"] = json!(true);
        let mut gone = script_slide(json!([{ "en": "Not in the script", "ar": "ليس في النص" }]));
        gone["id"] = json!("s2");
        gone["remove"] = json!(true);
        assert_eq!(check(&outline(json!([choice, gone]))), Checked::default());
    }

    #[test]
    fn lists_words_the_author_asked_to_change() {
        // A space added: the lenient match would find the script's words, "edited" doesn't.
        let edited = outline(json!([script_slide(json!([
            { "en": "Lock your screen when you leave your desk.", "ar": "اقفل شاشتك عند مغادرة  مكتبك.", "edited": true }
        ]))]));
        let checked = check(&edited);
        assert_eq!(checked.problems, Vec::<String>::new());
        assert_eq!(checked.changes.len(), 1, "{:?}", checked.changes);
        assert!(checked.changes[0].contains("point 1 (Arabic)"));
    }

    #[test]
    fn reads_a_slide_with_no_id_as_new_with_words_from_any_slide() {
        let mut added = script_slide(json!([
            { "en": "Report odd emails", "ar": "أبلغ عن الرسائل الغريبة" }
        ]));
        added.as_object_mut().unwrap().remove("id");
        added.as_object_mut().unwrap().remove("script");
        added.as_object_mut().unwrap().remove("slideTitle");
        let checked = check(&outline(json!([script_slide(json!([])), added])));
        assert_eq!(checked, Checked::default());
    }

    #[test]
    fn suggests_the_closest_real_name_as_the_window_does() {
        // Session 3 (ADR 0051): names from other icon sets, and slips.
        let slide = json!({
            "id": "a", "layout": "titlePointsIllustration", "illustration": "phishing-emial",
            "points": [
                { "en": "x", "ar": "y", "icon": "settings" },
                { "en": "x", "ar": "y", "icon": "eye-off" },
                { "en": "x", "ar": "y", "icon": "lok" }
            ]
        });
        let problems = check(&outline(json!([slide]))).problems;
        for wanted in [
            r#"there is no illustration called "phishing-emial". Did you mean "phishing-email"?"#,
            r#"point 1: there is no icon called "settings". Did you mean "gear"?"#,
            r#"point 2: there is no icon called "eye-off". Did you mean "eye-slash"?"#,
            r#"point 3: there is no icon called "lok". Did you mean "lock"?"#,
        ] {
            assert!(
                problems.iter().any(|p| p.contains(wanted)),
                "{wanted}: {problems:?}"
            );
        }
    }

    #[test]
    fn finds_words_as_the_window_does() {
        // Spaces, quote styles, diacritics and letter variants don't matter; capitals do.
        assert!(found_in(
            "lock  your screen",
            &["Lock your screen? no: lock your screen."]
        ));
        assert!(found_in(
            "the \"Report\" button",
            &["with the “Report” button."]
        ));
        assert!(found_in("café", &["a cafe nearby"]));
        assert!(found_in("أبلغ", &["ابلغ عن"]));
        assert!(found_in("مَكتبك", &["مكتبك"]));
        assert!(found_in("مدرسة", &["مدرسه"]));
        assert!(!found_in("Lock Your Screen", &["Lock your screen"]));
        assert!(!found_in("", &["anything"]));
    }

    #[test]
    fn accepts_words_from_the_script_and_reports_invented_ones() {
        let good = outline(json!([script_slide(json!([
            { "en": "Lock your screen when you leave your desk.", "ar": "اقفل شاشتك عند مغادرة مكتبك.", "icon": "lock" },
            { "en": "Report odd emails", "ar": "أبلغ عن الرسائل الغريبة" }
        ]))]));
        assert_eq!(check(&good), Checked::default());

        let bad = outline(json!([script_slide(json!([
            { "en": "Always lock your PC.", "ar": "اقفل شاشتك عند مغادرة مكتبك.", "icon": "padlock-x" }
        ]))]));
        let checked = check(&bad);
        assert_eq!(
            checked.problems,
            vec![r#"Slide 1, point 1: there is no icon called "padlock-x"."#.to_string()]
        );
        // Session 3: the author may have asked for other words; Haoua asks the author.
        assert_eq!(
            checked.changes,
            vec![
                r#"Words not from the script: Slide 1, point 1 (English): "Always lock your PC.""#
                    .to_string()
                    + "."
            ]
        );
    }

    #[test]
    fn reports_the_format_ids_and_names() {
        assert_eq!(check(&json!([])).problems.len(), 1);
        let none = check(
            &json!({ "format": "haoua-outline", "version": 1, "slides": [
                { "layout": "titleAndBody" }
            ]}),
        );
        assert!(none.problems[0].starts_with(r#"None of the outline's slides has an "id""#));
        let problems = check(&json!({ "format": "other", "version": 1, "slides": [
            { "layout": "titleAndBody" },
            { "id": "a", "layout": "giantPicture" },
            { "id": "a", "layout": "titleAndBody", "illustration": "unicorn" }
        ]}))
        .problems;
        assert!(problems[0].contains(r#""format" must be "haoua-outline""#));
        assert!(
            problems
                .iter()
                .any(|p| p.contains(r#"no layout called "giantPicture""#))
        );
        assert!(
            problems
                .iter()
                .any(|p| p.contains(r#"the "id" "a" is used twice"#))
        );
        assert!(
            problems
                .iter()
                .any(|p| p.contains(r#"no illustration called "unicorn""#))
        );
        assert_eq!(problems.len(), 4);
    }

    #[test]
    fn reads_json_inside_a_code_block() {
        let text =
            "Here it is:\n```json\n{\"format\":\"haoua-outline\",\"version\":1,\"slides\":[]}\n```";
        assert_eq!(parse(text).unwrap()["format"], "haoua-outline");
        assert!(
            parse("{ not json")
                .unwrap_err()
                .starts_with("The outline isn't valid JSON")
        );
    }

    #[test]
    fn knows_the_window_s_names() {
        let names = names();
        assert!(names.layouts.iter().any(|l| l == "titlePointsIllustration"));
        assert!(names.icons.len() > 100);
        assert!(!names.illustrations.is_empty());
    }
}
