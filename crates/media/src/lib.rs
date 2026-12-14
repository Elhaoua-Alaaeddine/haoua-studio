//! Converting imported video and audio with Haoua's own FFmpeg build (stage Z, ADR 0031).
//!
//! FFmpeg runs as a separate program, never linked in. Only the binaries of Haoua's own build
//! run, and only after their SHA-256 matches `scripts/ffmpeg/ffmpeg.json` (the user, 15 Nov:
//! never a third-party download). H.264 and AAC are encoded by Windows' own Media Foundation
//! encoders, so Haoua ships no encoder of its own.

mod encoders;
mod pin;
mod plan;
mod probe;
mod run;

pub use encoders::{ENCODER_FILES, INSTALL_MEDIA_FEATURE_PACK, missing_encoders, system_folder};
pub use pin::{FfmpegBinaries, Pin, VerifyError, pin};
pub use plan::{
    AudioKind, AudioTarget, PAUSE_MIN_MS, PAUSE_NOISE_DB, Plan, audio_args, measure_args, pause_args,
    plan_video,
};
pub use probe::{AudioStream, MediaInfo, VideoStream, parse_probe, probe};
pub use run::{Cancel, Loudness, RunError, parse_loudness, parse_pauses, run_ffmpeg};

/// Everything that can go wrong converting a file, in words for the author.
#[derive(Debug, thiserror::Error)]
pub enum MediaError {
    #[error(transparent)]
    Verify(#[from] VerifyError),
    #[error(transparent)]
    Run(#[from] RunError),
    #[error("{0}")]
    Unsupported(String),
}
