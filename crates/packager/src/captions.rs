//! Captions as WebVTT (stage N, ADR 0020): the player shows captions itself, from
//! course.json, and the package also carries each voiceover's captions at
//! `captions/<clip id>_<language>.vtt`, for LMSs and tools that read them. A video's
//! captions (stage Y, ADR 0030) go the same way, under the video object's ID.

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
    captions_vtt(&clip["captions"])
}

/// A list of captions as a WebVTT file, or none when the list is empty or missing.
pub fn captions_vtt(captions: &Value) -> Option<String> {
    let captions = captions.as_array()?;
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

/// A language id that may be part of a file name: letters and digits, hyphens between them.
fn safe_language(language: &str) -> bool {
    !language.is_empty()
        && language
            .split('-')
            .all(|part| !part.is_empty() && part.chars().all(|c| c.is_ascii_alphanumeric()))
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
            // IDs are ASCII letters and digits, and languages too, with hyphens between parts
            // (zh-Hans, ADR 0053); anything else stays out of paths.
            if !id.chars().all(|c| c.is_ascii_alphanumeric()) || !safe_language(language) {
                continue;
            }
            if let Some(vtt) = clip_vtt(clip) {
                files.insert(
                    format!("captions/{id}_{language}.vtt"),
                    vtt.into_bytes().into(),
                );
            }
        }
        // Videos (stage Y): each language's captions, by the video object's ID.
        let layers =
            std::iter::once(&slide["base"]).chain(slide["layers"].as_array().into_iter().flatten());
        for object in layers.flat_map(|layer| layer["objects"].as_array().into_iter().flatten()) {
            let (Some("video"), Some(id)) = (object["type"].as_str(), object["id"].as_str()) else {
                continue;
            };
            if !id.chars().all(|c| c.is_ascii_alphanumeric()) {
                continue;
            }
            // Each language the package plays, English, Arabic and added ones (ADR 0053).
            let languages = object["captions"].as_object().into_iter().flatten();
            for (language, captions) in languages {
                if !safe_language(language) {
                    continue;
                }
                if let Some(vtt) = captions_vtt(captions) {
                    files.insert(
                        format!("captions/{id}_{language}.vtt"),
                        vtt.into_bytes().into(),
                    );
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Added languages (ADR 0053): a clip and a video in Urdu or Simplified Chinese get their
    /// captions files too; a language id that isn't a code never reaches a path.
    #[test]
    fn writes_captions_in_added_languages() {
        let course = r#"{"slides":[{"base":{"audio":[{"id":"clip0001","language":"zh-Hans",
            "captions":[{"atMs":0,"endMs":1000,"lines":["你好"]}]}],
            "objects":[{"type":"video","id":"vid0001","captions":{
            "ur":[{"atMs":0,"endMs":1000,"lines":["سلام"]}],
            "../x":[{"atMs":0,"endMs":1000,"lines":["no"]}]}}]},"layers":[]}]}"#;
        let mut files = PackageFiles::new();
        add_captions(course, &mut files);
        let names: Vec<&String> = files.keys().collect();
        assert_eq!(
            names,
            ["captions/clip0001_zh-Hans.vtt", "captions/vid0001_ur.vtt"]
        );
    }

    #[test]
    fn writes_each_clips_captions_as_webvtt() {
        let course = r#"{"slides":[{"base":{"audio":[{"id":"clip0001","language":"ar",
            "captions":[{"atMs":0,"endMs":1800,"lines":["رسائل التصيّد","تنتحل صفة جهة"]},
            {"atMs":1800,"endMs":3723500,"lines":["a --> b"]}]}]},"layers":[]}]}"#;
        let mut files = PackageFiles::new();
        add_captions(course, &mut files);
        let vtt = String::from_utf8(files["captions/clip0001_ar.vtt"].bytes().unwrap()).unwrap();
        assert_eq!(
            vtt,
            "WEBVTT\n\n00:00:00.000 --> 00:00:01.800\nرسائل التصيّد\nتنتحل صفة جهة\n\n\
             00:00:01.800 --> 01:02:03.500\na -> b\n"
        );
    }

    #[test]
    fn writes_each_videos_captions_per_language() {
        let course = r#"{"slides":[{"base":{"objects":[
            {"type":"video","id":"video0000001","captions":{
              "en":[{"atMs":500,"endMs":2000,"lines":["Check the sender."]}],
              "ar":[]}},
            {"type":"image","id":"image0000001"}]},
            "layers":[{"objects":[{"type":"video","id":"video0000002","captions":{
              "en":[],"ar":[{"atMs":0,"endMs":1000,"lines":["تحقّق من المرسل."]}]}}]}]}]}"#;
        let mut files = PackageFiles::new();
        add_captions(course, &mut files);
        let names: Vec<&str> = files.keys().map(String::as_str).collect();
        assert_eq!(
            names,
            [
                "captions/video0000001_en.vtt",
                "captions/video0000002_ar.vtt"
            ]
        );
        assert_eq!(
            String::from_utf8(files["captions/video0000001_en.vtt"].bytes().unwrap()).unwrap(),
            "WEBVTT

00:00:00.500 --> 00:00:02.000
Check the sender.
"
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
