# 0031. Our own FFmpeg build, converting video and sound as they come in

Date: 2026-11-15
Status: Decided (user, 19 Nov 2026: AAC in M4A approved for recordings and music, no LAME; recording import keeps accepting the studio's MP3, WAV and M4A, matched by name whatever the extension)

## Context

Three of our five courses use video, and their sources aren't all MP4. Recordings come from the voice studio as WAV or MP3 at whatever bitrate and loudness the session produced; our courses publish sound at 48 kbit/s. Stage Y added video for MP4 files only and left conversion to this stage.

The user approved FFmpeg as an LGPL sidecar (10 Nov): a separate, unmodified program the app runs, never linked into it, with its licence and source location in the notices. On 15 Nov they decided the rest:

1. **Our own minimal build:** FFmpeg's code only, LGPL 2.1, Windows' Media Foundation encoders, and only the formats we need. It is built on CI's Windows machines with MSVC. MSYS2's make, nasm and diffutils are approved as build-only tools that never ship. Each build, with its exact source, is kept as a release file in our repo, fetched by checksum, and the source goes next to each installer.
2. **AAC:** Windows' own encoder (`aac_mf`), so Haoua ships no AAC or H.264 encoder.
3. **Running it:** only the binaries of our own build, verified against their recorded checksums; never a third-party download.
4. **Decoders:** only what common source formats need, H.264 and AAC in MP4 and MOV first. HEVC, VC-1 and others are opt-in, added only once the video team says they use them. Decoding patents need legal advice before Haoua is sold.

The prebuilt LGPL build we looked at first (BtbN, FFmpeg 9.0) was LGPL v3 and bundled about 60 other libraries, several under licences outside the approved list. That is why we build our own.

## Decision

### The build

- **Source:** FFmpeg 9.0.2's release tarball. It is pinned in `scripts/ffmpeg/ffmpeg.json` by SHA-256, and its signature checks against FFmpeg's release signing key (FCF9 86EA 15E6 E293 A564 4F10 B432 2F04 D676 58D8).
- **Configuration** (recorded once, in the pin):
  - `--disable-everything --disable-autodetect`, so nothing comes in unasked;
  - no `--enable-gpl`, `--enable-nonfree` or `--enable-version3`, which makes the build LGPL 2.1 or later;
  - Windows' Media Foundation (`--enable-mediafoundation`), and `--enable-d3d11va`, without which FFmpeg 9.0's Media Foundation encoder doesn't compile (it is FFmpeg's own code over a Windows API);
  - Win32 threads; no network, devices, documentation or ffplay.
- **Components:**
  - **Containers read:** MP4/MOV, MP3, WAV, AAC, AVI, ASF (WMV) and Matroska.
  - **Decoders:** H.264, AAC, MP3 and PCM. The AVI, WMV and Matroska containers are read so a file's codec can be named when it can't be decoded.
  - **Encoders:** Windows' own H.264, AAC and MP3 (`h264_mf`, `aac_mf`, `mp3_mf`), plus plain PCM (`pcm_s16le`), which only the loudness-measuring pass uses and which writes no file. The MP3 encoder is in the build but unused: tried on 15 Nov, it makes nothing under 96 kbit/s, and nothing in mono under 128.
  - **Filters:** loudness normalisation, resampling, scaling and format conversion.
- **No third-party library** is in the build. The binaries link only Windows' own system libraries. `ffmpeg.exe` is 5.5 MB and `ffprobe.exe` 5.3 MB, against about 95 MB for the prebuilt build.
- **Built** by `.github/workflows/ffmpeg.yml`, started by hand. It runs `scripts/ffmpeg/build.sh` in MSYS2's bash with MSVC on PATH, and keeps everything as files of a release in our repo, for example `ffmpeg-9.0.2-haoua2`:
  - the binaries;
  - the source tarball;
  - the build script and its record (`BUILD.txt`: version, compiler, configure line, source checksum);
  - the LGPL text;
  - `SHA256SUMS`.

### Running only our build

- **Recorded checksums:** each file's SHA-256 is in the pin. `scripts/fetch-ffmpeg.mjs` downloads the release's files and deletes any that doesn't match. The app has the checksums compiled in (`crates/media`), and checks `ffmpeg.exe` and `ffprobe.exe` before running them (once per run of the app). A mismatch or a missing file is refused in words, telling the author to reinstall.
- **Where the binaries are:** debug builds run `vendor/ffmpeg` (fetched, not committed); the installer carries them under `ffmpeg/` beside the app.
- **On CI** the Rust job fetches the build and runs its tests with `HAOUA_REQUIRE_FFMPEG`, so they can't skip.

### What is converted, and how

- **Video:**
  - An MP4 or M4V with H.264 video, AAC sound or none, and Full HD or less is copied in as it is.
  - Anything else the build can read is converted to MP4 (`+faststart`): H.264 from Windows' software encoder, at about 0.1 bits a pixel (5 Mbit/s for Full HD, at least 1); larger video scaled to Full HD; AAC at 128 kbit/s stereo, the lowest Windows' AAC encoder takes. Software rather than a graphics card's encoder, so every PC gives the same result.
  - A file in a format the build can't decode is refused with the format's name and what to do: "Its video is in HEVC (H.265), which Haoua Studio can't read yet. Export it … as an MP4 with H.264 video and AAC sound…".
- **Sound (recordings and music):**
  - Converted to AAC in an M4A file by Windows' encoder at the course's bitrate: 48 kbit/s by default, as our courses publish, chosen in Course settings › Music and seekbar from 32 to 128. Every browser our learners use plays M4A.
  - Recordings are mono; music is stereo at twice the bitrate.
  - Not MP3, as Storyline publishes: Windows' MP3 encoder can't go under 96 kbit/s, and an MP3 encoder of our own (LAME) would be a library the user hasn't approved.
  - Files already in the course stay as they are.
- **Loudness**, evened out across recordings (on by default, a setting beside the bitrate): EBU R128 in two passes. The first measures, and the second brings the file to -16 LUFS integrated with true peaks under -1.5 dBTP in one linear step, so speech isn't pumped. Silence is left as it is.
- **Progress and Cancel:**
  - FFmpeg reports its position (`-progress`), and the app sends it to the editor as a fraction. With loudness on, measuring is the first half.
  - The editor shows each conversion with its file's name, a progress bar and Cancel, at the bottom of the window. When a modal dialog started it (Import recordings, Course settings), it shows inside that dialog, since nothing outside can be reached there.
  - Cancel stops FFmpeg at once and removes its output. A cancelled recording import places the recordings converted by then and says so.

### Publishing

Project files stream into the zip from disk instead of being held in memory: a 500 MB package took 6 MB of memory instead of 506 MB. MP4, M4A and MP3 are stored, not deflated again.

### Licensing and patents

- **FFmpeg's licence.** The build is LGPL 2.1 or later and runs as a separate program, unmodified, never linked in. LGPL 2.1 §6 asks for the library's complete source to go with the binaries or be offered. `scripts/release.mjs` puts the exact source tarball, the build script and the build record in a folder next to each installer, so they are distributed from the same place as the program (§6(d)). The release in our repo keeps them too. THIRD-PARTY-NOTICES.txt names the version, the configure line, where the source is and the LGPL text; a test checks it.
- **Encoders.** H.264 and AAC are encoded by Windows' own Media Foundation encoders. They are part of Windows, which Microsoft licenses for the patents involved, so Haoua ships no encoder of its own for either.
- **Decoders: not cleared.** FFmpeg's own decoders read the imported files. H.264 and AAC are patent-pool technologies (Via LA's AVC/H.264 and AAC pools still list them), and so are HEVC and VC-1, which is why those stay out until needed. Whether Haoua needs a licence for decoding depends on how it is distributed. Today it is an internal tool, unsold. **That needs legal advice before Haoua is sold or given outside the company.** Windows N editions, which lack Media Foundation's codecs unless the Media Feature Pack is installed, can't convert at all.

## Consequences

- Video from our courses' sources in MOV, AVI and WMV-with-H.264 can be added directly; HEVC (phones) and VC-1 (old WMV) can't until the video team asks and the user agrees to the decoder.
- Recordings and music come in at one bitrate and one loudness, whichever studio session they came from.
- **A new FFmpeg version** means changing the pin, running the workflow, and recording the new checksums. Nothing else changes.
- **Test doubles.** The editor's browser tests use the in-memory platform's stand-in for FFmpeg (progress, Cancel and naming). The real conversion is tested in `crates/media` against the real build, and in the real app (`e2e/app/media.spec.ts`).
- The installer grows by about 11 MB.
