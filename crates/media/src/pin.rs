//! Haoua's FFmpeg build, as recorded in `scripts/ffmpeg/ffmpeg.json`, and the check that the
//! binaries about to run are that build.

use std::collections::HashMap;
use std::fs::File;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

use serde::Deserialize;
use sha2::{Digest, Sha256};

/// The record of the build, compiled in so the app knows what it may run.
const PIN_JSON: &str = include_str!("../../../scripts/ffmpeg/ffmpeg.json");

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Pin {
    pub version: String,
    pub release: String,
    pub configure: Vec<String>,
    pub decoders: Vec<String>,
    pub encoders: Vec<String>,
    /// SHA-256 of each file of the build, by name.
    pub files: HashMap<String, String>,
}

/// The pin, read once.
pub fn pin() -> &'static Pin {
    static PIN: OnceLock<Pin> = OnceLock::new();
    PIN.get_or_init(|| serde_json::from_str(PIN_JSON).expect("scripts/ffmpeg/ffmpeg.json"))
}

#[derive(Debug, thiserror::Error)]
pub enum VerifyError {
    #[error(
        "Haoua Studio's video and sound converter is missing ({0}). Reinstall Haoua Studio, then try again."
    )]
    Missing(String),
    #[error(
        "Haoua Studio's video and sound converter ({0}) isn't the one Haoua Studio came with, so it won't be run. Reinstall Haoua Studio, then try again."
    )]
    Mismatch(String),
}

/// `ffmpeg.exe` and `ffprobe.exe` in a folder, checked against the pin.
#[derive(Debug, Clone)]
pub struct FfmpegBinaries {
    pub ffmpeg: PathBuf,
    pub ffprobe: PathBuf,
}

impl FfmpegBinaries {
    /// The binaries in `folder`, once both match their recorded checksums. Each file is hashed
    /// once per run of the app.
    pub fn verified(folder: &Path) -> Result<Self, VerifyError> {
        Self::verified_against(folder, &pin().files)
    }

    pub fn verified_against(
        folder: &Path,
        expected: &HashMap<String, String>,
    ) -> Result<Self, VerifyError> {
        let check = |name: &str| -> Result<PathBuf, VerifyError> {
            let path = folder.join(name);
            let want = expected
                .get(name)
                .ok_or_else(|| VerifyError::Mismatch(name.to_owned()))?;
            if checksum(&path)? != *want {
                return Err(VerifyError::Mismatch(name.to_owned()));
            }
            Ok(path)
        };
        Ok(Self {
            ffmpeg: check("ffmpeg.exe")?,
            ffprobe: check("ffprobe.exe")?,
        })
    }
}

/// A file as it is now: path, size and modification time.
type FileKey = (PathBuf, u64, std::time::SystemTime);

/// SHA-256 of a file in hex, remembered by path, size and modification time.
fn checksum(path: &Path) -> Result<String, VerifyError> {
    static SEEN: OnceLock<Mutex<HashMap<FileKey, String>>> = OnceLock::new();
    let missing = || VerifyError::Missing(path.display().to_string());
    let meta = std::fs::metadata(path).map_err(|_| missing())?;
    let modified = meta.modified().map_err(|_| missing())?;
    let key = (path.to_path_buf(), meta.len(), modified);
    let seen = SEEN.get_or_init(Default::default);
    if let Some(hash) = seen.lock().ok().and_then(|map| map.get(&key).cloned()) {
        return Ok(hash);
    }
    let mut file = File::open(path).map_err(|_| missing())?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0; 1 << 20];
    loop {
        let read = file.read(&mut buffer).map_err(|_| missing())?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    let hash: String = hasher
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    if let Ok(mut map) = seen.lock() {
        map.insert(key, hash.clone());
    }
    Ok(hash)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_pin_records_an_lgpl_build_with_windows_encoders_only() {
        let pin = pin();
        assert!(!pin.configure.iter().any(|flag| flag == "--enable-gpl"));
        assert!(!pin.configure.iter().any(|flag| flag == "--enable-nonfree"));
        assert!(!pin.configure.iter().any(|flag| flag == "--enable-version3"));
        assert!(pin.configure.contains(&"--disable-everything".to_owned()));
        assert!(pin.configure.contains(&"--disable-autodetect".to_owned()));
        // Windows' encoders, and plain PCM for the loudness-measuring pass, which writes nothing.
        assert_eq!(pin.encoders, ["aac_mf", "h264_mf", "mp3_mf", "pcm_s16le"]);
        // HEVC, VC-1 and the rest stay out until the video team asks for them (user, 15 Nov).
        for decoder in ["hevc", "vc1", "wmv3", "mpeg4", "prores"] {
            assert!(
                !pin.decoders.iter().any(|name| name == decoder),
                "{decoder}"
            );
        }
        let flag = pin
            .configure
            .iter()
            .find(|flag| flag.starts_with("--enable-decoder="))
            .unwrap();
        let mut listed: Vec<&str> = flag["--enable-decoder=".len()..].split(',').collect();
        listed.sort_unstable();
        assert_eq!(listed, pin.decoders);
    }

    #[test]
    fn runs_only_files_that_match_their_checksums() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("ffmpeg.exe"), b"ffmpeg").unwrap();
        std::fs::write(dir.path().join("ffprobe.exe"), b"ffprobe").unwrap();
        let sum = |bytes: &[u8]| -> String {
            Sha256::digest(bytes)
                .iter()
                .map(|b| format!("{b:02x}"))
                .collect()
        };
        let mut expected = HashMap::from([
            ("ffmpeg.exe".to_owned(), sum(b"ffmpeg")),
            ("ffprobe.exe".to_owned(), sum(b"ffprobe")),
        ]);
        assert!(FfmpegBinaries::verified_against(dir.path(), &expected).is_ok());
        expected.insert("ffprobe.exe".to_owned(), sum(b"something else"));
        assert!(matches!(
            FfmpegBinaries::verified_against(dir.path(), &expected),
            Err(VerifyError::Mismatch(name)) if name == "ffprobe.exe"
        ));
        let empty = tempfile::tempdir().unwrap();
        assert!(matches!(
            FfmpegBinaries::verified_against(empty.path(), &expected),
            Err(VerifyError::Missing(_))
        ));
    }
}
