import type { FontFile } from '@haoua/course-format';
import { type Coverage, cmapTable, coverageOf } from '@haoua/schema';
import { useEffect, useState } from 'react';

/**
 * Added languages (ADR 0053): which letters an author's font file can show, read from its
 * character map in the window itself: a WOFF's tables unpacked with the browser's zlib, a
 * WOFF2's with its Brotli where it has one. Null when the file can't be read.
 */
async function unpack(format: string, bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream(format as CompressionFormat));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** zlib's unpacking, as a WOFF file's tables need it (stage AQ). */
export function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  return unpack('deflate', bytes);
}

export async function fontFileCoverage(url: string): Promise<Coverage | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    const cmap = await cmapTable(bytes, {
      inflate: (packed) => unpack('deflate', packed),
      brotli: (packed) => unpack('brotli', packed),
    });
    return cmap ? coverageOf(cmap) : null;
  } catch {
    return null;
  }
}

/**
 * The letters each of the course's font files can show, by family, once read: null until then,
 * so the check waits rather than calling every letter missing.
 */
export function useFontFileCoverage(
  files: Readonly<Record<string, FontFile>> | undefined,
  assetUrl: (key: string) => string,
  active: boolean,
): Map<string, Coverage | null> | null {
  const list = Object.values(files ?? {});
  const key = list.map((file) => `${file.family}:${file.asset}`).join('|');
  const [read, setRead] = useState<{ key: string; coverage: Map<string, Coverage | null> } | null>(
    null,
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for the files
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    void Promise.all(
      list.map(
        async (file) => [file.family, await fontFileCoverage(assetUrl(file.asset))] as const,
      ),
    ).then((pairs) => {
      if (!cancelled) setRead({ key, coverage: new Map(pairs) });
    });
    return () => {
      cancelled = true;
    };
  }, [key, active, assetUrl]);
  if (list.length === 0) return new Map();
  return read?.key === key ? read.coverage : null;
}
