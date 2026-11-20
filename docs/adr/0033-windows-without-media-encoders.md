# 0033. Windows without its media encoders

Date: 2026-11-19
Status: Decided (user, 20 Nov 2026: recordings that went in unconverted are marked, warned about before publishing, and converted when the project is opened on a PC that has the encoders)

## Context

Haoua's FFmpeg build encodes H.264 and AAC with Windows' own Media Foundation encoders (ADR 0031). Windows N editions, sold in Europe and Korea, leave these encoders out until the Media Feature Pack is installed. FFmpeg 9 loads Media Foundation only when it encodes, so on those editions `ffmpeg.exe` and `ffprobe.exe` start, but every conversion fails with a message no author could act on.

For release 0.2.0 the user asked (19 Nov) that the app say what to install and keep everything else working.

## Decision

- **Checking first.** Before a conversion, the app looks for Media Foundation's files in Windows' system folder: `mfplat.dll`, `mfh264enc.dll` and `mfAACEnc.dll`, matched without regard to case (`crates/media`, `missing_encoders`).
- **When they are missing:**
  - **Video:**
    - an MP4 that browsers play needs nothing and goes in as usual;
    - any other video is refused with what to install: Settings › System › Optional features, the Media Feature Pack, then a restart.
  - **Recordings and music:**
    - WAV, MP3 and M4A, which every browser plays, go in as they came, without the course's bitrate or even loudness;
    - the author is told why and what to install. Import recordings says it in its report, and Course settings says it as a notice.
    - Refusing them would have left the author unable to build a course with sound at all.
  - **Everything else** (editing, preview, publishing) doesn't use the encoders and is unaffected.
- **Tests:**
  - the app's own Rust tests fake a system folder without the encoders;
  - the editor's browser tests switch the in-memory platform's stand-in to "encoders missing".

### Added on 20 Nov (the user)

- **Marked.** A recording or music track that went in as it came is marked in the project (`unconverted` on its asset).
- **Warned.** The check before publishing warns about each one: its size and that its loudness isn't evened out.
- **Converted later.** When the project is opened on a PC that has Windows' media encoders, Haoua converts the marked files in the background, with the progress panel and Cancel, and replaces them in place. The mark goes with the conversion.

## Consequences

- A course built on Windows N before the Media Feature Pack is installed can carry larger, uneven sound. The notices tell the author to import those files again after installing it.
- No Windows N PC has been tried yet. That check is in "Before team rollout".
