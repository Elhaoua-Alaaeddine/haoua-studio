//! Running FFmpeg: progress as it goes, Cancel, and the loudness it measured.

use std::io::{BufRead, BufReader, Read};
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::Duration;

use serde::Deserialize;

/// Set from another thread to stop a conversion.
#[derive(Debug, Clone, Default)]
pub struct Cancel(Arc<AtomicBool>);

impl Cancel {
    pub fn new() -> Self {
        Self::default()
    }
    pub fn cancel(&self) {
        self.0.store(true, Ordering::SeqCst);
    }
    pub fn is_cancelled(&self) -> bool {
        self.0.load(Ordering::SeqCst)
    }
}

#[derive(Debug, thiserror::Error)]
pub enum RunError {
    #[error("The converter could not be started: {0}")]
    Start(String),
    #[error("Cancelled.")]
    Cancelled,
    #[error(
        "Haoua Studio couldn't read this file.\n\nIt may be damaged, or not a video or sound file. ({0})"
    )]
    Unreadable(String),
    #[error("The conversion stopped: {0}")]
    Failed(String),
}

/// A program run without a console window flashing up.
pub(crate) fn command(program: &Path) -> Command {
    let mut command = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
}

/// Runs FFmpeg on `input` with `args`, writing `output` (or nothing, for a measuring pass),
/// calling `progress` with 0 to 1 as it goes. Returns what FFmpeg said on stderr, for the
/// measuring pass. A cancelled run is stopped at once and its output removed.
pub fn run_ffmpeg(
    ffmpeg: &Path,
    input: &Path,
    args: &[String],
    output: Option<&Path>,
    duration_ms: u64,
    cancel: &Cancel,
    mut progress: impl FnMut(f64),
) -> Result<String, RunError> {
    let mut command = command(ffmpeg);
    command
        .args([
            "-hide_banner",
            "-nostdin",
            "-y",
            "-progress",
            "pipe:1",
            "-nostats",
            "-i",
        ])
        .arg(input)
        .args(args);
    match output {
        Some(path) => command.arg(path),
        None => command.arg("-"),
    };
    let mut child = command
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| RunError::Start(error.to_string()))?;
    let stdout = child.stdout.take().expect("piped stdout");
    let mut stderr = child.stderr.take().expect("piped stderr");
    let errors = thread::spawn(move || {
        let mut text = String::new();
        let _ = stderr.read_to_string(&mut text);
        text
    });
    let (sender, receiver) = std::sync::mpsc::channel::<u64>();
    let reader = thread::spawn(move || {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if let Some(at) = line
                .strip_prefix("out_time_us=")
                .and_then(|v| v.parse().ok())
            {
                let _ = sender.send(at);
            }
        }
    });
    let total = (duration_ms.max(1) * 1000) as f64;
    let status = loop {
        while let Ok(at) = receiver.try_recv() {
            progress((at as f64 / total).clamp(0.0, 1.0));
        }
        if cancel.is_cancelled() {
            let _ = child.kill();
            let _ = child.wait();
            let _ = reader.join();
            let _ = errors.join();
            if let Some(path) = output {
                let _ = std::fs::remove_file(path);
            }
            return Err(RunError::Cancelled);
        }
        if let Some(status) = child
            .try_wait()
            .map_err(|error| RunError::Failed(error.to_string()))?
        {
            break status;
        }
        thread::sleep(Duration::from_millis(50));
    };
    let _ = reader.join();
    let said = errors.join().unwrap_or_default();
    if !status.success() {
        if let Some(path) = output {
            let _ = std::fs::remove_file(path);
        }
        let last = said
            .lines()
            .rev()
            .find(|line| !line.trim().is_empty())
            .unwrap_or("")
            .trim()
            .to_owned();
        return Err(RunError::Failed(last));
    }
    progress(1.0);
    Ok(said)
}

/// What loudnorm's measuring pass found, from the JSON it prints at the end of stderr.
#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct Loudness {
    #[serde(deserialize_with = "number")]
    pub input_i: f64,
    #[serde(deserialize_with = "number")]
    pub input_tp: f64,
    #[serde(deserialize_with = "number")]
    pub input_lra: f64,
    #[serde(deserialize_with = "number")]
    pub input_thresh: f64,
    #[serde(deserialize_with = "number")]
    pub target_offset: f64,
}

/// loudnorm prints its numbers as strings ("-23.40"), or "-inf" for silence.
fn number<'de, D: serde::Deserializer<'de>>(deserializer: D) -> Result<f64, D::Error> {
    let text = String::deserialize(deserializer)?;
    let value: f64 = text.trim().parse().map_err(serde::de::Error::custom)?;
    if value.is_finite() {
        Ok(value)
    } else {
        Err(serde::de::Error::custom("not a finite number"))
    }
}

/// The measured loudness in a measuring pass's stderr; none for silence, which has nothing to
/// even out.
pub fn parse_loudness(stderr: &str) -> Option<Loudness> {
    let start = stderr.rfind("{")?;
    let end = stderr[start..].find('}')? + start + 1;
    serde_json::from_str(&stderr[start..end]).ok()
}

/// The pauses silencedetect found, from and to in milliseconds, in order. A pause still going
/// at the end of the recording ends with it.
pub fn parse_pauses(stderr: &str, duration_ms: u64) -> Vec<[u64; 2]> {
    let seconds = |line: &str, key: &str| -> Option<f64> {
        let at = line.find(key)? + key.len();
        line[at..].split_whitespace().next()?.parse::<f64>().ok()
    };
    let to_ms = |s: f64| ((s.max(0.0) * 1000.0).round() as u64).min(duration_ms);
    let mut pauses = Vec::new();
    let mut start: Option<u64> = None;
    for line in stderr.lines().filter(|line| line.contains("silencedetect")) {
        if let Some(s) = seconds(line, "silence_start:") {
            start = Some(to_ms(s));
        } else if let Some(s) = seconds(line, "silence_end:")
            && let Some(from) = start.take()
        {
            let to = to_ms(s);
            if to > from {
                pauses.push([from, to]);
            }
        }
    }
    if let Some(from) = start
        && duration_ms > from
    {
        pauses.push([from, duration_ms]);
    }
    pauses
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_pauses_silencedetect_found() {
        let said = "Input #0, wav...\n[silencedetect @ 0000020] silence_start: -0.0213\n[silencedetect @ 0000020] silence_end: 0.412 | silence_duration: 0.433\nsize=N/A\n[silencedetect @ 0000020] silence_start: 2.5\n[silencedetect @ 0000020] silence_end: 3.25 | silence_duration: 0.75\n[silencedetect @ 0000020] silence_start: 5.9\n";
        assert_eq!(
            parse_pauses(said, 6400),
            vec![[0, 412], [2500, 3250], [5900, 6400]]
        );
        assert!(parse_pauses("no pauses here", 1000).is_empty());
    }

    #[test]
    fn reads_the_measured_loudness_and_skips_silence() {
        let said = "Input #0, wav...\n[Parsed_loudnorm_0 @ 000001] \n{\n\t\"input_i\" : \"-23.40\",\n\t\"input_tp\" : \"-5.10\",\n\t\"input_lra\" : \"6.20\",\n\t\"input_thresh\" : \"-33.90\",\n\t\"output_i\" : \"-16.02\",\n\t\"output_tp\" : \"-1.50\",\n\t\"output_lra\" : \"5.80\",\n\t\"output_thresh\" : \"-26.50\",\n\t\"normalization_type\" : \"dynamic\",\n\t\"target_offset\" : \"0.30\"\n}\n";
        assert_eq!(
            parse_loudness(said),
            Some(Loudness {
                input_i: -23.4,
                input_tp: -5.1,
                input_lra: 6.2,
                input_thresh: -33.9,
                target_offset: 0.3
            })
        );
        let silent = said.replace("-23.40", "-inf").replace("-5.10", "-inf");
        assert_eq!(parse_loudness(&silent), None);
        assert_eq!(parse_loudness("no json here"), None);
    }

    #[test]
    fn a_program_that_cannot_start_says_so() {
        let cancel = Cancel::new();
        let error = run_ffmpeg(
            Path::new("Z:/no/such/ffmpeg.exe"),
            Path::new("in.wav"),
            &[],
            None,
            1000,
            &cancel,
            |_| {},
        )
        .unwrap_err();
        assert!(matches!(error, RunError::Start(_)));
    }
}
