//! What to do with an imported file, and FFmpeg's arguments for it.

use std::path::Path;

use crate::probe::MediaInfo;
use crate::run::Loudness;

/// The largest video Haoua keeps: Full HD. Larger is scaled down, keeping its proportions.
const MAX_WIDTH: u32 = 1920;
const MAX_HEIGHT: u32 = 1080;

/// Loudness every recording is brought to (EBU R128), so one doesn't sound louder than the
/// next: -16 LUFS integrated, the usual level for speech online, with true peaks under -1.5 dB.
const TARGET_LUFS: f64 = -16.0;
const TARGET_PEAK: f64 = -1.5;
const TARGET_RANGE: f64 = 11.0;

/// What becomes of an imported video.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Plan {
    /// Already what every browser plays: copied in as it is.
    Keep,
    /// Converted to MP4 with these FFmpeg arguments (input and output added by the caller).
    Convert(Vec<String>),
}

/// The formats this build reads, by ffprobe's codec name, and how to name the others.
fn readable(codec: &str) -> bool {
    matches!(
        codec,
        "h264" | "aac" | "mp3" | "pcm_s16le" | "pcm_s24le" | "pcm_s32le" | "pcm_f32le" | "pcm_u8"
    )
}

fn codec_name(codec: &str) -> &str {
    match codec {
        "hevc" => "HEVC (H.265)",
        "vc1" | "wmv3" | "wmv2" | "wmv1" => "Windows Media Video",
        "wmav2" | "wmav1" | "wmapro" => "Windows Media Audio",
        "prores" => "ProRes",
        "mpeg4" => "MPEG-4 Part 2",
        "vp9" => "VP9",
        "av1" => "AV1",
        "mjpeg" => "Motion JPEG",
        other => other,
    }
}

fn unsupported(kind: &str, codec: &str) -> String {
    format!(
        "Its {kind} is in {}, which Haoua Studio can't read yet.\n\nExport it from your video software as an MP4 with H.264 video and AAC sound, then add it again; or ask for {} to be added.",
        codec_name(codec),
        codec_name(codec)
    )
}

/// Decides what to do with a video (stage Z): an MP4 with H.264 (and AAC sound, if any), at Full
/// HD or less, is kept as it is; anything this build can read is converted to that, with Windows'
/// encoders; anything else is refused in words that name its format.
pub fn plan_video(info: &MediaInfo, source: &Path) -> Result<Plan, String> {
    let Some(video) = &info.video else {
        return Err("This file has no video in it.".into());
    };
    if !readable(&video.codec) {
        return Err(unsupported("video", &video.codec));
    }
    if let Some(audio) = &info.audio
        && !readable(&audio.codec)
    {
        return Err(unsupported("sound", &audio.codec));
    }
    let extension = source
        .extension()
        .and_then(|ext| ext.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let mp4 = matches!(extension.as_str(), "mp4" | "m4v") && info.container.contains("mp4");
    let small = video.width <= MAX_WIDTH && video.height <= MAX_HEIGHT;
    let sound_ok = info.audio.as_ref().is_none_or(|audio| audio.codec == "aac");
    if mp4 && video.codec == "h264" && small && sound_ok {
        return Ok(Plan::Keep);
    }
    // About 0.1 bits a pixel at 25 frames: 5 Mbit/s for Full HD, 2.3 for 720p, never under 1.
    let (width, height) = fit(video.width, video.height);
    let bitrate = ((width as u64 * height as u64 * 25) / 10).max(1_000_000);
    let mut args: Vec<String> = [
        "-map",
        "0:v:0",
        "-map",
        "0:a:0?",
        "-c:v",
        "h264_mf",
        // Windows' own software encoder, the same on every PC; graphics cards' encoders differ.
        "-hw_encoding",
        "0",
        "-rate_control",
        "u_vbr",
    ]
    .map(String::from)
    .to_vec();
    args.extend([
        "-b:v".into(),
        bitrate.to_string(),
        "-vf".into(),
        format!("scale={width}:{height},format=nv12"),
        // Windows' AAC encoder takes 96 kbit/s and up, at 44.1 or 48 kHz, in stereo.
        "-c:a".into(),
        "aac_mf".into(),
        "-b:a".into(),
        "128k".into(),
        "-ar".into(),
        "48000".into(),
        "-ac".into(),
        "2".into(),
        "-movflags".into(),
        "+faststart".into(),
        "-f".into(),
        "mp4".into(),
    ]);
    Ok(Plan::Convert(args))
}

/// The size a video is converted at: Full HD at most, proportions kept, both sides even (the
/// encoder needs that).
fn fit(width: u32, height: u32) -> (u32, u32) {
    let scale = (MAX_WIDTH as f64 / width.max(1) as f64)
        .min(MAX_HEIGHT as f64 / height.max(1) as f64)
        .min(1.0);
    let even = |value: f64| ((value / 2.0).round() as u32 * 2).max(2);
    (even(width as f64 * scale), even(height as f64 * scale))
}

/// What an imported sound is for: a voiceover (mono) or the course's music (stereo).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AudioKind {
    Voice,
    Music,
}

/// The course's audio settings at import (stage Z): its bitrate (48 kbit/s in our courses) and
/// whether loudness is evened out.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AudioTarget {
    pub kbps: u32,
    pub even_loudness: bool,
}

/// Session 3 on 0.8.6 (ADR 0052): a pause is at least this long…
pub const PAUSE_MIN_MS: u64 = 300;
/// …and quieter than this, in dB below full scale.
pub const PAUSE_NOISE_DB: i32 = -35;

/// FFmpeg's arguments for finding a recording's pauses with the silencedetect filter (build 3).
/// It only reads: the decoded sound goes to FFmpeg's null output.
pub fn pause_args() -> Vec<String> {
    vec![
        "-vn".into(),
        "-af".into(),
        format!(
            "silencedetect=noise={PAUSE_NOISE_DB}dB:d={:.3}",
            PAUSE_MIN_MS as f64 / 1000.0
        ),
        "-f".into(),
        "null".into(),
    ]
}

/// FFmpeg's arguments for the measuring pass of loudness normalisation (EBU R128).
pub fn measure_args() -> Vec<String> {
    vec![
        "-vn".into(),
        "-af".into(),
        format!("loudnorm=I={TARGET_LUFS}:TP={TARGET_PEAK}:LRA={TARGET_RANGE}:print_format=json"),
        "-f".into(),
        "null".into(),
    ]
}

/// FFmpeg's arguments for an imported sound: AAC in an M4A file from Windows' encoder at the
/// course's bitrate, a voiceover in mono and music in stereo at twice it, loudness brought to the
/// target in one linear step from the measuring pass when there is one. (Windows' MP3 encoder
/// takes nothing under 96 kbit/s, so it isn't used; its AAC encoder takes 48 in mono.)
pub fn audio_args(
    kind: AudioKind,
    target: AudioTarget,
    measured: Option<&Loudness>,
) -> Vec<String> {
    let (channels, kbps) = match kind {
        AudioKind::Voice => (1, target.kbps),
        AudioKind::Music => (2, target.kbps * 2),
    };
    let mut filters = Vec::new();
    if let (true, Some(m)) = (target.even_loudness, measured) {
        filters.push(format!(
            "loudnorm=I={TARGET_LUFS}:TP={TARGET_PEAK}:LRA={TARGET_RANGE}:measured_I={}:measured_TP={}:measured_LRA={}:measured_thresh={}:offset={}:linear=true",
            m.input_i, m.input_tp, m.input_lra, m.input_thresh, m.target_offset
        ));
    }
    // loudnorm works at 192 kHz; Windows' AAC encoder takes 44.1 or 48.
    filters.push("aresample=48000".into());
    vec![
        "-vn".into(),
        "-af".into(),
        filters.join(","),
        "-ac".into(),
        channels.to_string(),
        "-c:a".into(),
        "aac_mf".into(),
        "-b:a".into(),
        format!("{kbps}k"),
        "-movflags".into(),
        "+faststart".into(),
        "-f".into(),
        "mp4".into(),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::probe::{AudioStream, VideoStream};

    fn info(container: &str, video: (&str, u32, u32), audio: Option<&str>) -> MediaInfo {
        MediaInfo {
            container: container.into(),
            duration_ms: 1000,
            video: Some(VideoStream {
                codec: video.0.into(),
                width: video.1,
                height: video.2,
            }),
            audio: audio.map(|codec| AudioStream {
                codec: codec.into(),
                channels: 2,
                sample_rate: 48_000,
            }),
        }
    }

    const MP4: &str = "mov,mp4,m4a,3gp,3g2,mj2";

    #[test]
    fn keeps_an_mp4_browsers_play_and_converts_the_rest() {
        let keep = info(MP4, ("h264", 1280, 720), Some("aac"));
        assert_eq!(plan_video(&keep, Path::new("a.mp4")), Ok(Plan::Keep));
        assert_eq!(plan_video(&keep, Path::new("a.M4V")), Ok(Plan::Keep));
        // The same video in a .mov, too large, or with MP3 sound: converted.
        assert!(matches!(
            plan_video(&keep, Path::new("a.mov")),
            Ok(Plan::Convert(_))
        ));
        let large = info(MP4, ("h264", 3840, 2160), Some("aac"));
        let Ok(Plan::Convert(args)) = plan_video(&large, Path::new("a.mp4")) else {
            panic!("not converted");
        };
        assert!(args.join(" ").contains("scale=1920:1080,format=nv12"));
        assert!(args.join(" ").contains("-c:v h264_mf -hw_encoding 0"));
        assert!(args.join(" ").contains("-c:a aac_mf -b:a 128k"));
        let mp3_sound = info(MP4, ("h264", 640, 360), Some("mp3"));
        assert!(matches!(
            plan_video(&mp3_sound, Path::new("a.mp4")),
            Ok(Plan::Convert(_))
        ));
    }

    #[test]
    fn names_formats_it_can_t_read() {
        let hevc = info(MP4, ("hevc", 1920, 1080), Some("aac"));
        let message = plan_video(&hevc, Path::new("phone.mov")).unwrap_err();
        assert!(message.contains("HEVC (H.265)"), "{message}");
        let wmv = info("asf", ("wmv3", 640, 480), Some("wmav2"));
        assert!(
            plan_video(&wmv, Path::new("old.wmv"))
                .unwrap_err()
                .contains("Windows Media Video")
        );
        let sound = info("avi", ("h264", 640, 480), Some("wmav2"));
        assert!(
            plan_video(&sound, Path::new("a.avi"))
                .unwrap_err()
                .contains("Windows Media Audio")
        );
        let no_video = MediaInfo {
            video: None,
            ..info(MP4, ("h264", 1, 1), Some("aac"))
        };
        assert!(plan_video(&no_video, Path::new("a.mp4")).is_err());
    }

    #[test]
    fn keeps_proportions_and_even_sizes_when_scaling() {
        assert_eq!(fit(1280, 720), (1280, 720));
        assert_eq!(fit(4096, 2160), (1920, 1012));
        assert_eq!(fit(1081, 1081), (1080, 1080));
        assert_eq!(fit(641, 361), (642, 362));
    }

    #[test]
    fn makes_voiceovers_mono_and_music_stereo_at_the_course_bitrate() {
        let target = AudioTarget {
            kbps: 48,
            even_loudness: true,
        };
        let measured = Loudness {
            input_i: -23.4,
            input_tp: -5.1,
            input_lra: 6.2,
            input_thresh: -33.9,
            target_offset: 0.3,
        };
        let voice = audio_args(AudioKind::Voice, target, Some(&measured)).join(" ");
        assert!(
            voice.contains("-ac 1 -c:a aac_mf -b:a 48k -movflags +faststart -f mp4"),
            "{voice}"
        );
        assert!(voice.contains("loudnorm=I=-16:TP=-1.5:LRA=11:measured_I=-23.4:measured_TP=-5.1:measured_LRA=6.2:measured_thresh=-33.9:offset=0.3:linear=true,aresample=48000"));
        let music = audio_args(AudioKind::Music, target, Some(&measured)).join(" ");
        assert!(music.contains("-ac 2 -c:a aac_mf -b:a 96k"));
        let plain = audio_args(
            AudioKind::Voice,
            AudioTarget {
                even_loudness: false,
                ..target
            },
            Some(&measured),
        )
        .join(" ");
        assert!(!plain.contains("loudnorm"));
        assert!(
            measure_args()
                .join(" ")
                .contains("print_format=json -f null")
        );
    }
}
