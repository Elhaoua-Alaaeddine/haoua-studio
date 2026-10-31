import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { CourseDoc } from './course-doc';
import { sequentialIds } from './ids';
import { readLocalized } from './localized';
import { migrateDoc } from './migrations';
import { REMOTE_ORIGIN } from './origins';
import { readContent, readGeometry } from './read';
import { getEntity, getRoots, type YEntity } from './roots';
import { newTestCourse } from './test-utils';
import { createUndoManager } from './undo';
import { SCHEMA_VERSION } from './version';

function session() {
  const { doc, course } = newTestCourse();
  const undo = createUndoManager(doc, { captureTimeoutMs: 0 });
  return { doc, course, undo };
}

describe('undo', () => {
  it('undoes and redoes a local edit', () => {
    const { course, undo } = session();
    const slide = course.addSlide();
    undo.undo();
    expect(course.slideIds()).toEqual([]);
    undo.redo();
    expect(course.slideIds()).toEqual([slide]);
  });

  it('treats one transaction as one step', () => {
    const { course, undo } = session();
    course.transact(() => {
      const slide = course.addSlide();
      course.addLayer(slide, 'Feedback');
      course.addVariable({ name: 'Seen', type: 'boolean' });
    });
    undo.undo();
    expect(course.slideIds()).toEqual([]);
    expect(course.variableIds()).toEqual([]);
  });

  it('groups quick edits, such as typing, into one step', () => {
    const { doc, course } = newTestCourse();
    const undo = createUndoManager(doc, { captureTimeoutMs: 60_000 });
    const slide = course.addSlide();
    const layer = course.baseLayerId(slide);
    const address = {
      slideId: slide,
      layerId: layer,
      objectId: course.addObject(slide, layer, {
        type: 'image',
        name: 'Email',
        rect: { x: 0, y: 0, width: 10, height: 10 },
        media: { base: null },
      }),
    };
    undo.stopCapturing();
    for (const text of ['E', 'Em', 'Ema', 'Email']) course.setAltText(address, 'en', text);
    undo.undo();
    expect(readLocalized(getEntity(course.objectAt(address), 'altText')).en).toBe('');
    expect(course.slideIds()).toEqual([slide]);
  });

  it('restores rich text and geometry', () => {
    const { course, undo } = session();
    const slide = course.addSlide();
    const layer = course.baseLayerId(slide);
    const address = {
      slideId: slide,
      layerId: layer,
      objectId: course.addObject(slide, layer, {
        type: 'text',
        name: 'Body',
        rect: { x: 80, y: 170, width: 720, height: 220 },
        content: { ar: [{ type: 'paragraph', content: [{ type: 'text', text: 'قبل' }] }] },
      }),
    };
    course.setRichText(address, 'ar', [
      { type: 'paragraph', content: [{ type: 'text', text: 'بعد' }] },
    ]);
    course.setGeometry(address, { x: 480 }, 'ar');
    undo.undo();
    undo.undo();
    const object = course.objectAt(address);
    expect(readGeometry(object).ar).toBeUndefined();
    expect(readContent(object).ar).toEqual([
      { type: 'paragraph', content: [{ type: 'text', text: 'قبل' }] },
    ]);
  });

  it('has no step limit', () => {
    const { course, undo } = session();
    for (let i = 0; i < 300; i++) course.addSlide();
    while (undo.canUndo()) undo.undo();
    expect(course.slideIds()).toEqual([]);
  });

  it('never undoes edits merged from another author', () => {
    const { doc, course, undo } = session();
    const mine = course.addSlide({ title: { en: 'Mine' } });

    const other = new Y.Doc();
    Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
    const theirs = new CourseDoc(other, { newId: sequentialIds('t') }).addSlide({
      title: { en: 'Theirs' },
    });
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(other, Y.encodeStateVector(doc)), REMOTE_ORIGIN);

    undo.undo();
    expect(course.slideIds()).toEqual([theirs]);
    expect(undo.canUndo()).toBe(false);
    expect(mine).not.toBe(theirs);
  });

  it('never undoes a migration or the course setup', () => {
    const { doc, undo } = session();
    migrateDoc(doc, {
      target: SCHEMA_VERSION + 1,
      migrations: [
        {
          to: SCHEMA_VERSION + 1,
          description: 'test',
          migrate: (target) => getRoots(target).settings.set('x', 1),
        },
      ],
    });
    expect(undo.canUndo()).toBe(false);
    expect((getRoots(doc).meta as YEntity).get('schemaVersion')).toBe(SCHEMA_VERSION + 1);
    expect(getRoots(doc).settings.get('x')).toBe(1);
  });
});
