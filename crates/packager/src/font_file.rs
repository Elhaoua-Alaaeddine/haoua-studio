//! Font files (stage AQ, ADR 0060, user 24 Dec 2026): what a course needs from a font an author
//! picks, read with our own code. The faces in a TrueType or OpenType file, a collection (.ttc,
//! .otc) or a WOFF2 file, each with its family, style, weight, italic and a variable font's weight
//! range, and the letters its character map has; and each face written as WOFF2 with every table
//! as it is (the null transform, Brotli from the `brotli` crate, approved 24 Dec), so the course
//! draws exactly the letters of the file the author picked. A WOFF file is unpacked by the
//! caller, whose window has zlib. The formats: OpenType 1.9 (`name`, `OS/2`, `head`, `fvar`,
//! `cmap`) and https://www.w3.org/TR/WOFF2/.

use std::io::{Cursor, Read, Seek, SeekFrom};

/// Why a file can't be used, in words an author can act on.
#[derive(Debug, PartialEq, Eq)]
pub enum FontError {
    /// Not a font file Haoua reads.
    NotAFont,
    /// A WOFF file: its tables are unpacked first (zlib), then read again as a font.
    NeedsUnpacking,
    /// A kind of font file Haoua doesn't read, such as a WOFF2 collection.
    Unsupported(&'static str),
}

impl std::fmt::Display for FontError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            FontError::NotAFont => write!(
                f,
                "This file isn’t a font Haoua can read.\n\nChoose a .ttf, .otf, .ttc, .woff or .woff2 file."
            ),
            FontError::NeedsUnpacking => write!(f, "This WOFF file has to be unpacked first."),
            FontError::Unsupported(what) => write!(f, "Haoua doesn’t support {what}."),
        }
    }
}

impl std::error::Error for FontError {}

/// A table's four-letter tag and its bytes.
pub type Table = ([u8; 4], Vec<u8>);

/// What a face holds, to write it as WOFF2.
#[derive(Debug, Clone)]
pub enum FaceData {
    /// Its tables, as in its font file.
    Tables { flavor: u32, tables: Vec<Table> },
    /// A WOFF2 file already: kept as it is.
    Woff2(Vec<u8>),
    /// Only its names, style and letters were read (`describe_file`): read the file to write it.
    Described,
}

/// One face of a font family: Regular, Bold Italic, or a variable font's whole range.
#[derive(Debug, Clone)]
pub struct Face {
    /// The family's name, as the font gives it for English (its typographic family first).
    pub family: String,
    /// The style's name: "Regular", "Bold Italic", "Light".
    pub style: String,
    /// Its weight, 100 to 900 (400 is regular, 700 bold).
    pub weight: u16,
    pub italic: bool,
    /// A variable font's weights, from its `wght` axis.
    pub weight_range: Option<(u16, u16)>,
    /// The code points its character map has, as sorted inclusive ranges.
    pub coverage: Vec<(u32, u32)>,
    pub data: FaceData,
}

impl Face {
    /// Whether the face can draw `letter`.
    pub fn has(&self, letter: char) -> bool {
        let code = letter as u32;
        self.coverage
            .binary_search_by(|&(start, end)| {
                if end < code {
                    std::cmp::Ordering::Less
                } else if start > code {
                    std::cmp::Ordering::Greater
                } else {
                    std::cmp::Ordering::Equal
                }
            })
            .is_ok()
    }

    /// The face as a WOFF2 file, its tables unchanged; None for a face only described.
    pub fn woff2(&self) -> Option<Vec<u8>> {
        match &self.data {
            FaceData::Woff2(bytes) => Some(bytes.clone()),
            FaceData::Tables { flavor, tables } => Some(write_woff2(*flavor, tables)),
            FaceData::Described => None,
        }
    }
}

const TTCF: u32 = 0x7474_6366;
const WOFF: u32 = 0x774f_4646;
const WOFF2: u32 = 0x774f_4632;
const TRUETYPE: u32 = 0x0001_0000;
const APPLE_TRUE: u32 = 0x7472_7565;
const OTTO: u32 = 0x4f54_544f;

fn u16_at(bytes: &[u8], at: usize) -> Option<u16> {
    Some(u16::from_be_bytes(bytes.get(at..at + 2)?.try_into().ok()?))
}

fn u32_at(bytes: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_be_bytes(bytes.get(at..at + 4)?.try_into().ok()?))
}

fn i32_at(bytes: &[u8], at: usize) -> Option<i32> {
    Some(i32::from_be_bytes(bytes.get(at..at + 4)?.try_into().ok()?))
}

/// Every face in a font file's bytes.
pub fn faces(bytes: &[u8]) -> Result<Vec<Face>, FontError> {
    let signature = u32_at(bytes, 0).ok_or(FontError::NotAFont)?;
    match signature {
        TTCF => {
            let count = u32_at(bytes, 8).ok_or(FontError::NotAFont)? as usize;
            if count == 0 || count > 1000 {
                return Err(FontError::NotAFont);
            }
            (0..count)
                .map(|index| {
                    let offset = u32_at(bytes, 12 + 4 * index).ok_or(FontError::NotAFont)? as usize;
                    sfnt_face(bytes, offset)
                })
                .collect()
        }
        TRUETYPE | APPLE_TRUE | OTTO => Ok(vec![sfnt_face(bytes, 0)?]),
        WOFF => Err(FontError::NeedsUnpacking),
        WOFF2 => Ok(vec![woff2_face(bytes)?]),
        _ => Err(FontError::NotAFont),
    }
}

/// The tables `describe_file` reads: a face's names, style, weights and letters.
const DESCRIBING: [&[u8; 4]; 5] = [b"name", b"OS/2", b"head", b"fvar", b"cmap"];

/// The faces of a font file on disk, reading only their names, style and character map: what
/// listing a computer's fonts needs, without reading every byte of them. Their data is
/// `Described`.
pub fn describe_file(file: &mut (impl Read + Seek)) -> Result<Vec<Face>, FontError> {
    let mut read_at = |offset: u64, length: usize| -> Result<Vec<u8>, FontError> {
        // No table Haoua reads is anywhere near this size.
        if length > 64 * 1024 * 1024 {
            return Err(FontError::NotAFont);
        }
        file.seek(SeekFrom::Start(offset))
            .map_err(|_| FontError::NotAFont)?;
        let mut bytes = vec![0; length];
        file.read_exact(&mut bytes)
            .map_err(|_| FontError::NotAFont)?;
        Ok(bytes)
    };
    let header = read_at(0, 12)?;
    let offsets: Vec<u64> = match u32_at(&header, 0).ok_or(FontError::NotAFont)? {
        TTCF => {
            let count = u32_at(&header, 8).ok_or(FontError::NotAFont)? as usize;
            if count == 0 || count > 1000 {
                return Err(FontError::NotAFont);
            }
            let list = read_at(12, 4 * count)?;
            (0..count)
                .map(|index| u32_at(&list, 4 * index).map(u64::from))
                .collect::<Option<_>>()
                .ok_or(FontError::NotAFont)?
        }
        TRUETYPE | APPLE_TRUE | OTTO => vec![0],
        WOFF => return Err(FontError::NeedsUnpacking),
        WOFF2 => {
            file.seek(SeekFrom::Start(0))
                .map_err(|_| FontError::NotAFont)?;
            let mut bytes = Vec::new();
            file.read_to_end(&mut bytes)
                .map_err(|_| FontError::NotAFont)?;
            let mut face = woff2_face(&bytes)?;
            face.data = FaceData::Described;
            return Ok(vec![face]);
        }
        _ => return Err(FontError::NotAFont),
    };
    let mut faces = Vec::with_capacity(offsets.len());
    for offset in offsets {
        let directory = read_at(offset, 12)?;
        let count = u16_at(&directory, 4).ok_or(FontError::NotAFont)? as usize;
        let records = read_at(offset + 12, 16 * count)?;
        let mut tables = Vec::new();
        for record in records.chunks(16) {
            let Ok(tag) = <[u8; 4]>::try_from(&record[..4]) else {
                continue;
            };
            if !DESCRIBING.contains(&&tag) {
                continue;
            }
            let start = u32_at(record, 8).ok_or(FontError::NotAFont)?;
            let length = u32_at(record, 12).ok_or(FontError::NotAFont)?;
            tables.push((tag, read_at(start.into(), length as usize)?));
        }
        faces.push(Face {
            data: FaceData::Described,
            ..describe(&tables)?
        });
    }
    Ok(faces)
}

/// The face whose table directory starts at `offset` (0 for a single font).
fn sfnt_face(bytes: &[u8], offset: usize) -> Result<Face, FontError> {
    let flavor = u32_at(bytes, offset).ok_or(FontError::NotAFont)?;
    if !matches!(flavor, TRUETYPE | APPLE_TRUE | OTTO) {
        return Err(FontError::NotAFont);
    }
    let count = u16_at(bytes, offset + 4).ok_or(FontError::NotAFont)? as usize;
    let mut tables = Vec::with_capacity(count);
    for index in 0..count {
        let at = offset + 12 + 16 * index;
        let tag: [u8; 4] = bytes
            .get(at..at + 4)
            .and_then(|tag| tag.try_into().ok())
            .ok_or(FontError::NotAFont)?;
        let start = u32_at(bytes, at + 8).ok_or(FontError::NotAFont)? as usize;
        let length = u32_at(bytes, at + 12).ok_or(FontError::NotAFont)? as usize;
        let table = bytes
            .get(start..start.checked_add(length).ok_or(FontError::NotAFont)?)
            .ok_or(FontError::NotAFont)?;
        tables.push((tag, table.to_vec()));
    }
    tables.sort_by_key(|table| table.0);
    let info = describe(&tables)?;
    Ok(Face {
        data: FaceData::Tables { flavor, tables },
        ..info
    })
}

/// A face's names, style and letters from its tables; its data is filled in by the caller.
fn describe(tables: &[Table]) -> Result<Face, FontError> {
    let table = |tag: &[u8; 4]| {
        tables
            .iter()
            .find(|(each, _)| each == tag)
            .map(|(_, bytes)| bytes.as_slice())
    };
    let name = table(b"name").ok_or(FontError::NotAFont)?;
    let os2 = table(b"OS/2");
    // A narrow or wide face is a family of its own, by its older name ("Arial Narrow", as
    // Windows lists it): text has no width to choose, so among the family's faces it would
    // stand in for the regular one.
    let normal_width = os2
        .and_then(|os2| u16_at(os2, 6))
        .is_none_or(|width| !(1..=9).contains(&width) || width == 5);
    let (family_id, style_id) = if normal_width { (16, 17) } else { (1, 2) };
    let family = font_name(name, family_id)
        .or_else(|| font_name(name, 1))
        .ok_or(FontError::NotAFont)?;
    let style = font_name(name, style_id)
        .or_else(|| font_name(name, 2))
        .unwrap_or_else(|| "Regular".into());
    let weight = os2
        .and_then(|os2| u16_at(os2, 4))
        .filter(|weight| (1..=1000).contains(weight))
        .unwrap_or(400);
    let italic = os2
        .and_then(|os2| u16_at(os2, 62))
        .map(|selection| selection & 1 != 0)
        .or_else(|| {
            table(b"head")
                .and_then(|head| u16_at(head, 44))
                .map(|mac| mac & 2 != 0)
        })
        .unwrap_or(false);
    let weight_range = table(b"fvar").and_then(weight_axis);
    let coverage = table(b"cmap").map(cmap_coverage).unwrap_or_default();
    Ok(Face {
        family,
        style,
        weight,
        italic,
        weight_range,
        coverage,
        data: FaceData::Woff2(Vec::new()),
    })
}

/// A name the font gives, English where it has one: Windows' Unicode names (US English first),
/// then the Unicode platform's, then the Mac's Roman ones.
fn font_name(table: &[u8], id: u16) -> Option<String> {
    let count = u16_at(table, 2)? as usize;
    let strings = u16_at(table, 4)? as usize;
    let mut best: Option<(u8, String)> = None;
    for index in 0..count {
        let at = 6 + 12 * index;
        let platform = u16_at(table, at)?;
        let encoding = u16_at(table, at + 2)?;
        let language = u16_at(table, at + 4)?;
        if u16_at(table, at + 6)? != id {
            continue;
        }
        let length = u16_at(table, at + 8)? as usize;
        let offset = u16_at(table, at + 10)? as usize;
        let Some(raw) = table.get(strings + offset..strings + offset + length) else {
            continue;
        };
        let (rank, text) = match (platform, encoding) {
            (3, 1 | 10) => (if language == 0x0409 { 0 } else { 2 }, utf16(raw)),
            (0, _) => (1, utf16(raw)),
            (1, 0) => (3, raw.iter().map(|&byte| byte as char).collect()),
            _ => continue,
        };
        let text = text.trim().to_string();
        if text.is_empty() {
            continue;
        }
        if best.as_ref().is_none_or(|(held, _)| rank < *held) {
            best = Some((rank, text));
        }
    }
    best.map(|(_, text)| text)
}

fn utf16(raw: &[u8]) -> String {
    let units: Vec<u16> = raw
        .as_chunks::<2>()
        .0
        .iter()
        .map(|pair| u16::from_be_bytes(*pair))
        .collect();
    String::from_utf16_lossy(&units)
}

/// A variable font's weights, from the `wght` axis of its `fvar` table.
fn weight_axis(fvar: &[u8]) -> Option<(u16, u16)> {
    let axes = u16_at(fvar, 4)? as usize;
    let count = u16_at(fvar, 8)? as usize;
    let size = u16_at(fvar, 10)? as usize;
    for index in 0..count {
        let at = axes + index * size;
        if fvar.get(at..at + 4)? == b"wght" {
            let fixed = |value: i32| (value >> 16).clamp(1, 1000) as u16;
            return Some((fixed(i32_at(fvar, at + 4)?), fixed(i32_at(fvar, at + 12)?)));
        }
    }
    None
}

/// The code points a `cmap` table maps, from its best Unicode subtable (format 12, else 4).
fn cmap_coverage(cmap: &[u8]) -> Vec<(u32, u32)> {
    let Some(count) = u16_at(cmap, 2) else {
        return Vec::new();
    };
    let mut best: Option<(u8, usize)> = None;
    for index in 0..count as usize {
        let at = 4 + 8 * index;
        let (Some(platform), Some(encoding), Some(offset)) =
            (u16_at(cmap, at), u16_at(cmap, at + 2), u32_at(cmap, at + 4))
        else {
            break;
        };
        let offset = offset as usize;
        let Some(format) = u16_at(cmap, offset) else {
            continue;
        };
        let rank = match (platform, encoding, format) {
            (3, 10, 12) | (0, 4 | 6, 12) => 0,
            (3, 1, 4) | (0, 3, 4) | (0, 0..=2, 4) => 1,
            (3, 0, 4) => 2,
            _ => continue,
        };
        if best.is_none_or(|(held, _)| rank < held) {
            best = Some((rank, offset));
        }
    }
    let Some((_, offset)) = best else {
        return Vec::new();
    };
    let mut ranges = match u16_at(cmap, offset) {
        Some(12) => format12(cmap, offset),
        Some(4) => format4(cmap, offset),
        _ => Vec::new(),
    };
    ranges.sort_unstable();
    let mut merged: Vec<(u32, u32)> = Vec::with_capacity(ranges.len());
    for (start, end) in ranges {
        match merged.last_mut() {
            Some(last) if start <= last.1.saturating_add(1) => last.1 = last.1.max(end),
            _ => merged.push((start, end)),
        }
    }
    merged
}

fn format12(cmap: &[u8], offset: usize) -> Vec<(u32, u32)> {
    let groups = u32_at(cmap, offset + 12).unwrap_or(0) as usize;
    (0..groups)
        .map_while(|index| {
            let at = offset + 16 + 12 * index;
            let start = u32_at(cmap, at)?;
            let end = u32_at(cmap, at + 4)?;
            let glyph = u32_at(cmap, at + 8)?;
            Some((start, end, glyph))
        })
        .filter(|&(start, end, glyph)| start <= end && !(start == end && glyph == 0))
        .map(|(start, end, _)| (start, end.min(0x10_ffff)))
        .collect()
}

/// Format 4's segments, each code point checked for glyph 0 (missing), since a segment's range
/// is often wider than what it maps.
fn format4(cmap: &[u8], offset: usize) -> Vec<(u32, u32)> {
    let segments = u16_at(cmap, offset + 6).unwrap_or(0) as usize / 2;
    let ends = offset + 14;
    let starts = ends + 2 * segments + 2;
    let deltas = starts + 2 * segments;
    let range_offsets = deltas + 2 * segments;
    let mut ranges = Vec::new();
    for index in 0..segments {
        let (Some(end), Some(start), Some(delta), Some(range_offset)) = (
            u16_at(cmap, ends + 2 * index),
            u16_at(cmap, starts + 2 * index),
            u16_at(cmap, deltas + 2 * index),
            u16_at(cmap, range_offsets + 2 * index),
        ) else {
            break;
        };
        if start > end || start == 0xffff {
            continue;
        }
        let mut run: Option<(u32, u32)> = None;
        for code in start..=end {
            let glyph = if range_offset == 0 {
                code.wrapping_add(delta)
            } else {
                let at =
                    range_offsets + 2 * index + range_offset as usize + 2 * (code - start) as usize;
                match u16_at(cmap, at) {
                    Some(0) | None => 0,
                    Some(glyph) => glyph.wrapping_add(delta),
                }
            };
            if glyph != 0 {
                let code = code as u32;
                run = match run {
                    Some((first, last)) if last + 1 == code => Some((first, code)),
                    Some(done) => {
                        ranges.push(done);
                        Some((code, code))
                    }
                    None => Some((code, code)),
                };
            }
        }
        ranges.extend(run);
    }
    ranges
}

// WOFF2 ---------------------------------------------------------------------------------------

/// WOFF2's table of known tags: a table's index here stands for its tag in the directory.
const KNOWN_TAGS: [&[u8; 4]; 63] = [
    b"cmap", b"head", b"hhea", b"hmtx", b"maxp", b"name", b"OS/2", b"post", b"cvt ", b"fpgm",
    b"glyf", b"loca", b"prep", b"CFF ", b"VORG", b"EBDT", b"EBLC", b"gasp", b"hdmx", b"kern",
    b"LTSH", b"PCLT", b"VDMX", b"vhea", b"vmtx", b"BASE", b"GDEF", b"GPOS", b"GSUB", b"EBSC",
    b"JSTF", b"MATH", b"CBDT", b"CBLC", b"COLR", b"CPAL", b"SVG ", b"sbix", b"acnt", b"avar",
    b"bdat", b"bloc", b"bsln", b"cvar", b"fdsc", b"feat", b"fmtx", b"fvar", b"gvar", b"hsty",
    b"just", b"lcar", b"mort", b"morx", b"opbd", b"prop", b"trak", b"Zapf", b"Silf", b"Glat",
    b"Gloc", b"Feat", b"Sill",
];

fn round4(length: usize) -> usize {
    (length + 3) & !3
}

fn base128(value: usize) -> Vec<u8> {
    let mut bytes = Vec::new();
    let mut rest = value;
    loop {
        bytes.insert(0, (rest & 0x7f) as u8);
        rest >>= 7;
        if rest == 0 {
            break;
        }
    }
    let last = bytes.len() - 1;
    for byte in &mut bytes[..last] {
        *byte |= 0x80;
    }
    bytes
}

fn read_base128(bytes: &[u8], at: &mut usize) -> Option<usize> {
    let mut value: usize = 0;
    for _ in 0..5 {
        let byte = *bytes.get(*at)?;
        *at += 1;
        value = value.checked_mul(128)? | (byte & 0x7f) as usize;
        if byte & 0x80 == 0 {
            return Some(value);
        }
    }
    None
}

/// A WOFF2 file of `tables`, every one with the null transform: `glyf` and `loca` marked as
/// such (transform version 3), the others as they are (version 0).
pub fn write_woff2(flavor: u32, tables: &[Table]) -> Vec<u8> {
    let mut sorted: Vec<&Table> = tables.iter().collect();
    sorted.sort_by_key(|table| table.0);
    let mut directory = Vec::new();
    for (tag, bytes) in &sorted {
        let known = KNOWN_TAGS.iter().position(|each| *each == tag);
        let transform: u8 = if tag == b"glyf" || tag == b"loca" {
            0xc0
        } else {
            0
        };
        match known {
            Some(index) => directory.push(index as u8 | transform),
            None => {
                directory.push(63 | transform);
                directory.extend_from_slice(tag.as_slice());
            }
        }
        directory.extend(base128(bytes.len()));
    }
    let stream: Vec<u8> = sorted
        .iter()
        .flat_map(|(_, bytes)| bytes.iter().copied())
        .collect();
    let compressed = compress(&stream);
    let header = 48;
    let length = round4(header + directory.len() + compressed.len());
    let sfnt_size = 12
        + 16 * sorted.len()
        + sorted
            .iter()
            .map(|(_, bytes)| round4(bytes.len()))
            .sum::<usize>();
    let mut out = Vec::with_capacity(length);
    out.extend(WOFF2.to_be_bytes());
    out.extend(flavor.to_be_bytes());
    out.extend((length as u32).to_be_bytes());
    out.extend((sorted.len() as u16).to_be_bytes());
    out.extend(0u16.to_be_bytes());
    out.extend((sfnt_size as u32).to_be_bytes());
    out.extend((compressed.len() as u32).to_be_bytes());
    // The font's version, from its head table, as WOFF2 asks.
    let head = sorted.iter().find(|(tag, _)| tag == b"head");
    let version = head
        .and_then(|(_, head)| u32_at(head, 4))
        .unwrap_or(0x0001_0000);
    out.extend(version.to_be_bytes());
    // No metadata and no private data.
    out.extend([0u8; 20]);
    out.extend(directory);
    out.extend(compressed);
    out.resize(length, 0);
    out
}

fn compress(stream: &[u8]) -> Vec<u8> {
    let params = brotli::enc::BrotliEncoderParams {
        mode: brotli::enc::backward_references::BrotliEncoderMode::BROTLI_MODE_FONT,
        // The best compression: about a second and a half a megabyte. A very large font (Chinese,
        // Japanese) at 9, 13 times faster and 7% bigger.
        quality: if stream.len() > 2_000_000 { 9 } else { 11 },
        lgwin: 22,
        size_hint: stream.len(),
        ..Default::default()
    };
    let mut out = Vec::new();
    // Writing into memory doesn't fail.
    let _ = brotli::BrotliCompress(&mut Cursor::new(stream), &mut out, &params);
    out
}

/// A WOFF2 file's face: its names and letters from its untransformed tables, its bytes kept.
fn woff2_face(bytes: &[u8]) -> Result<Face, FontError> {
    let flavor = u32_at(bytes, 4).ok_or(FontError::NotAFont)?;
    if flavor == TTCF {
        return Err(FontError::Unsupported("WOFF2 font collections"));
    }
    let count = u16_at(bytes, 12).ok_or(FontError::NotAFont)? as usize;
    let compressed = u32_at(bytes, 20).ok_or(FontError::NotAFont)? as usize;
    let mut at = 48;
    let mut entries = Vec::with_capacity(count);
    for _ in 0..count {
        let flags = *bytes.get(at).ok_or(FontError::NotAFont)?;
        at += 1;
        let tag: [u8; 4] = if flags & 0x3f == 63 {
            let tag = bytes
                .get(at..at + 4)
                .and_then(|tag| tag.try_into().ok())
                .ok_or(FontError::NotAFont)?;
            at += 4;
            tag
        } else {
            *KNOWN_TAGS
                .get((flags & 0x3f) as usize)
                .ok_or(FontError::NotAFont)?
                .to_owned()
        };
        let original = read_base128(bytes, &mut at).ok_or(FontError::NotAFont)?;
        let version = flags >> 6;
        let transformed = if &tag == b"glyf" || &tag == b"loca" {
            version != 3
        } else {
            version != 0
        };
        let length = if transformed {
            read_base128(bytes, &mut at).ok_or(FontError::NotAFont)?
        } else {
            original
        };
        entries.push((tag, length, transformed));
    }
    let packed = bytes.get(at..at + compressed).ok_or(FontError::NotAFont)?;
    let mut stream = Vec::new();
    brotli::BrotliDecompress(&mut Cursor::new(packed), &mut stream)
        .map_err(|_| FontError::NotAFont)?;
    let mut tables = Vec::new();
    let mut offset = 0;
    for (tag, length, transformed) in entries {
        let table = stream
            .get(offset..offset + length)
            .ok_or(FontError::NotAFont)?;
        offset += length;
        // Names, style and letters are never in a transformed table.
        if !transformed {
            tables.push((tag, table.to_vec()));
        }
    }
    let info = describe(&tables)?;
    Ok(Face {
        data: FaceData::Woff2(bytes.to_vec()),
        ..info
    })
}

/// The tables of a WOFF2 file this module wrote, in its order: what a browser's decoder
/// rebuilds. None for one with a transformed table.
pub fn woff2_tables(bytes: &[u8]) -> Option<Vec<Table>> {
    let count = u16_at(bytes, 12)? as usize;
    let compressed = u32_at(bytes, 20)? as usize;
    let mut at = 48;
    let mut entries = Vec::new();
    for _ in 0..count {
        let flags = *bytes.get(at)?;
        at += 1;
        let tag: [u8; 4] = if flags & 0x3f == 63 {
            let tag = bytes.get(at..at + 4)?.try_into().ok()?;
            at += 4;
            tag
        } else {
            **KNOWN_TAGS.get((flags & 0x3f) as usize)?
        };
        let length = read_base128(bytes, &mut at)?;
        let version = flags >> 6;
        let null = if &tag == b"glyf" || &tag == b"loca" {
            version == 3
        } else {
            version == 0
        };
        if !null {
            return None;
        }
        entries.push((tag, length));
    }
    let mut stream = Vec::new();
    brotli::BrotliDecompress(
        &mut Cursor::new(bytes.get(at..at + compressed)?),
        &mut stream,
    )
    .ok()?;
    let mut offset = 0;
    entries
        .into_iter()
        .map(|(tag, length)| {
            let table = stream.get(offset..offset + length)?.to_vec();
            offset += length;
            Some((tag, table))
        })
        .collect()
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    /// A `name` table with Windows US English names.
    fn name_table(names: &[(u16, &str)]) -> Vec<u8> {
        let mut records = Vec::new();
        let mut strings = Vec::new();
        for (id, text) in names {
            let encoded: Vec<u8> = text.encode_utf16().flat_map(u16::to_be_bytes).collect();
            for value in [
                3u16,
                1,
                0x0409,
                *id,
                encoded.len() as u16,
                strings.len() as u16,
            ] {
                records.extend(value.to_be_bytes());
            }
            strings.extend(encoded);
        }
        let mut table = Vec::new();
        table.extend(0u16.to_be_bytes());
        table.extend((names.len() as u16).to_be_bytes());
        table.extend((6 + records.len() as u16).to_be_bytes());
        table.extend(records);
        table.extend(strings);
        table
    }

    /// A format 4 `cmap` with one segment per range, glyphs counted up from 1.
    fn cmap_table(ranges: &[(u16, u16)]) -> Vec<u8> {
        let mut segments: Vec<(u16, u16)> = ranges.to_vec();
        segments.push((0xffff, 0xffff));
        let count = segments.len() as u16;
        let mut sub = Vec::new();
        let length = 16 + 8 * segments.len();
        for value in [4u16, length as u16, 0, count * 2, 0, 0, 0] {
            sub.extend(value.to_be_bytes());
        }
        for (_, end) in &segments {
            sub.extend(end.to_be_bytes());
        }
        sub.extend(0u16.to_be_bytes());
        for (start, _) in &segments {
            sub.extend(start.to_be_bytes());
        }
        let mut glyph: u16 = 1;
        for (start, end) in &segments {
            let delta = if *start == 0xffff {
                1
            } else {
                glyph.wrapping_sub(*start)
            };
            sub.extend(delta.to_be_bytes());
            glyph = glyph.wrapping_add(end - start + 1);
        }
        for _ in &segments {
            sub.extend(0u16.to_be_bytes());
        }
        let mut table = Vec::new();
        for value in [0u16, 1, 3, 1] {
            table.extend(value.to_be_bytes());
        }
        table.extend(12u32.to_be_bytes());
        table.extend(sub);
        table
    }

    /// A small font with the given names, weight, italic and letters, and a `glyf` table.
    pub(crate) fn font(
        family: &str,
        style: &str,
        weight: u16,
        italic: bool,
        letters: &[(u16, u16)],
    ) -> Vec<u8> {
        let mut os2 = vec![0u8; 78];
        os2[4..6].copy_from_slice(&weight.to_be_bytes());
        os2[62..64].copy_from_slice(&(if italic { 1u16 } else { 0x40 }).to_be_bytes());
        let mut head = vec![0u8; 54];
        head[4..8].copy_from_slice(&0x0001_0000u32.to_be_bytes());
        let tables: Vec<Table> = vec![
            (*b"OS/2", os2),
            (*b"cmap", cmap_table(letters)),
            (*b"glyf", vec![7u8; 37]),
            (*b"head", head),
            (*b"loca", vec![0u8, 0, 0, 37]),
            (*b"name", name_table(&[(1, family), (2, style)])),
        ];
        sfnt(TRUETYPE, &tables)
    }

    pub(crate) fn sfnt(flavor: u32, tables: &[Table]) -> Vec<u8> {
        let mut out = Vec::new();
        out.extend(flavor.to_be_bytes());
        out.extend((tables.len() as u16).to_be_bytes());
        out.extend([0u8; 6]);
        let mut offset = 12 + 16 * tables.len();
        let mut body = Vec::new();
        for (tag, bytes) in tables {
            out.extend(tag);
            out.extend(0u32.to_be_bytes());
            out.extend((offset as u32).to_be_bytes());
            out.extend((bytes.len() as u32).to_be_bytes());
            body.extend(bytes);
            body.resize(round4(body.len()), 0);
            offset = 12 + 16 * tables.len() + body.len();
        }
        out.extend(body);
        out
    }

    #[test]
    fn reads_a_faces_family_style_weight_and_letters() {
        let bytes = font(
            "Brand Sans",
            "Bold Italic",
            700,
            true,
            &[(0x41, 0x5a), (0x627, 0x64a)],
        );
        let [face] = faces(&bytes).unwrap().try_into().unwrap();
        assert_eq!(face.family, "Brand Sans");
        assert_eq!(face.style, "Bold Italic");
        assert_eq!(
            (face.weight, face.italic, face.weight_range),
            (700, true, None)
        );
        assert_eq!(face.coverage, vec![(0x41, 0x5a), (0x627, 0x64a)]);
        assert!(face.has('Q') && face.has('ب') && !face.has('q'));
    }

    #[test]
    fn writes_woff2_with_every_table_unchanged() {
        let bytes = font("Brand Sans", "Regular", 400, false, &[(0x20, 0x7e)]);
        let [face] = faces(&bytes).unwrap().try_into().unwrap();
        let FaceData::Tables { tables, .. } = &face.data else {
            panic!("a TrueType face holds its tables");
        };
        let woff2 = face.woff2().unwrap();
        assert_eq!(&woff2[0..4], b"wOF2");
        assert_eq!(woff2.len() % 4, 0);
        assert_eq!(woff2_tables(&woff2).as_ref(), Some(tables));
        // glyf and loca carry the null transform, version 3.
        let directory = &woff2[48..];
        assert!(directory.contains(&(10 | 0xc0)) && directory.contains(&(11 | 0xc0)));
        // Read again, it is the same face, kept as it is.
        let [again] = faces(&woff2).unwrap().try_into().unwrap();
        assert_eq!((again.family.as_str(), again.weight), ("Brand Sans", 400));
        assert!(matches!(again.data, FaceData::Woff2(ref kept) if *kept == woff2));
    }

    #[test]
    fn reads_every_face_of_a_collection() {
        let regular = font("Brand Sans", "Regular", 400, false, &[(0x41, 0x5a)]);
        let bold = font("Brand Sans", "Bold", 700, false, &[(0x41, 0x5a)]);
        let mut ttc = Vec::new();
        ttc.extend(TTCF.to_be_bytes());
        ttc.extend(0x0001_0000u32.to_be_bytes());
        ttc.extend(2u32.to_be_bytes());
        let first = 20usize;
        let second = first + regular.len();
        ttc.extend((first as u32).to_be_bytes());
        ttc.extend((second as u32).to_be_bytes());
        // Each font's table offsets count from the file's start, as in a collection.
        for (font, start) in [(&regular, first), (&bold, second)] {
            let mut font = font.clone();
            let count = u16::from_be_bytes([font[4], font[5]]) as usize;
            for index in 0..count {
                let at = 12 + 16 * index + 8;
                let offset = u32::from_be_bytes(font[at..at + 4].try_into().unwrap());
                font[at..at + 4].copy_from_slice(&(offset + start as u32).to_be_bytes());
            }
            ttc.extend(font);
        }
        let read = faces(&ttc).unwrap();
        assert_eq!(
            read.iter()
                .map(|face| (face.style.as_str(), face.weight))
                .collect::<Vec<_>>(),
            [("Regular", 400), ("Bold", 700)]
        );
    }

    #[test]
    fn describes_a_file_from_its_names_style_and_letters_only() {
        let bytes = font("Brand Sans", "Bold", 700, false, &[(0x41, 0x5a)]);
        let [face] = describe_file(&mut Cursor::new(&bytes))
            .unwrap()
            .try_into()
            .unwrap();
        assert_eq!((face.family.as_str(), face.weight), ("Brand Sans", 700));
        assert!(face.has('A') && matches!(face.data, FaceData::Described));
        assert!(face.woff2().is_none());
        assert_eq!(
            describe_file(&mut Cursor::new(b"wOFF\0\0\0\0\0\0\0\0")).unwrap_err(),
            FontError::NeedsUnpacking
        );
    }

    #[test]
    fn says_what_it_cant_read() {
        assert_eq!(faces(b"not a font").unwrap_err(), FontError::NotAFont);
        assert_eq!(
            faces(b"wOFF\0\0\0\0").unwrap_err(),
            FontError::NeedsUnpacking
        );
        let mut collection = b"wOF2ttcf".to_vec();
        collection.resize(64, 0);
        assert_eq!(
            faces(&collection).unwrap_err(),
            FontError::Unsupported("WOFF2 font collections")
        );
    }

    #[test]
    fn reads_a_variable_fonts_weight_range() {
        let mut fvar = Vec::new();
        for value in [1u16, 0, 16, 2, 1, 20, 0, 0] {
            fvar.extend(value.to_be_bytes());
        }
        // One axis: wght from 100 to 900, default 400.
        fvar.extend(b"wght");
        for value in [100i32, 400, 900] {
            fvar.extend((value << 16).to_be_bytes());
        }
        fvar.extend([0u8; 4]);
        let tables: Vec<Table> = vec![
            (*b"fvar", fvar),
            (*b"name", name_table(&[(1, "Flex"), (2, "Regular")])),
        ];
        let [face] = faces(&sfnt(TRUETYPE, &tables)).unwrap().try_into().unwrap();
        assert_eq!(face.weight_range, Some((100, 900)));
    }

    #[test]
    fn a_narrow_face_is_a_family_of_its_own() {
        let named = |width: u16| {
            let mut os2 = vec![0u8; 78];
            os2[4..6].copy_from_slice(&400u16.to_be_bytes());
            os2[6..8].copy_from_slice(&width.to_be_bytes());
            let names = name_table(&[
                (1, "Brand Narrow"),
                (2, "Regular"),
                (16, "Brand"),
                (17, "Narrow"),
            ]);
            let tables: Vec<Table> = vec![(*b"OS/2", os2), (*b"name", names)];
            let [face] = faces(&sfnt(TRUETYPE, &tables)).unwrap().try_into().unwrap();
            (face.family, face.style)
        };
        assert_eq!(named(3), ("Brand Narrow".into(), "Regular".into()));
        // At normal width the typographic family and style are kept.
        assert_eq!(named(5), ("Brand".into(), "Narrow".into()));
    }

    /// Fonts installed on this computer, read and written as a course would: Windows only.
    #[test]
    #[cfg(windows)]
    fn reads_and_writes_windows_own_fonts() {
        let fonts = std::path::Path::new(&std::env::var("WINDIR").unwrap()).join("Fonts");
        for name in ["arial.ttf", "cambria.ttc"] {
            let Ok(bytes) = std::fs::read(fonts.join(name)) else {
                continue;
            };
            let read = faces(&bytes).unwrap();
            for face in &read {
                assert!(!face.family.is_empty(), "{name}");
                assert!(face.has('A'), "{name}: {}", face.family);
            }
            // Writing a face takes seconds in a test build: the first face of each file.
            let FaceData::Tables { tables, .. } = &read[0].data else {
                panic!("{name}");
            };
            assert_eq!(
                woff2_tables(&read[0].woff2().unwrap()).as_ref(),
                Some(tables),
                "{name}"
            );
        }
    }
}
