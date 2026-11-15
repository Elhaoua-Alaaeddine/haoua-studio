//! What a file holds, from ffprobe's JSON.

use std::path::Path;

use serde_json::Value;

use crate::run::{RunError, command};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VideoStream {
    pub codec: String,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AudioStream {
    pub codec: String,
    pub channels: u32,
    pub sample_rate: u32,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MediaInfo {
    /// ffprobe's container names, such as "mov,mp4,m4a,3gp,3g2,mj2".
    pub container: String,
    pub duration_ms: u64,
    pub video: Option<VideoStream>,
    pub audio: Option<AudioStream>,
}

/// Reads ffprobe's `-show_format -show_streams` JSON. A cover picture in an MP3 or M4A is not a
/// video.
pub fn parse_probe(json: &str) -> Result<MediaInfo, String> {
    let value: Value = serde_json::from_str(json).map_err(|error| error.to_string())?;
    let streams = value["streams"].as_array().cloned().unwrap_or_default();
    let number = |value: &Value| -> u64 {
        value
            .as_u64()
            .or_else(|| value.as_str().and_then(|text| text.parse().ok()))
            .unwrap_or(0)
    };
    let seconds = |value: &Value| -> f64 {
        value
            .as_f64()
            .or_else(|| value.as_str().and_then(|text| text.parse().ok()))
            .unwrap_or(0.0)
    };
    let video = streams
        .iter()
        .find(|stream| {
            stream["codec_type"] == "video" && stream["disposition"]["attached_pic"] != 1
        })
        .map(|stream| VideoStream {
            codec: stream["codec_name"].as_str().unwrap_or("").to_owned(),
            width: number(&stream["width"]) as u32,
            height: number(&stream["height"]) as u32,
        });
    let audio = streams
        .iter()
        .find(|stream| stream["codec_type"] == "audio")
        .map(|stream| AudioStream {
            codec: stream["codec_name"].as_str().unwrap_or("").to_owned(),
            channels: number(&stream["channels"]) as u32,
            sample_rate: number(&stream["sample_rate"]) as u32,
        });
    let duration = seconds(&value["format"]["duration"]);
    Ok(MediaInfo {
        container: value["format"]["format_name"]
            .as_str()
            .unwrap_or("")
            .to_owned(),
        duration_ms: (duration * 1000.0).round().max(0.0) as u64,
        video,
        audio,
    })
}

/// Probes a file with ffprobe.
pub fn probe(ffprobe: &Path, file: &Path) -> Result<MediaInfo, RunError> {
    let output = command(ffprobe)
        .args([
            "-v",
            "error",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
        ])
        .arg(file)
        .output()
        .map_err(|error| RunError::Start(error.to_string()))?;
    let stdout = String::from_utf8_lossy(&output.stdout);
    if !output.status.success() || stdout.trim().is_empty() {
        return Err(RunError::Unreadable(
            String::from_utf8_lossy(&output.stderr).trim().to_owned(),
        ));
    }
    parse_probe(&stdout).map_err(RunError::Unreadable)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_a_video_its_sound_and_length_and_leaves_cover_pictures_out() {
        let info = parse_probe(
            r#"{"streams":[
              {"codec_type":"video","codec_name":"h264","width":1920,"height":1080,"disposition":{"attached_pic":0}},
              {"codec_type":"audio","codec_name":"aac","channels":2,"sample_rate":"48000"}],
             "format":{"format_name":"mov,mp4,m4a,3gp,3g2,mj2","duration":"12.480000"}}"#,
        )
        .unwrap();
        assert_eq!(
            info,
            MediaInfo {
                container: "mov,mp4,m4a,3gp,3g2,mj2".into(),
                duration_ms: 12_480,
                video: Some(VideoStream {
                    codec: "h264".into(),
                    width: 1920,
                    height: 1080
                }),
                audio: Some(AudioStream {
                    codec: "aac".into(),
                    channels: 2,
                    sample_rate: 48_000
                }),
            }
        );
        let song = parse_probe(
            r#"{"streams":[
              {"codec_type":"audio","codec_name":"mp3","channels":2,"sample_rate":"44100"},
              {"codec_type":"video","codec_name":"mjpeg","width":500,"height":500,"disposition":{"attached_pic":1}}],
             "format":{"format_name":"mp3","duration":"3.5"}}"#,
        )
        .unwrap();
        assert_eq!(song.video, None);
        assert_eq!(song.duration_ms, 3500);
    }
}
