import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  type Migration,
  migrateDoc,
  NotACourseError,
  readSchemaVersion,
  SchemaTooNewError,
} from './migrations';
import { MIGRATION_ORIGIN } from './origins';
import { getEntity, getRoots, getString, type YEntity } from './roots';
import { newTestCourse } from './test-utils';
import { SCHEMA_VERSION } from './version';

/**
 * Test-only migration to a hypothetical version 16: every object gets `locked: false`.
 * It shows the pattern real migrations follow: walk entities, set keys, converge.
 */
const ADD_LOCKED: Migration = {
  to: SCHEMA_VERSION + 1,
  description: 'Objects can be locked',
  migrate(doc) {
    for (const slide of getRoots(doc).slides.values()) {
      const layers = [getEntity(slide, 'base'), ...(getEntity(slide, 'layers')?.values() ?? [])];
      for (const layer of layers) {
        for (const object of getEntity(layer as YEntity, 'objects')?.values() ?? []) {
          if (!(object as YEntity).has('locked')) (object as YEntity).set('locked', false);
        }
      }
    }
  },
};

function courseWithObject() {
  const { doc, course } = newTestCourse();
  const slideId = course.addSlide();
  const layerId = course.baseLayerId(slideId);
  const objectId = course.addObject(slideId, layerId, {
    type: 'text',
    name: 'Title',
    rect: { x: 0, y: 0, width: 100, height: 40 },
  });
  return { doc, object: () => course.object(slideId, layerId, objectId) };
}

describe('migrateDoc', () => {
  it('runs the migrations a course needs and records the new version', () => {
    const { doc, object } = courseWithObject();
    const result = migrateDoc(doc, { migrations: [ADD_LOCKED], target: SCHEMA_VERSION + 1 });
    expect(result).toEqual({
      from: SCHEMA_VERSION,
      to: SCHEMA_VERSION + 1,
      applied: ['Objects can be locked'],
    });
    expect(readSchemaVersion(doc)).toBe(SCHEMA_VERSION + 1);
    expect(object().get('locked')).toBe(false);
  });

  it('does nothing for a current course', () => {
    const { doc } = courseWithObject();
    const before = Y.encodeStateVector(doc);
    expect(migrateDoc(doc)).toEqual({ from: SCHEMA_VERSION, to: SCHEMA_VERSION, applied: [] });
    expect(Y.encodeStateVector(doc)).toEqual(before);
  });

  it('runs as a migration, not as a local edit', () => {
    const { doc } = courseWithObject();
    const origins: unknown[] = [];
    doc.on('afterTransaction', (transaction) => origins.push(transaction.origin));
    migrateDoc(doc, { migrations: [ADD_LOCKED], target: SCHEMA_VERSION + 1 });
    expect(origins).toEqual([MIGRATION_ORIGIN]);
  });

  it('refuses a course saved by a newer version, in plain language', () => {
    const { doc } = courseWithObject();
    getRoots(doc).meta.set('schemaVersion', SCHEMA_VERSION + 1);
    expect(() => migrateDoc(doc)).toThrow(SchemaTooNewError);
    expect(() => migrateDoc(doc)).toThrow(/Update Haoua Studio to open it/);
  });

  it('refuses a document that is not a course', () => {
    expect(() => migrateDoc(new Y.Doc())).toThrow(NotACourseError);
  });

  it('stops when a step in the chain is missing', () => {
    const { doc } = courseWithObject();
    expect(() => migrateDoc(doc, { migrations: [], target: SCHEMA_VERSION + 1 })).toThrow(
      new RegExp(`no migration to schema version ${SCHEMA_VERSION + 1}`),
    );
    expect(readSchemaVersion(doc)).toBe(SCHEMA_VERSION);
  });

  it('converges when two devices migrate the same course before syncing', () => {
    const { doc: first } = courseWithObject();
    const second = new Y.Doc();
    Y.applyUpdate(second, Y.encodeStateAsUpdate(first));

    migrateDoc(first, { migrations: [ADD_LOCKED], target: SCHEMA_VERSION + 1 });
    migrateDoc(second, { migrations: [ADD_LOCKED], target: SCHEMA_VERSION + 1 });
    Y.applyUpdate(first, Y.encodeStateAsUpdate(second));
    Y.applyUpdate(second, Y.encodeStateAsUpdate(first));

    expect(first.toJSON()).toEqual(second.toJSON());
    expect(readSchemaVersion(first)).toBe(SCHEMA_VERSION + 1);
    const slide = [...getRoots(first).slides.values()][0] as YEntity;
    const objects = getEntity(getEntity(slide, 'base') as YEntity, 'objects') as YEntity;
    const [object] = [...objects.values()] as YEntity[];
    expect(getString(object as YEntity, 'name')).toBe('Title');
    expect((object as YEntity).get('locked')).toBe(false);
  });
});
