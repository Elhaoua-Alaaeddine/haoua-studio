#!/bin/bash
# Builds Haoua's FFmpeg (stage Z, ADR 0031) from its source release: FFmpeg's own code only,
# LGPL 2.1 or later, with Windows' Media Foundation encoders and only the formats Haoua needs.
#
# Runs in MSYS2's bash with the MSVC environment set up (cl, link and the Windows SDK on PATH):
# .github/workflows/ffmpeg.yml does that on CI's Windows machines. MSYS2's make, nasm and diffutils
# are build tools only; nothing of theirs ends up in the binaries. The configure line is read from
# scripts/ffmpeg/ffmpeg.json, so it is recorded in one place.
#
#   scripts/ffmpeg/build.sh <source tarball> <output folder>
set -euo pipefail

source_tarball=$(realpath "$1")
out=$(realpath -m "$2")
here=$(dirname "$(realpath "$0")")
pin="$here/ffmpeg.json"

# MSYS2's own link.exe (coreutils) would shadow MSVC's linker: MSVC's tools come first.
msvc_bin=$(dirname "$(cygpath -u "$(command -v cl.exe)")")
export PATH="$msvc_bin:$PATH"
echo "Compiler: $(command -v cl.exe), linker: $(command -v link.exe)"

work=$(mktemp -d)
tar -xJf "$source_tarball" -C "$work"
cd "$work"/ffmpeg-*

# The configure flags, one per line, from the pin file (no JSON tool needed: plain strings).
mapfile -t flags < <(sed -n '/"configure": \[/,/\]/p' "$pin" | grep -o '"--[^"]*"' | tr -d '"')
echo "configure ${flags[*]}"
./configure "${flags[@]}"
make -j"$(nproc)"

mkdir -p "$out"
cp ffmpeg.exe ffprobe.exe COPYING.LGPLv2.1 "$out/"
cp "$source_tarball" "$out/"
cp "$here/build.sh" "$here/ffmpeg.json" "$out/"
{
  echo "Haoua's FFmpeg build"
  echo "FFmpeg $(cat VERSION 2>/dev/null || cat RELEASE)"
  echo "Built $(date -u +%Y-%m-%dT%H:%M:%SZ) on $(uname -s)"
  echo "Compiler: $( (cl.exe 2>&1 || true) | head -1)"
  echo "Configure: ${flags[*]}"
  echo "Source: $(basename "$source_tarball"), sha256 $(sha256sum "$source_tarball" | cut -d' ' -f1)"
} >"$out/BUILD.txt"
(cd "$out" && sha256sum ffmpeg.exe ffprobe.exe COPYING.LGPLv2.1 BUILD.txt build.sh ffmpeg.json "$(basename "$source_tarball")" >SHA256SUMS)
cat "$out/BUILD.txt" "$out/SHA256SUMS"
