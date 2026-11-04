import * as Y from 'yjs';
import { isEntityId } from './ids';

/**
 * Every entity ID inside a subtree (a slide, a layer, an object): the `id` of each Y.Map
 * entity in it, its own included. Course-level IDs it only refers to (other slides,
 * variables) are not collected, so copies keep pointing at them.
 */
export function collectEntityIds(value: unknown, into: string[] = []): string[] {
  if (value instanceof Y.Map) {
    const id = value.get('id');
    if (isEntityId(id)) into.push(id);
    for (const child of value.values()) collectEntityIds(child, into);
  } else if (value instanceof Y.Array) {
    for (const child of value.toArray()) collectEntityIds(child, into);
  }
  return into;
}

/**
 * A copy of a Yjs subtree with each ID in `ids` replaced by its new ID: keys of ID-keyed
 * maps, entries of order arrays, and IDs inside plain values such as a trigger's target or
 * a question's feedback layers. Rich text is copied as it is. The copy is not yet part of
 * any document; insert it to use it.
 */
export function cloneWithIds(value: unknown, ids: ReadonlyMap<string, string>): unknown {
  // Rich text: its words as they are, and the IDs in its attributes too, such as a variable
  // or company detail it shows (stage W: they can change when pasted into another course).
  if (value instanceof Y.XmlText) return value.clone();
  if (value instanceof Y.XmlElement) {
    const copy = new Y.XmlElement(value.nodeName);
    for (const [key, attribute] of Object.entries(value.getAttributes())) {
      copy.setAttribute(
        key,
        typeof attribute === 'string' ? (ids.get(attribute) ?? attribute) : attribute,
      );
    }
    copy.insert(
      0,
      value.toArray().map((child) => cloneWithIds(child, ids) as Y.XmlElement),
    );
    return copy;
  }
  if (value instanceof Y.XmlFragment) {
    const copy = new Y.XmlFragment();
    copy.insert(
      0,
      value.toArray().map((child) => cloneWithIds(child, ids) as Y.XmlElement),
    );
    return copy;
  }
  if (value instanceof Y.Map) {
    const copy = new Y.Map<unknown>();
    for (const [key, child] of value.entries()) {
      copy.set(ids.get(key) ?? key, cloneWithIds(child, ids));
    }
    return copy;
  }
  if (value instanceof Y.Array) {
    const copy = new Y.Array<unknown>();
    copy.push(value.toArray().map((child) => cloneWithIds(child, ids)));
    return copy;
  }
  if (typeof value === 'string') return ids.get(value) ?? value;
  if (Array.isArray(value)) return value.map((child) => cloneWithIds(child, ids));
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [ids.get(key) ?? key, cloneWithIds(child, ids)]),
    );
  }
  return value;
}
