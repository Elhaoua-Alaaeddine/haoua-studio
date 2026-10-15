import { t } from '../i18n';
import type { ProjectContents } from './backend';

/**
 * Decodes the binary reply of the `read_project` command: the snapshot count, then each
 * snapshot as a little-endian u32 length and its bytes; the same for updates; then the notes
 * as UTF-8 JSON. One binary reply avoids encoding every byte as a JSON number.
 */
export function decodeProjectContents(buffer: ArrayBuffer): ProjectContents {
  const view = new DataView(buffer);
  let offset = 0;
  const readU32 = () => {
    if (offset + 4 > buffer.byteLength) throw new Error(t('project.dataCutShort'));
    const value = view.getUint32(offset, true);
    offset += 4;
    return value;
  };
  const readList = () => {
    const items: Uint8Array[] = [];
    for (let count = readU32(); count > 0; count--) {
      const length = readU32();
      if (offset + length > buffer.byteLength) throw new Error(t('project.dataCutShort'));
      items.push(new Uint8Array(buffer.slice(offset, offset + length)));
      offset += length;
    }
    return items;
  };
  const snapshots = readList();
  const updates = readList();
  const notes = JSON.parse(new TextDecoder().decode(buffer.slice(offset)) || '[]') as string[];
  return { snapshots, updates, notes };
}

/** The encoder, mirrored from the Rust side; used by tests. */
export function encodeProjectContents(contents: ProjectContents): ArrayBuffer {
  const notes = new TextEncoder().encode(JSON.stringify(contents.notes));
  const lists = [contents.snapshots, contents.updates];
  const size =
    lists.reduce((sum, list) => sum + 4 + list.reduce((s, item) => s + 4 + item.length, 0), 0) +
    notes.length;
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  let offset = 0;
  for (const list of lists) {
    view.setUint32(offset, list.length, true);
    offset += 4;
    for (const item of list) {
      view.setUint32(offset, item.length, true);
      bytes.set(item, offset + 4);
      offset += 4 + item.length;
    }
  }
  bytes.set(notes, offset);
  return bytes.buffer;
}
