//! Captions as WebVTT (stage N, ADR 0020): the player shows captions itself, from
//! course.json, and the package also carries each voiceover's captions at
//! `captions/<clip id>_<language>.vtt`, for LMSs and tools that read them.

use std::fmt::Write as _;

use serde_json::Value;

use crate::package::PackageFiles;

fn timestamp(ms: u64) -> String {
    format!(
        "{:02}:{:02}:{:02}.{:03}",
        ms / 3_600_000,
        ms / 60_000 % 60,
        ms / 1000 % 60,
        ms % 1000
    )
}

/// One clip's captions as a WebVTT file, or none when it has no captions.
pub fn clip_vtt(clip: &Value) -> Option<String> {
    let captions = clip["captions"].as_array()?;
    if captions.is_empty() {
        return None;
    }
    let mut vtt = String::from("WEBVTT\n");
    for caption in captions {
        let at = caption["atMs"].as_f64().unwrap_or(0.0).max(0.0) as u64;
        let end = caption["endMs"].as_f64().unwrap_or(0.0).max(0.0) as u64;
        let lines: Vec<&str> = caption["lines"]
            .as_array()
            .map(|lines| lines.iter().filter_map(Value::as_str).collect())
            .unwrap_or_default();
        // A blank line ends a cue, and "-->" starts a timing line: neither may appear in text.
        let text = lines
            .iter()
            .map(|line| line.replace("-->", "->"))
            .filter(|line| !line.trim().is_empty())
            .collect::<Vec<_>>()
            .join("\n");
        if text.is_empty() {
            continue;
        }
        let _ = write!(
            vtt,
            "\n{} --> {}\n{}\n",
            timestamp(at),
            timestamp(end),
            text
        );
    }
    Some(vtt)
}

/// Adds a WebVTT file for every clip with captions, on every layer.
pub fn add_captions(course_json: &str, files: &mut PackageFiles) {
    let Ok(course) = serde_json::from_str::<Value>(course_json) else {
        return;
    };
    for slide in course["slides"].as_array().into_iter().flatten() {
        let layers =
            std::iter::once(&slide["base"]).chain(slide["layers"].as_array().into_iter().flatten());
        for clip in layers.flat_map(|layer| layer["audio"].as_array().into_iter().flatten()) {
            let (Some(id), Some(language)) = (clip["id"].as_str(), clip["language"].as_str())
            else {
                continue;
            };
            // IDs and languages are ASCII letters and digits; anything else stays out of paths.
            let safe = |text: &str| text.chars().all(|c| c.is_ascii_alphanumeric());
            if !safe(id) || !safe(language) {
                continue;
            }
            if let Some(vtt) = clip_vtt(clip) {
                files.insert(format!("captions/{id}_{language}.vtt"), vtt.into_bytes());
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_each_clips_captions_as_webvtt() {
        let course = r#"{"slides":[{"base":{"audio":[{"id":"clip0001","language":"ar",
            "captions":[{"atMs":0,"endMs":1800,"lines":["رسائل التصيّد","تنتحل صفة جهة"]},
            {"atMs":1800,"endMs":3723500,"lines":["a --> b"]}]}]},"layers":[]}]}"#;
        let mut files = PackageFiles::new();
        add_captions(course, &mut files);
        let vtt = String::from_utf8(files["captions/clip0001_ar.vtt"].clone()).unwrap();
        assert_eq!(
            vtt,
            "WEBVTT\n\n00:00:00.000 --> 00:00:01.800\nرسائل التصيّد\nتنتحل صفة جهة\n\n\
             00:00:01.800 --> 01:02:03.500\na -> b\n"
        );
    }

    #[test]
    fn skips_clips_without_captions_or_with_odd_ids() {
        let course = r#"{"slides":[{"base":{"audio":[
            {"id":"clip0001","language":"en","captions":[]},
            {"id":"../x","language":"en","captions":[{"atMs":0,"endMs":1,"lines":["x"]}]}]},
            "layers":[]}]}"#;
        let mut files = PackageFiles::new();
        add_captions(course, &mut files);
        assert!(files.is_empty());
    }
}
