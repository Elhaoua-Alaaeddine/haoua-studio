// Reads named files out of a zip in memory, with Node's own zlib (stage AP, ADR 0054). Nothing is
// ever written to disk from a zip's own paths: some Noto releases name their licence `../OFL.txt`.
import { inflateRawSync } from 'node:zlib';

/** The zip's entries by name: each read on demand, stored or deflated. */
export function zipEntries(zip) {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  // The end of central directory record: within the last 64 KiB and 22 bytes.
  let end = -1;
  for (let at = zip.byteLength - 22; at >= Math.max(0, zip.byteLength - 65_557); at--) {
    if (view.getUint32(at, true) === 0x06054b50) {
      end = at;
      break;
    }
  }
  if (end < 0) throw new Error('Not a zip file.');
  const count = view.getUint16(end + 10, true);
  const start = view.getUint32(end + 16, true);
  if (count === 0xffff || start === 0xffffffff) throw new Error('ZIP64 files are not read.');
  const entries = new Map();
  let at = start;
  for (let index = 0; index < count; index++) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('A damaged zip directory.');
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + nameLength));
    entries.set(name, () => {
      if (view.getUint32(local, true) !== 0x04034b50) throw new Error(`${name}: damaged.`);
      const data = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const bytes = zip.subarray(data, data + size);
      if (method === 0) return new Uint8Array(bytes);
      if (method === 8) return new Uint8Array(inflateRawSync(bytes));
      throw new Error(`${name}: compression method ${method} is not read.`);
    });
    at += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}
