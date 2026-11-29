import * as Y from 'yjs';

/** An entity (slide, layer, object, trigger, …) is a Y.Map of its fields. */
export type YEntity = Y.Map<unknown>;

/**
 * The top-level types of a course document. Top-level types are identified by name, so two
 * devices that both touch `slides` before syncing still end up with one shared map.
 */
export interface CourseRoots {
  meta: YEntity;
  settings: YEntity;
  assets: Y.Map<unknown>;
  variables: Y.Map<YEntity>;
  variableOrder: Y.Array<string>;
  slides: Y.Map<YEntity>;
  slideOrder: Y.Array<string>;
  /** Every slide's script segments, by ID; each names its slide (stage K). */
  segments: Y.Map<YEntity>;
  /** One order for the whole course; a slide's script is its segments in this order. */
  segmentOrder: Y.Array<string>;
  /** Company details, by ID (stage J2). */
  details: Y.Map<YEntity>;
  detailOrder: Y.Array<string>;
  /** Voiceover clips, by ID; each names its slide and layer (stage N). */
  clips: Y.Map<YEntity>;
  /** The course background's objects and their order (stage Q). */
  backgroundObjects: Y.Map<YEntity>;
  backgroundOrder: Y.Array<string>;
  /**
   * Phase 5 (ADR 0041): question banks, by ID, each with its title and its slides' order. Bank
   * slides are in `slides`, with a `bankId`, and never in `slideOrder`.
   */
  banks: Y.Map<YEntity>;
  bankOrder: Y.Array<string>;
}

export function getRoots(doc: Y.Doc): CourseRoots {
  return {
    meta: doc.getMap('meta'),
    settings: doc.getMap('settings'),
    assets: doc.getMap('assets'),
    variables: doc.getMap('variables'),
    variableOrder: doc.getArray('variableOrder'),
    slides: doc.getMap('slides'),
    slideOrder: doc.getArray('slideOrder'),
    segments: doc.getMap('segments'),
    segmentOrder: doc.getArray('segmentOrder'),
    details: doc.getMap('details'),
    detailOrder: doc.getArray('detailOrder'),
    clips: doc.getMap('clips'),
    backgroundObjects: doc.getMap('backgroundObjects'),
    backgroundOrder: doc.getArray('backgroundOrder'),
    banks: doc.getMap('banks'),
    bankOrder: doc.getArray('bankOrder'),
  };
}

// Field readers that tolerate missing or malformed values, so a partial merge never crashes
// the editor or the export.

export function getString(entity: YEntity, key: string, fallback = ''): string {
  const value = entity.get(key);
  return typeof value === 'string' ? value : fallback;
}

export function getNumber(entity: YEntity, key: string, fallback: number): number {
  const value = entity.get(key);
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function getBoolean(entity: YEntity, key: string, fallback: boolean): boolean {
  const value = entity.get(key);
  return typeof value === 'boolean' ? value : fallback;
}

/**
 * Reads like an entity without being one in the document: the course background, whose parts
 * are top-level types (stage Q). Only `get` is used on it.
 */
export class EntityView {
  constructor(private readonly fields: ReadonlyMap<string, unknown>) {}
  get(key: string): unknown {
    return this.fields.get(key);
  }
}

export function getEntity(entity: YEntity, key: string): YEntity | undefined {
  const value = entity.get(key);
  return value instanceof Y.Map || value instanceof EntityView ? (value as YEntity) : undefined;
}

export function getArray<T>(entity: YEntity, key: string): Y.Array<T> | undefined {
  const value = entity.get(key);
  return value instanceof Y.Array ? (value as Y.Array<T>) : undefined;
}

/** For writes: a missing child type means the document is damaged, so say which part. */
export function requireEntity(entity: YEntity, key: string, what: string): YEntity {
  const value = getEntity(entity, key);
  if (!value) throw new Error(`The course file is missing the ${what}.`);
  return value;
}

export function requireArray<T>(entity: YEntity, key: string, what: string): Y.Array<T> {
  const value = getArray<T>(entity, key);
  if (!value) throw new Error(`The course file is missing the ${what}.`);
  return value;
}
