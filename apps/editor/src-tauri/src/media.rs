//! Converting imported video and sound (stage Z, ADR 0031) with Haoua's own FFmpeg build, run as
//! a separate program once its files match their recorded checksums. Progress goes back to the
//! editor over a channel; Cancel stops the conversion and leaves nothing behind.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use haoua_media::{
    AudioKind, AudioTarget, Cancel, FfmpegBinaries, MediaInfo, Plan, RunError, audio_args,
    measure_args, parse_loudness, plan_video, probe, run_ffmpeg,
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
}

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
    let folder = binaries_folder(&app);
    let cancel = Cancel::new();
    jobs.0
        .lock()
        .map_err(|e| e.to_string())?
        .insert(request.job.clone(), cancel.clone());
    let job = request.job.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        convert(&folder, &root, &request, &cancel, |fraction| {
            let _ = on_progress.send(fraction);
        })
    })
    .await
    .map_err(|e| e.to_string())
    .and_then(|result| result);
    if let Ok(mut running) = jobs.0.lock() {
        running.remove(&job);
    }
    result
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
pub fn convert(
    folder: &Path,
    root: &Path,
    request: &ConvertRequest,
    cancel: &Cancel,
    mut progress: impl FnMut(f64),
) -> Result<Converted, String> {
    let source = PathBuf::from(&request.source);
    let ffmpeg = FfmpegBinaries::verified(folder).map_err(|e| e.to_string())?;
    let info = probe(&ffmpeg.ffprobe, &source).map_err(|e| e.to_string())?;
    let stem = source
        .file_stem()
        .map(|stem| stem.to_string_lossy().into_owned())
        .unwrap_or_else(|| "media".into());
    let work = std::env::temp_dir().join("haoua-media").join(
        request
            .job
            .replace(|c: char| !c.is_ascii_alphanumeric(), ""),
    );
    std::fs::create_dir_all(&work).map_err(|e| e.to_string())?;
    let result = (|| {
        let (stored, converted) = match request.kind.as_str() {
            "video" => match plan_video(&info, &source)? {
                Plan::Keep => (store(root, &source)?, false),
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
            other => return Err(format!("Haoua Studio doesn't convert {other} files.")),
        };
        let output_info = if converted {
            probe(&ffmpeg.ffprobe, &root.join("assets").join(&stored.key)).ok()
        } else {
            None
        };
        let measured = output_info.as_ref().unwrap_or(&info);
        Ok(Converted {
            duration_ms: measured.duration_ms,
            width: measured.video.as_ref().map(|video| video.width),
            height: measured.video.as_ref().map(|video| video.height),
            asset: stored,
            converted,
        })
    })();
    let _ = std::fs::remove_dir_all(&work);
    result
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
