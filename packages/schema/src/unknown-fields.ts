/**
 * Fields Haoua doesn't know, kept when it saves a file it read (user, 24 Dec 2026, ADR 0061).
 * 0.8.9 saved client profiles without the brand fonts 0.8.10 had put in them, because it
 * wrote back only the fields it knew. A file Haoua reads and saves again (a client profile,
 * a list it keeps) is now saved as this version writes it, plus every field of the file as it
 * was read that this version doesn't know, in nested objects and list items too. A field this
 * version knows and left out stays out: that is a change the author made.
 */

/** What this version knows of a JSON value: an object's fields, or a list's items. */
export type Shape = ObjectShape | ListShape;

export interface ObjectShape {
  kind: 'object';
  /** Each known field, with what is known inside it, or null when nothing is. */
  fields: Readonly<Record<string, Shape | null>>;
}

export interface ListShape {
  kind: 'list';
  /** The field an item is known by, matching a saved item to the one read. */
  by: string;
  items: Shape;
}

/** An object whose `fields` are known. */
export const fields = (known: Record<string, Shape | null>): ObjectShape => ({
  kind: 'object',
  fields: known,
});

/** A list whose items are known by `by`. */
export const listOf = (by: string, items: Shape): ListShape => ({ kind: 'list', by, items });

function isPlain(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/**
 * `saved`, with the fields of `read` (the same file as it was read) that `shape` doesn't know.
 * Items of a list are matched by their `by` field; an item the author removed stays removed.
 */
export function keepUnknown<T>(read: unknown, saved: T, shape: Shape): T {
  if (shape.kind === 'list') {
    if (!Array.isArray(read) || !Array.isArray(saved)) return saved;
    return saved.map((item) => {
      const key = isPlain(item) ? item[shape.by] : undefined;
      const match =
        key === undefined
          ? undefined
          : read.find((each) => isPlain(each) && each[shape.by] === key);
      return match === undefined ? item : keepUnknown(match, item, shape.items);
    }) as T;
  }
  if (!isPlain(read) || !isPlain(saved)) return saved;
  const out: Record<string, unknown> = { ...saved };
  for (const [key, value] of Object.entries(read)) {
    if (!Object.hasOwn(shape.fields, key)) {
      if (!Object.hasOwn(out, key)) out[key] = value;
      continue;
    }
    const inner = shape.fields[key];
    if (inner && Object.hasOwn(out, key)) out[key] = keepUnknown(value, out[key], inner);
  }
  return out as T;
}
