//! Setting AI apps up to start Haoua (stage P, ADR 0037): a desktop extension for Claude
//! Desktop, a link LM Studio opens, and the settings text other apps take. Each starts
//! `Haoua Studio.exe --mcp` from where Haoua is installed. Written without libraries: a
//! desktop extension is a zip holding one `manifest.json`, stored uncompressed.

use std::path::Path;

use serde_json::json;

/// The settings most AI apps take, for "Copy setup for another app".
pub fn setup_json(exe: &Path) -> String {
    let config = json!({
        "mcpServers": {
            "haoua-studio": { "command": exe.display().to_string(), "args": ["--mcp"] }
        }
    });
    serde_json::to_string_pretty(&config).unwrap_or_default()
}

/// The link LM Studio opens to add a server, after asking the author.
pub fn lm_studio_link(exe: &Path) -> String {
    let config = json!({ "command": exe.display().to_string(), "args": ["--mcp"] });
    format!(
        "lmstudio://add_mcp?name=haoua-studio&config={}",
        base64(config.to_string().as_bytes())
    )
}

/// A Claude Desktop extension (`.mcpb`) that starts this copy of Haoua with `--mcp`.
pub fn claude_extension(exe: &Path, version: &str) -> Vec<u8> {
    let manifest = json!({
        "manifest_version": "0.2",
        "name": "haoua-studio",
        "display_name": "Haoua Studio",
        "version": version,
        "description": "Lets Claude read Haoua Studio's authoring guide and the open course's script, check course outlines, and offer them to the author to build in Haoua. The author confirms every change in Haoua.",
        "author": { "name": "Haoua Studio" },
        "server": {
            "type": "binary",
            "entry_point": exe.display().to_string(),
            "mcp_config": { "command": exe.display().to_string(), "args": ["--mcp"] }
        },
        "tools": [
            { "name": "get_authoring_guide", "description": "Haoua's guide to writing a course outline" },
            { "name": "get_course_outline", "description": "The open course as an outline, with its script" },
            { "name": "check_outline", "description": "Check an outline as Haoua would" },
            { "name": "import_outline", "description": "Show an outline to the author to build" },
            { "name": "new_project_from_outline", "description": "Start a new project from an outline, confirmed by the author" }
        ],
        "compatibility": { "platforms": ["win32"] }
    });
    let text = serde_json::to_vec_pretty(&manifest).unwrap_or_default();
    stored_zip("manifest.json", &text)
}

/// A zip with one file, stored as it is.
fn stored_zip(name: &str, data: &[u8]) -> Vec<u8> {
    let crc = crc32(data);
    let size = data.len() as u32;
    let name = name.as_bytes();
    let mut out = Vec::new();
    let local = |out: &mut Vec<u8>| {
        out.extend_from_slice(&0x0403_4b50u32.to_le_bytes());
        out.extend_from_slice(&20u16.to_le_bytes()); // version needed
        out.extend_from_slice(&0u16.to_le_bytes()); // flags
        out.extend_from_slice(&0u16.to_le_bytes()); // stored
        out.extend_from_slice(&0u32.to_le_bytes()); // time and date
        out.extend_from_slice(&crc.to_le_bytes());
        out.extend_from_slice(&size.to_le_bytes());
        out.extend_from_slice(&size.to_le_bytes());
        out.extend_from_slice(&(name.len() as u16).to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes()); // extra
    };
    local(&mut out);
    out.extend_from_slice(name);
    out.extend_from_slice(data);
    let directory_at = out.len() as u32;
    out.extend_from_slice(&0x0201_4b50u32.to_le_bytes());
    out.extend_from_slice(&20u16.to_le_bytes()); // made by
    out.extend_from_slice(&20u16.to_le_bytes()); // needed
    out.extend_from_slice(&0u16.to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes());
    out.extend_from_slice(&0u32.to_le_bytes());
    out.extend_from_slice(&crc.to_le_bytes());
    out.extend_from_slice(&size.to_le_bytes());
    out.extend_from_slice(&size.to_le_bytes());
    out.extend_from_slice(&(name.len() as u16).to_le_bytes());
    out.extend_from_slice(&[0; 12]); // extra, comment, disk, attributes
    out.extend_from_slice(&0u32.to_le_bytes()); // local header at 0
    out.extend_from_slice(name);
    let directory_size = out.len() as u32 - directory_at;
    out.extend_from_slice(&0x0605_4b50u32.to_le_bytes());
    out.extend_from_slice(&[0; 4]);
    out.extend_from_slice(&1u16.to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes());
    out.extend_from_slice(&directory_size.to_le_bytes());
    out.extend_from_slice(&directory_at.to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes());
    out
}

fn crc32(data: &[u8]) -> u32 {
    let mut crc = 0xFFFF_FFFFu32;
    for byte in data {
        crc ^= u32::from(*byte);
        for _ in 0..8 {
            crc = if crc & 1 == 1 {
                (crc >> 1) ^ 0xEDB8_8320
            } else {
                crc >> 1
            };
        }
    }
    !crc
}

fn base64(data: &[u8]) -> String {
    const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::new();
    for chunk in data.chunks(3) {
        let n = (u32::from(chunk[0]) << 16)
            | (u32::from(*chunk.get(1).unwrap_or(&0)) << 8)
            | u32::from(*chunk.get(2).unwrap_or(&0));
        for i in 0..4 {
            if i <= chunk.len() {
                out.push(ALPHABET[((n >> (18 - 6 * i)) & 63) as usize] as char);
            } else {
                out.push('=');
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn exe() -> PathBuf {
        PathBuf::from(r"C:\Program Files\Haoua Studio\Haoua Studio.exe")
    }

    #[test]
    fn checksums_and_base64_are_the_standard_ones() {
        assert_eq!(crc32(b"123456789"), 0xCBF4_3926);
        assert_eq!(base64(b"Man"), "TWFu");
        assert_eq!(base64(b"Ma"), "TWE=");
        assert_eq!(base64(b"M"), "TQ==");
    }

    #[test]
    fn every_setup_starts_this_copy_of_haoua_with_mcp() {
        let text = setup_json(&exe());
        assert!(text.contains(r#""--mcp""#));
        assert!(text.contains(r"Haoua Studio\\Haoua Studio.exe"));
        let link = lm_studio_link(&exe());
        assert!(link.starts_with("lmstudio://add_mcp?name=haoua-studio&config="));
        let extension = claude_extension(&exe(), "0.3.0");
        // A zip whose one file is the manifest, stored, with a right checksum.
        assert_eq!(&extension[0..4], b"PK\x03\x04");
        let size = u32::from_le_bytes(extension[18..22].try_into().unwrap()) as usize;
        let start = 30 + "manifest.json".len();
        let data = &extension[start..start + size];
        assert_eq!(
            u32::from_le_bytes(extension[14..18].try_into().unwrap()),
            crc32(data)
        );
        let manifest: serde_json::Value = serde_json::from_slice(data).unwrap();
        assert_eq!(manifest["name"], "haoua-studio");
        assert_eq!(manifest["version"], "0.3.0");
        assert_eq!(manifest["server"]["mcp_config"]["args"][0], "--mcp");
        assert_eq!(manifest["compatibility"]["platforms"][0], "win32");
    }
}
