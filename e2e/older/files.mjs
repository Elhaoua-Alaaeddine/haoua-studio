// The older-version test's own file access (pnpm test:older), loaded through Vite in Node so the
// e2e folder's TypeScript keeps Node's types out: a file a newer version wrote into a project.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, inflateRawSync } from 'node:zlib';

/** Writes `bytes` into the project's assets as 0.8.9 stores them, `<sha256>.<ext>`; its key. */
export function writeAsset(root, ext, bytes) {
  const key = `${createHash('sha256').update(bytes).digest('hex')}.${ext}`;
  writeFileSync(join(root, 'assets', key), bytes);
  return key;
}

/** The bytes of a project's asset, or null when it is gone. */
export function readAsset(root, key) {
  const path = join(root, 'assets', key);
  return existsSync(path) ? [...readFileSync(path)] : null;
}

/** A file of this repository, such as a font Haoua ships, standing in for one of the author's. */
export function repoFile(path) {
  return [...readFileSync(path)];
}

/**
 * A client profile's `.haouakit` as 0.8.10 saves one (crates/store/src/kit.rs): a zip of
 * `kit.json` and `entries` (its fonts under `fonts/`), written into `folder`; its path.
 */
export function writeKit(folder, fileName, kit, entries) {
  mkdirSync(folder, { recursive: true });
  const files = [
    ['kit.json', Buffer.from(JSON.stringify({ ...kit, logos: {} }, null, 2))],
    ...Object.entries(entries).map(([name, bytes]) => [name, Buffer.from(bytes)]),
  ];
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, bytes] of files) {
    const nameBytes = Buffer.from(name);
    const crc = crc32(bytes);
    const header = (signature, size) => {
      const buffer = Buffer.alloc(size);
      buffer.writeUInt32LE(signature, 0);
      return buffer;
    };
    const local = header(0x04034b50, 30);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x21, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(bytes.length, 18);
    local.writeUInt32LE(bytes.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const central = header(0x02014b50, 46);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0x21, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(bytes.length, 20);
    central.writeUInt32LE(bytes.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, bytes);
    centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + bytes.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  const path = join(folder, `${fileName}.haouakit`);
  writeFileSync(path, Buffer.concat([...locals, directory, end]));
  return path;
}

/** The entries of a `.haouakit` (a zip, stored or deflated), each as bytes, by name. */
export function readKit(path) {
  const zip = readFileSync(path);
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = zip.readUInt16LE(end + 10);
  let at = zip.readUInt32LE(end + 16);
  const entries = {};
  for (let index = 0; index < count; index++) {
    const method = zip.readUInt16LE(at + 10);
    const size = zip.readUInt32LE(at + 20);
    const nameLength = zip.readUInt16LE(at + 28);
    const extra = zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
    const local = zip.readUInt32LE(at + 42);
    const name = zip.subarray(at + 46, at + 46 + nameLength).toString('utf8');
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const data = zip.subarray(start, start + size);
    entries[name] = [...(method === 8 ? inflateRawSync(data) : data)];
    at += 46 + nameLength + extra;
  }
  return entries;
}

/** The `.haouakit` files in `folder`, by name. */
export function kitsIn(folder) {
  return existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith('.haouakit')) : [];
}

/** The release under test (playwright.older.config.ts), such as "0.8.10". */
export function olderVersion() {
  return process.env.HAOUA_OLDER_VERSION ?? '';
}
