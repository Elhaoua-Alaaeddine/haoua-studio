import type * as Y from 'yjs';

/**
 * The visible order of a collection. Order is a Y.Array of IDs next to a Y.Map of entities,
 * and concurrent edits can leave it imperfect: two devices moving the same slide leave two
 * entries, a move racing a delete leaves a stale one, a lost insert leaves none. Reading
 * repairs all three the same way on every device: unknown IDs are skipped, the first
 * occurrence wins, and entities missing from the order follow at the end, sorted by ID.
 */
export function orderedIds<T>(order: Y.Array<string>, entities: Y.Map<T>): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const id of order.toArray()) {
    if (entities.has(id) && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  const missing = [...entities.keys()].filter((id) => !seen.has(id)).sort();
  return [...ids, ...missing];
}

/** Deletes every occurrence of `id`. */
export function removeId(order: Y.Array<string>, id: string): void {
  const entries = order.toArray();
  for (let index = entries.length - 1; index >= 0; index--) {
    if (entries[index] === id) order.delete(index, 1);
  }
}

/** Moves `id` so it shows at `toIndex` of the visible order, touching as few entries as possible. */
export function moveId<T>(
  order: Y.Array<string>,
  entities: Y.Map<T>,
  id: string,
  toIndex: number,
): void {
  removeId(order, id);
  const visible = orderedIds(order, entities).filter((other) => other !== id);
  const target = Math.max(0, Math.min(Math.trunc(toIndex), visible.length));
  const anchor = visible[target];
  const anchorIndex = anchor === undefined ? -1 : order.toArray().indexOf(anchor);
  if (anchorIndex === -1) order.push([id]);
  else order.insert(anchorIndex, [id]);
}
