//! Haoua's FFmpeg build itself (stage Z, ADR 0031), run from `vendor/ffmpeg` once its files match
//! their recorded checksums (`node scripts/fetch-ffmpeg.mjs` puts them there). Without the build
//! these tests say so and pass, unless HAOUA_REQUIRE_FFMPEG is set, as it is on CI.

use std::path::{Path, PathBuf};
use std::process::Command;

use haoua_media::{
    AudioKind, AudioTarget, Cancel, FfmpegBinaries, Plan, RunError, audio_args, measure_args,
    parse_loudness, pin, plan_video, probe, run_ffmpeg,
};

fn binaries() -> Option<FfmpegBinaries> {
    let folder = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../vendor/ffmpeg");
    match FfmpegBinaries::verified(&folder) {
        Ok(binaries) => Some(binaries),
        Err(error) if std::env::var_os("HAOUA_REQUIRE_FFMPEG").is_some() => {
            panic!("Haoua's FFmpeg build is needed here: {error}")
        }
        Err(error) => {
            eprintln!("Skipped: {error} (node scripts/fetch-ffmpeg.mjs fetches it).");
            None
        }
    }
}

fn said(program: &Path, args: &[&str]) -> String {
    let output = Command::new(program).args(args).output().expect("runs");
    format!(
        "{}{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    )
}

/// Names in the first column after the flags column of `ffmpeg -encoders` or `-decoders`.
fn listed(text: &str) -> Vec<String> {
    let mut names: Vec<String> = text
        .lines()
        .skip_while(|line| !line.trim_start().starts_with("------"))
        .skip(1)
        .filter_map(|line| line.split_whitespace().nth(1).map(str::to_owned))
        .collect();
    names.sort();
    names
}

#[test]
fn the_build_is_lgpl_2_1_with_only_the_recorded_parts() {
    let Some(ffmpeg) = binaries() else { return };
    let licence = said(&ffmpeg.ffmpeg, &["-hide_banner", "-L"]);
    assert!(licence.contains("GNU Lesser General Public"), "{licence}");
    assert!(licence.contains("version 2.1"), "{licence}");
    assert!(
        !licence.contains("GNU General Public License as published"),
        "{licence}"
    );

    // -buildconf quotes lists: --enable-protocol='file,pipe'.
    let configuration = said(&ffmpeg.ffmpeg, &["-hide_banner", "-buildconf"]).replace('\'', "");
    for flag in ["--enable-gpl", "--enable-nonfree", "--enable-version3"] {
        assert!(!configuration.contains(flag), "{flag} in {configuration}");
    }
    for flag in &pin().configure {
        assert!(
            configuration.contains(flag.as_str()),
            "{flag} missing from {configuration}"
        );
    }
    assert!(said(&ffmpeg.ffmpeg, &["-hide_banner", "-version"]).contains(&pin().version));

    // Windows' encoders only, and only the decoders recorded (HEVC, VC-1 and the rest are
    // added only when the video team asks: user, 15 Nov).
    assert_eq!(
        listed(&said(&ffmpeg.ffmpeg, &["-hide_banner", "-encoders"])),
        pin().encoders
    );
    assert_eq!(
        listed(&said(&ffmpeg.ffmpeg, &["-hide_banner", "-decoders"])),
        pin().decoders
    );
}

/// A mono WAV of `seconds`: a tone, quiet in its first half and loud in its second.
fn wav(path: &Path, seconds: u32) {
    let rate = 44_100u32;
    let samples = rate * seconds;
    let mut bytes = Vec::with_capacity(44 + samples as usize * 2);
    let mut put = |data: &[u8]| bytes.extend_from_slice(data);
    put(b"RIFF");
    put(&(36 + samples * 2).to_le_bytes());
    put(b"WAVEfmt ");
    put(&16u32.to_le_bytes());
    put(&1u16.to_le_bytes());
    put(&1u16.to_le_bytes());
    put(&rate.to_le_bytes());
    put(&(rate * 2).to_le_bytes());
    put(&2u16.to_le_bytes());
    put(&16u16.to_le_bytes());
    put(b"data");
    put(&(samples * 2).to_le_bytes());
    for i in 0..samples {
        let level = if i < samples / 2 { 1500.0 } else { 6000.0 };
        let value = (level * (i as f64 * 440.0 * std::f64::consts::TAU / rate as f64).sin()) as i16;
        bytes.extend_from_slice(&value.to_le_bytes());
    }
    std::fs::write(path, bytes).unwrap();
}

/// The end-to-end tests' generated MP4 (H.264 and AAC), from e2e/test-video.ts.
fn test_video(path: &Path) {
    let source = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../e2e/test-video.ts"),
    )
    .unwrap();
    let list = &source[source.find("TEST_VIDEO_BASE64 = [").unwrap()..];
    let text: String = list[..list.find(']').unwrap()]
        .split('\'')
        .skip(1)
        .step_by(2)
        .collect();
    std::fs::write(path, base64(&text)).unwrap();
}

fn base64(text: &str) -> Vec<u8> {
    const ALPHABET: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = Vec::new();
    let (mut buffer, mut bits) = (0u32, 0);
    for byte in text.bytes().filter(|byte| *byte != b'=') {
        let value = ALPHABET.iter().position(|c| *c == byte).unwrap() as u32;
        buffer = (buffer << 6) | value;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buffer >> bits) as u8);
        }
    }
    out
}

fn temp() -> (tempfile::TempDir, PathBuf) {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().to_path_buf();
    (dir, path)
}

#[test]
fn a_voiceover_becomes_48_kbps_mono_aac_at_the_same_loudness_as_the_rest() {
    let Some(ffmpeg) = binaries() else { return };
    let (_dir, folder) = temp();
    let input = folder.join("S04_01_en.wav");
    wav(&input, 6);
    let cancel = Cancel::new();
    let measuring = run_ffmpeg(
        &ffmpeg.ffmpeg,
        &input,
        &measure_args(),
        None,
        6000,
        &cancel,
        |_| {},
    )
    .unwrap();
    let measured = parse_loudness(&measuring).expect("measured");
    let target = AudioTarget {
        kbps: 48,
        even_loudness: true,
    };
    let output = folder.join("S04_01_en.m4a");
    let mut seen = Vec::new();
    run_ffmpeg(
        &ffmpeg.ffmpeg,
        &input,
        &audio_args(AudioKind::Voice, target, Some(&measured)),
        Some(&output),
        6000,
        &cancel,
        |fraction| seen.push(fraction),
    )
    .unwrap();
    assert_eq!(seen.last(), Some(&1.0));
    assert!(seen.windows(2).all(|pair| pair[0] <= pair[1]), "{seen:?}");

    let info = probe(&ffmpeg.ffprobe, &output).unwrap();
    let audio = info.audio.unwrap();
    assert_eq!((audio.codec.as_str(), audio.channels), ("aac", 1));
    assert!(
        (5800..6300).contains(&info.duration_ms),
        "{}",
        info.duration_ms
    );
    // About 48 kbit/s: 6 seconds is about 36 kB.
    let size = std::fs::metadata(&output).unwrap().len();
    assert!((30_000..45_000).contains(&size), "{size} bytes");
    // Measured again, it is at the target, -16 LUFS, give or take.
    let again = run_ffmpeg(
        &ffmpeg.ffmpeg,
        &output,
        &measure_args(),
        None,
        6000,
        &cancel,
        |_| {},
    )
    .unwrap();
    let after = parse_loudness(&again).unwrap();
    assert!(
        (after.input_i - -16.0).abs() < 1.5,
        "{} LUFS",
        after.input_i
    );
}

#[test]
fn a_mov_becomes_an_mp4_with_windows_encoders_and_an_mp4_is_kept() {
    let Some(ffmpeg) = binaries() else { return };
    let (_dir, folder) = temp();
    let mp4 = folder.join("Welcome.mp4");
    test_video(&mp4);
    let info = probe(&ffmpeg.ffprobe, &mp4).unwrap();
    assert_eq!(plan_video(&info, &mp4), Ok(Plan::Keep));

    let mov = folder.join("Welcome.mov");
    std::fs::copy(&mp4, &mov).unwrap();
    let Ok(Plan::Convert(args)) = plan_video(&probe(&ffmpeg.ffprobe, &mov).unwrap(), &mov) else {
        panic!("a .mov is converted");
    };
    let output = folder.join("Welcome-converted.mp4");
    run_ffmpeg(
        &ffmpeg.ffmpeg,
        &mov,
        &args,
        Some(&output),
        info.duration_ms,
        &Cancel::new(),
        |_| {},
    )
    .unwrap();
    let converted = probe(&ffmpeg.ffprobe, &output).unwrap();
    let video = converted.video.unwrap();
    assert_eq!(
        (video.codec.as_str(), video.width, video.height),
        ("h264", 160, 90)
    );
    assert_eq!(converted.audio.unwrap().codec, "aac");
    assert_eq!(
        plan_video(&probe(&ffmpeg.ffprobe, &output).unwrap(), &output),
        Ok(Plan::Keep)
    );
}

#[test]
fn cancel_stops_a_conversion_and_leaves_nothing_behind() {
    let Some(ffmpeg) = binaries() else { return };
    let (_dir, folder) = temp();
    let input = folder.join("long.wav");
    wav(&input, 120);
    let output = folder.join("long.m4a");
    let cancel = Cancel::new();
    let target = AudioTarget {
        kbps: 48,
        even_loudness: false,
    };
    let stopper = cancel.clone();
    let result = run_ffmpeg(
        &ffmpeg.ffmpeg,
        &input,
        &audio_args(AudioKind::Voice, target, None),
        Some(&output),
        120_000,
        &cancel,
        move |fraction| {
            if fraction > 0.0 {
                stopper.cancel();
            }
        },
    );
    assert!(matches!(result, Err(RunError::Cancelled)), "{result:?}");
    assert!(!output.exists());
}

#[test]
fn a_file_that_isn_t_media_is_refused_in_words() {
    let Some(ffmpeg) = binaries() else { return };
    let (_dir, folder) = temp();
    let notes = folder.join("notes.mp4");
    std::fs::write(&notes, "Dear all, the video is attached.").unwrap();
    let error = probe(&ffmpeg.ffprobe, &notes).unwrap_err();
    assert!(
        error.to_string().contains("couldn't read this file"),
        "{error}"
    );
}
