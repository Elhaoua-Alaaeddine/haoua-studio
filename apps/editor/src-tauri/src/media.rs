//! Converting imported video and sound (stage Z, ADR 0031) with Haoua's own FFmpeg build, run as
//! a separate program once its files match their recorded checksums. Progress goes back to the
//! editor over a channel; Cancel stops the conversion and leaves nothing behind.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use haoua_media::{
    AudioKind, AudioTarget, Cancel, FfmpegBinaries, INSTALL_MEDIA_FEATURE_PACK, MediaInfo, Plan,
    RunError, audio_args, measure_args, missing_encoders, parse_loudness, parse_pauses, pause_args,
    plan_video, probe, run_ffmpeg, system_folder,
};
use haoua_store::{ImportedAsset, import_asset};
use serde::{Deserialize, Serialize};
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, Runtime, State};

use crate::project::AppState;

/// Conversions running now, by the editor's job ID, so Cancel can reach them.
#[derive(Default)]
pub struct MediaJobs(Mutex<HashMap<String, Cancel>>);

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConvertRequest {
    job: String,
    source: String,
    /// "video", "voice" or "music".
    kind: String,
    /// The course's audio bitrate (48 in our courses).
    kbps: u32,
    even_loudness: bool,
    /**
     * Stage AC (decision 58): a file already in the project, by its asset key, instead of
     * `source`: sound that went in unconverted, converted once the encoders are there.
     */
    #[serde(default)]
    asset: Option<String>,
    /// The name the author knows the file by, for the converted file's name.
    #[serde(default)]
    name: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Converted {
    #[serde(flatten)]
    asset: ImportedAsset,
    duration_ms: u64,
    width: Option<u32>,
    height: Option<u32>,
    /// False when the file was already as needed and copied in as it is.
    converted: bool,
    /// True when a sound was copied in as it is because Windows' media encoders are missing
    /// (Windows N without the Media Feature Pack): the editor tells the author what to install.
    encoders_missing: bool,
    /// Session 3 on 0.8.6 (ADR 0052): a voiceover's pauses, from and to in milliseconds, found
    /// in the file as stored. None for video and music, or when they couldn't be found.
    #[serde(skip_serializing_if = "Option::is_none")]
    pauses: Option<Vec<[u64; 2]>>,
}

/// Sounds every browser plays, which can go in as they are when they can't be converted.
const PLAYABLE_SOUNDS: [&str; 3] = ["mp3", "m4a", "wav"];

/// Debug builds run the build fetched into the repo; release builds the copy installed with
/// the app (tauri.release.conf.json).
fn binaries_folder<R: Runtime>(app: &AppHandle<R>) -> PathBuf {
    if cfg!(debug_assertions) {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../vendor/ffmpeg")
    } else {
        app.path().resource_dir().unwrap_or_default().join("ffmpeg")
    }
}

#[tauri::command]
pub async fn convert_media<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    jobs: State<'_, MediaJobs>,
    request: ConvertRequest,
    on_progress: Channel<f64>,
) -> Result<Converted, String> {
    let root = state
        .project_root()
        .ok_or("Open a project first, then add the file.")?;
    let mut request = request;
    if let Some(key) = &request.asset {
        // Only a plain file name: an asset key never names another folder.
        if key.is_empty() || key.contains(['/', '\\']) || key.contains("..") {
            return Err("That file isn't in the project.".into());
        }
        request.source = root.join("assets").join(key).to_string_lossy().into_owned();
    }
    let folder = binaries_folder(&app);
    let cancel = Cancel::new();
    jobs.0
        .lock()
        .map_err(|e| e.to_string())?
        .insert(request.job.clone(), cancel.clone());
    let job = request.job.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        convert(
            &folder,
            &system_folder(),
            &root,
            &request,
            &cancel,
            |fraction| {
                let _ = on_progress.send(fraction);
            },
        )
    })
    .await
    .map_err(|e| e.to_string())
    .and_then(|result| result);
    if let Ok(mut running) = jobs.0.lock() {
        running.remove(&job);
    }
    result
}

/// Whether Windows' media encoders are there (decision 58): sound that went in unconverted is
/// converted when the project is opened on a PC that has them.
#[tauri::command]
pub fn media_encoders_available() -> bool {
    missing_encoders(&system_folder()).is_empty()
}

#[tauri::command]
pub fn cancel_media(jobs: State<'_, MediaJobs>, job: String) {
    if let Some(cancel) = jobs
        .0
        .lock()
        .ok()
        .and_then(|running| running.get(&job).cloned())
    {
        cancel.cancel();
    }
}

/// Probes the file, converts it when it needs it, and stores the result in the project.
///
/// Without Windows' media encoders (`system` is Windows' system folder), a video that needs
/// converting is refused with what to install, and a sound that browsers play goes in as it is.
pub fn convert(
    folder: &Path,
    system: &Path,
    root: &Path,
    request: &ConvertRequest,
    cancel: &Cancel,
    mut progress: impl FnMut(f64),
) -> Result<Converted, String> {
    let source = PathBuf::from(&request.source);
    let ffmpeg = FfmpegBinaries::verified(folder).map_err(|e| e.to_string())?;
    let info = probe(&ffmpeg.ffprobe, &source).map_err(|e| e.to_string())?;
    let named = request.name.as_deref().map(Path::new).unwrap_or(&source);
    let stem = named
        .file_stem()
        .map(|stem| stem.to_string_lossy().into_owned())
        .unwrap_or_else(|| "media".into());
    let work = std::env::temp_dir().join("haoua-media").join(
        request
            .job
            .replace(|c: char| !c.is_ascii_alphanumeric(), ""),
    );
    std::fs::create_dir_all(&work).map_err(|e| e.to_string())?;
    let encoders = missing_encoders(system).is_empty();
    let mut encoders_missing = false;
    let result = (|| {
        let (stored, converted) = match request.kind.as_str() {
            "video" => match plan_video(&info, &source)? {
                Plan::Keep => (store(root, &source)?, false),
                Plan::Convert(_) if !encoders => return Err(INSTALL_MEDIA_FEATURE_PACK.into()),
                Plan::Convert(args) => {
                    let output = work.join(format!("{stem}.mp4"));
                    run(
                        &ffmpeg,
                        &source,
                        &args,
                        Some(&output),
                        &info,
                        cancel,
                        &mut progress,
                    )?;
                    (store(root, &output)?, true)
                }
            },
            kind @ ("voice" | "music") => {
                if info.audio.is_none() {
                    return Err("This file has no sound in it.".into());
                }
                if !encoders {
                    let extension = source
                        .extension()
                        .map(|ext| ext.to_string_lossy().to_lowercase())
                        .unwrap_or_default();
                    if !PLAYABLE_SOUNDS.contains(&extension.as_str()) {
                        return Err(INSTALL_MEDIA_FEATURE_PACK.into());
                    }
                    encoders_missing = true;
                    (store(root, &source)?, false)
                } else {
                    let target = AudioTarget {
                        kbps: request.kbps.clamp(32, 192),
                        even_loudness: request.even_loudness,
                    };
                    // Measuring is the first half of the work, when loudness is evened out.
                    let measured = if target.even_loudness {
                        let said = run(
                            &ffmpeg,
                            &source,
                            &measure_args(),
                            None,
                            &info,
                            cancel,
                            &mut |f| progress(f / 2.0),
                        )?;
                        parse_loudness(&said)
                    } else {
                        None
                    };
                    let base = if target.even_loudness { 0.5 } else { 0.0 };
                    let kind = if kind == "voice" {
                        AudioKind::Voice
                    } else {
                        AudioKind::Music
                    };
                    let output = work.join(format!("{stem}.m4a"));
                    run(
                        &ffmpeg,
                        &source,
                        &audio_args(kind, target, measured.as_ref()),
                        Some(&output),
                        &info,
                        cancel,
                        &mut |f| progress(base + f * (1.0 - base)),
                    )?;
                    (store(root, &output)?, true)
                }
            }
            other => return Err(format!("Haoua Studio doesn't convert {other} files.")),
        };
        let output_info = if converted {
            probe(&ffmpeg.ffprobe, &root.join("assets").join(&stored.key)).ok()
        } else {
            None
        };
        let measured = output_info.as_ref().unwrap_or(&info);
        // A voiceover's pauses, for placing its script parts and cutting it; never a reason to
        // refuse the file.
        let pauses = if request.kind == "voice" {
            let stored_path = root.join("assets").join(&stored.key);
            find(&ffmpeg, &stored_path, measured.duration_ms, cancel).ok()
        } else {
            None
        };
        Ok(Converted {
            pauses,
            duration_ms: measured.duration_ms,
            width: measured.video.as_ref().map(|video| video.width),
            height: measured.video.as_ref().map(|video| video.height),
            asset: stored,
            converted,
            encoders_missing,
        })
    })();
    let _ = std::fs::remove_dir_all(&work);
    result
}

/// The pauses in a sound file, with build 3's silencedetect filter.
fn find(
    ffmpeg: &FfmpegBinaries,
    file: &Path,
    duration_ms: u64,
    cancel: &Cancel,
) -> Result<Vec<[u64; 2]>, String> {
    let said = run_ffmpeg(
        &ffmpeg.ffmpeg,
        file,
        &pause_args(),
        None,
        duration_ms,
        cancel,
        |_| {},
    )
    .map_err(|error| error.to_string())?;
    Ok(parse_pauses(&said, duration_ms))
}

/// Session 3 on 0.8.6 (ADR 0052): the pauses in a recording already in the project, by its asset
/// key, for recordings imported before Haoua found them on import.
#[tauri::command]
pub async fn find_pauses<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    asset: String,
) -> Result<Vec<[u64; 2]>, String> {
    let root = state.project_root().ok_or("Open a project first.")?;
    // Only a plain file name: an asset key never names another folder.
    if asset.is_empty() || asset.contains(['/', '\\']) || asset.contains("..") {
        return Err("That file isn't in the project.".into());
    }
    let file = root.join("assets").join(&asset);
    let folder = binaries_folder(&app);
    tauri::async_runtime::spawn_blocking(move || {
        let ffmpeg = FfmpegBinaries::verified(&folder).map_err(|e| e.to_string())?;
        let info = probe(&ffmpeg.ffprobe, &file).map_err(|e| e.to_string())?;
        find(&ffmpeg, &file, info.duration_ms, &Cancel::new())
    })
    .await
    .map_err(|e| e.to_string())?
}

fn run(
    ffmpeg: &FfmpegBinaries,
    source: &Path,
    args: &[String],
    output: Option<&Path>,
    info: &MediaInfo,
    cancel: &Cancel,
    progress: &mut dyn FnMut(f64),
) -> Result<String, String> {
    run_ffmpeg(
        &ffmpeg.ffmpeg,
        source,
        args,
        output,
        info.duration_ms,
        cancel,
        progress,
    )
    .map_err(|error| match error {
        // The editor knows a cancelled job by this word.
        RunError::Cancelled => "cancelled".to_owned(),
        other => other.to_string(),
    })
}

fn store(root: &Path, file: &Path) -> Result<ImportedAsset, String> {
    import_asset(root, file).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    //! Windows N without the Media Feature Pack, faked with a system folder that lacks Windows'
    //! media encoders. These run Haoua's FFmpeg build (for probing) from `vendor/ffmpeg`, and say
    //! so and pass without it, unless HAOUA_REQUIRE_FFMPEG is set, as it is on CI.

    use super::*;

    fn binaries() -> Option<PathBuf> {
        let folder = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../vendor/ffmpeg");
        match FfmpegBinaries::verified(&folder) {
            Ok(_) => Some(folder),
            Err(error) if std::env::var_os("HAOUA_REQUIRE_FFMPEG").is_some() => {
                panic!("Haoua's FFmpeg build is needed here: {error}")
            }
            Err(error) => {
                eprintln!("Skipped: {error} (node scripts/fetch-ffmpeg.mjs fetches it).");
                None
            }
        }
    }

    fn wav(path: &Path) {
        let (rate, samples) = (8_000u32, 8_000u32);
        let mut bytes = Vec::new();
        for part in [
            &b"RIFF"[..],
            &(36 + samples * 2).to_le_bytes(),
            b"WAVEfmt ",
            &16u32.to_le_bytes(),
            &1u16.to_le_bytes(),
            &1u16.to_le_bytes(),
            &rate.to_le_bytes(),
            &(rate * 2).to_le_bytes(),
            &2u16.to_le_bytes(),
            &16u16.to_le_bytes(),
            b"data",
            &(samples * 2).to_le_bytes(),
        ] {
            bytes.extend_from_slice(part);
        }
        for i in 0..samples {
            let value = (3000.0 * (f64::from(i) * 0.3).sin()) as i16;
            bytes.extend_from_slice(&value.to_le_bytes());
        }
        std::fs::write(path, bytes).unwrap();
    }

    /// The end-to-end tests' generated MP4 (H.264 and AAC), from e2e/test-video.ts.
    fn test_video(path: &Path) {
        const ALPHABET: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        let source = std::fs::read_to_string(
            Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../e2e/test-video.ts"),
        )
        .unwrap();
        let list = &source[source.find("TEST_VIDEO_BASE64 = [").unwrap()..];
        let text: String = list[..list.find(']').unwrap()]
            .split('\'')
            .skip(1)
            .step_by(2)
            .collect();
        let (mut out, mut buffer, mut bits) = (Vec::new(), 0u32, 0);
        for byte in text.bytes().filter(|byte| *byte != b'=') {
            let value = ALPHABET.iter().position(|c| *c == byte).unwrap() as u32;
            buffer = (buffer << 6) | value;
            bits += 6;
            if bits >= 8 {
                bits -= 8;
                out.push((buffer >> bits) as u8);
            }
        }
        std::fs::write(path, out).unwrap();
    }

    struct Setup {
        _dir: tempfile::TempDir,
        folder: PathBuf,
        project: PathBuf,
        /// A system folder without Windows' media encoders.
        windows_n: PathBuf,
    }

    fn setup() -> Setup {
        let dir = tempfile::tempdir().unwrap();
        let folder = dir.path().to_path_buf();
        let project = folder.join("project");
        let windows_n = folder.join("System32");
        std::fs::create_dir_all(project.join("assets")).unwrap();
        std::fs::create_dir_all(&windows_n).unwrap();
        std::fs::write(windows_n.join("kernel32.dll"), b"").unwrap();
        Setup {
            _dir: dir,
            folder,
            project,
            windows_n,
        }
    }

    /// Each test's own job, since a job's working folder is named after it.
    fn request(source: &Path, kind: &str) -> ConvertRequest {
        static JOBS: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
        let job = JOBS.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        ConvertRequest {
            job: format!("test{}x{job}", std::process::id()),
            source: source.to_string_lossy().into_owned(),
            kind: kind.into(),
            kbps: 48,
            even_loudness: true,
            asset: None,
            name: None,
        }
    }

    #[test]
    fn without_the_encoders_a_recording_goes_in_as_it_is_and_says_so() {
        let Some(ffmpeg) = binaries() else { return };
        let setup = setup();
        let source = setup.folder.join("M1_S1_01.wav");
        wav(&source);
        let converted = convert(
            &ffmpeg,
            &setup.windows_n,
            &setup.project,
            &request(&source, "voice"),
            &Cancel::new(),
            |_| {},
        )
        .unwrap();
        assert!(!converted.converted);
        assert!(converted.encoders_missing);
        assert_eq!(converted.asset.name, "M1_S1_01.wav");
        assert_eq!(
            std::fs::read(setup.project.join("assets").join(&converted.asset.key)).unwrap(),
            std::fs::read(&source).unwrap()
        );
    }

    /// Session 3 on 0.8.6 (ADR 0052): a tone, 0.8 s of silence, a tone; 8 kHz mono.
    fn with_a_pause(path: &Path) {
        let rate = 8_000u32;
        let values: Vec<i16> = (0..rate * 28 / 10)
            .map(|i| {
                let silent = (rate..rate * 18 / 10).contains(&i);
                if silent {
                    0
                } else {
                    (3000.0 * (f64::from(i) * 0.3).sin()) as i16
                }
            })
            .collect();
        let samples = values.len() as u32;
        let mut bytes = Vec::new();
        for part in [
            &b"RIFF"[..],
            &(36 + samples * 2).to_le_bytes(),
            b"WAVEfmt ",
            &16u32.to_le_bytes(),
            &1u16.to_le_bytes(),
            &1u16.to_le_bytes(),
            &rate.to_le_bytes(),
            &(rate * 2).to_le_bytes(),
            &2u16.to_le_bytes(),
            &16u16.to_le_bytes(),
            b"data",
            &(samples * 2).to_le_bytes(),
        ] {
            bytes.extend_from_slice(part);
        }
        for value in values {
            bytes.extend_from_slice(&value.to_le_bytes());
        }
        std::fs::write(path, bytes).unwrap();
    }

    #[test]
    fn a_voiceover_comes_in_with_its_pauses_converted_or_not() {
        let Some(ffmpeg) = binaries() else { return };
        let setup = setup();
        let source = setup.folder.join("Slide 2 - ENG.wav");
        with_a_pause(&source);
        for system in [system_folder(), setup.windows_n.clone()] {
            let converted = convert(
                &ffmpeg,
                &system,
                &setup.project,
                &request(&source, "voice"),
                &Cancel::new(),
                |_| {},
            )
            .unwrap();
            let pauses = converted.pauses.expect("pauses");
            assert_eq!(pauses.len(), 1, "{pauses:?}");
            let [from, to] = pauses[0];
            assert!(
                from.abs_diff(1000) < 80 && to.abs_diff(1800) < 80,
                "{pauses:?}"
            );
        }
        // Music isn't searched for pauses.
        let music = convert(
            &ffmpeg,
            &setup.windows_n,
            &setup.project,
            &request(&source, "music"),
            &Cancel::new(),
            |_| {},
        )
        .unwrap();
        assert!(music.pauses.is_none());
    }

    #[test]
    fn without_the_encoders_a_video_that_needs_converting_says_what_to_install() {
        let Some(ffmpeg) = binaries() else { return };
        let setup = setup();
        let mov = setup.folder.join("Welcome.mov");
        test_video(&mov);
        let error = convert(
            &ffmpeg,
            &setup.windows_n,
            &setup.project,
            &request(&mov, "video"),
            &Cancel::new(),
            |_| {},
        )
        .unwrap_err();
        assert_eq!(error, INSTALL_MEDIA_FEATURE_PACK);
        assert!(error.contains("Media Feature Pack"));
    }

    #[test]
    fn without_the_encoders_an_mp4_that_needs_nothing_still_goes_in() {
        let Some(ffmpeg) = binaries() else { return };
        let setup = setup();
        let mp4 = setup.folder.join("Welcome.mp4");
        test_video(&mp4);
        let converted = convert(
            &ffmpeg,
            &setup.windows_n,
            &setup.project,
            &request(&mp4, "video"),
            &Cancel::new(),
            |_| {},
        )
        .unwrap();
        assert!(!converted.converted);
        assert!(!converted.encoders_missing);
        assert_eq!((converted.width, converted.height), (Some(160), Some(90)));
    }

    #[cfg(windows)]
    #[test]
    fn with_the_encoders_a_recording_is_converted() {
        let Some(ffmpeg) = binaries() else { return };
        let setup = setup();
        let source = setup.folder.join("M1_S1_01.wav");
        wav(&source);
        let converted = convert(
            &ffmpeg,
            &system_folder(),
            &setup.project,
            &request(&source, "voice"),
            &Cancel::new(),
            |_| {},
        )
        .unwrap();
        assert!(converted.converted);
        assert!(!converted.encoders_missing);
        assert_eq!(converted.asset.name, "M1_S1_01.m4a");
    }
}
