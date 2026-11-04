import {
  CourseDoc,
  createUndoManager,
  readLocalized,
  sequentialIds,
  toCourseJson,
} from '@haoua/schema';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { decodeProjectContents, encodeProjectContents } from './frames';
import { MemoryProjectFolder } from './memory-backend';
import { ProjectSession } from './session';

afterEach(() => {
  vi.useRealTimers();
});

/** A project with one initialized course, saved by device A. */
async function savedProject() {
  vi.useFakeTimers();
  const folder = new MemoryProjectFolder();
  const session = await ProjectSession.open(folder.device('devAAAAAAAAA'));
  const course = new CourseDoc(session.doc, { newId: sequentialIds('a') });
  course.initialize({ title: { en: 'Phishing', ar: 'التصيّد' }, createdAt: '2026-10-15T00:00:00Z' });
  const slide = course.addSlide({ title: { en: 'First' } });
  await vi.advanceTimersByTimeAsync(1000);
  return { folder, session, course, slide };
}

function titles(doc: Y.Doc): string[] {
  return toCourseJson(doc).slides.map((slide) => slide.title.en);
}

describe('ProjectSession', () => {
  it('saves a new course about a second after the last edit, in one record', async () => {
    const { folder } = await savedProject();
    expect(folder.logs.get('devAAAAAAAAA')).toHaveLength(1);
    const reopened = await ProjectSession.open(folder.device('devAAAAAAAAA'));
    expect(titles(reopened.doc)).toEqual(['First']);
    expect(readLocalized(reopened.doc.getMap('settings').get('title') as Y.Map<unknown>).ar).toBe(
      'التصيّد',
    );
  });

  it('migrates an older course on opening, saves it, and records the version in the manifest', async () => {
    const { folder, session, course, slide } = await savedProject();
    const base = course.baseLayerId(slide);
    const panel = course.addObject(slide, base, {
      type: 'shape',
      name: 'Panel',
      rect: { x: 0, y: 0, width: 100, height: 100 },
      style: { fill: '#F8FAFC' },
    });
    // As schema 1 saved it.
    session.doc.getMap('meta').set('schemaVersion', 1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(folder.schemaVersion).toBeNull();

    const reopened = await ProjectSession.open(folder.device('devAAAAAAAAA'));
    expect(reopened.doc.getMap('meta').get('schemaVersion')).toBe(13);
    expect(folder.schemaVersion).toBe(13);
    const stored = new CourseDoc(reopened.doc).storedStyle({
      slideId: slide,
      layerId: base,
      objectId: panel,
    });
    expect(stored?.fill).toBe('role:background');
    // The migration is saved like any edit: the next open has nothing left to migrate.
    await vi.advanceTimersByTimeAsync(1000);
    folder.schemaVersion = null;
    await ProjectSession.open(folder.device('devAAAAAAAAA'));
    expect(folder.schemaVersion).toBeNull();
  });

  it('batches quick edits and waits for a pause before writing', async () => {
    const { folder, course } = await savedProject();
    course.addSlide({ title: { en: 'Second' } });
    await vi.advanceTimersByTimeAsync(600);
    course.addSlide({ title: { en: 'Third' } });
    await vi.advanceTimersByTimeAsync(600);
    expect(folder.logs.get('devAAAAAAAAA')).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(400);
    expect(folder.logs.get('devAAAAAAAAA')).toHaveLength(2);
  });

  it('writes at once when asked, as Ctrl+S does', async () => {
    const { folder, session, course } = await savedProject();
    course.addSlide({ title: { en: 'Now' } });
    expect(session.hasUnsavedChanges).toBe(true);
    expect(await session.flush()).toBe(true);
    expect(session.hasUnsavedChanges).toBe(false);
    expect(folder.logs.get('devAAAAAAAAA')).toHaveLength(2);
  });

  it('recovers everything saved before a crash, losing at most the last second', async () => {
    const { folder, course } = await savedProject();
    course.addSlide({ title: { en: 'Saved' } });
    await vi.advanceTimersByTimeAsync(1000);
    course.addSlide({ title: { en: 'Typed just before the crash' } });
    // The app dies here: no flush, no close.
    const recovered = await ProjectSession.open(folder.device('devAAAAAAAAA'));
    expect(titles(recovered.doc)).toEqual(['First', 'Saved']);
  });

  it('does not write anything just for opening a project', async () => {
    const { folder } = await savedProject();
    const before = folder.logs.get('devAAAAAAAAA')?.length;
    const session = await ProjectSession.open(folder.device('devBBBBBBBBB'));
    await vi.advanceTimersByTimeAsync(5000);
    expect(session.hasUnsavedChanges).toBe(false);
    expect(folder.logs.get('devAAAAAAAAA')?.length).toBe(before);
    expect(folder.logs.get('devBBBBBBBBB')).toBeUndefined();
  });

  it('merges every device’s logs and snapshots on load', async () => {
    const { folder } = await savedProject();
    const onA = await ProjectSession.open(folder.device('devAAAAAAAAA'));
    const onB = await ProjectSession.open(folder.device('devBBBBBBBBB'));
    new CourseDoc(onA.doc, { newId: sequentialIds('x') }).addSlide({ title: { en: 'From A' } });
    new CourseDoc(onB.doc, { newId: sequentialIds('y') }).addSlide({ title: { en: 'From B' } });
    await Promise.all([onA.flush(), onB.flush()]);
    await folder.device('devAAAAAAAAA').compact(Y.encodeStateAsUpdate(onA.doc));

    const onC = await ProjectSession.open(folder.device('devCCCCCCCCC'));
    expect([...titles(onC.doc)].sort()).toEqual(['First', 'From A', 'From B']);
  });

  it('skips a damaged record instead of refusing to open', async () => {
    const { folder } = await savedProject();
    folder.logs.get('devAAAAAAAAA')?.push(new Uint8Array([1, 2, 3, 255]));
    const session = await ProjectSession.open(folder.device('devAAAAAAAAA'));
    expect(titles(session.doc)).toEqual(['First']);
    expect(session.notes).toEqual(['update 2 could not be read; skipped']);
  });

  it('keeps edits when a save fails, says so, and saves them once it can', async () => {
    const { folder, course, session } = await savedProject();
    const errors: string[] = [];
    const failing = folder.device('devAAAAAAAAA');
    const retried = await ProjectSession.open(failing, {
      onError: (message) => errors.push(message),
    });
    failing.failWrites = true;
    new CourseDoc(retried.doc, { newId: sequentialIds('r') }).addSlide({ title: { en: 'Kept' } });
    expect(await retried.flush()).toBe(false);
    expect(errors[0]).toMatch(/could not be saved yet \(The disk is full\.\)/);
    expect(retried.hasUnsavedChanges).toBe(true);
    failing.failWrites = false;
    await vi.advanceTimersByTimeAsync(5000);
    expect(retried.hasUnsavedChanges).toBe(false);
    expect(titles((await ProjectSession.open(failing)).doc)).toContain('Kept');
    expect(course).toBeDefined();
    await session.close();
  });

  it('reports its save status: waiting after an edit, saved after writing, failed meanwhile', async () => {
    const { folder, session, course } = await savedProject();
    const seen: string[] = [];
    session.onStatus((status) => seen.push(status));
    expect(session.status).toBe('saved');
    course.addSlide({ title: { en: 'Second' } });
    expect(session.status).toBe('waiting');
    await vi.advanceTimersByTimeAsync(1000);
    expect(session.status).toBe('saved');

    const backend = folder.device('devAAAAAAAAA');
    const failing = await ProjectSession.open(backend);
    failing.onStatus((status) => seen.push(`retry:${status}`));
    backend.failWrites = true;
    new CourseDoc(failing.doc, { newId: sequentialIds('f') }).addSlide({ title: { en: 'Third' } });
    await failing.flush();
    expect(failing.status).toBe('failed');
    backend.failWrites = false;
    await vi.advanceTimersByTimeAsync(5000);
    expect(seen).toEqual(['waiting', 'saved', 'retry:waiting', 'retry:failed', 'retry:saved']);
  });

  it('saves undo and redo like any other edit', async () => {
    const { folder, session, course } = await savedProject();
    const undo = createUndoManager(session.doc, { captureTimeoutMs: 0 });
    course.addSlide({ title: { en: 'Undone' } });
    undo.undo();
    await session.flush();
    expect(titles((await ProjectSession.open(folder.device('devAAAAAAAAA'))).doc)).toEqual([
      'First',
    ]);
  });

  it('stops saving after close', async () => {
    const { folder, session, course } = await savedProject();
    await session.close();
    course.addSlide({ title: { en: 'After close' } });
    await vi.advanceTimersByTimeAsync(5000);
    expect(folder.logs.get('devAAAAAAAAA')).toHaveLength(1);
  });
});

describe('project data frames', () => {
  it('round-trip snapshots, updates and notes', () => {
    const contents = {
      snapshots: [new Uint8Array([1, 2, 3])],
      updates: [new Uint8Array([]), new Uint8Array([9, 8])],
      notes: ['updates/dev/s-001.ylog ends in an incomplete record'],
    };
    expect(decodeProjectContents(encodeProjectContents(contents))).toEqual(contents);
  });

  it('refuses data that was cut short', () => {
    const whole = encodeProjectContents({
      snapshots: [new Uint8Array([1, 2, 3])],
      updates: [],
      notes: [],
    });
    expect(() => decodeProjectContents(whole.slice(0, 6))).toThrow(/could not be read completely/);
  });
});

describe('compaction on open', () => {
  it('folds a long history into a snapshot and opens the same course from it', async () => {
    const { folder, course } = await savedProject();
    for (let i = 0; i < 5; i++) {
      course.addSlide({ title: { en: `Slide ${i}` } });
      await vi.advanceTimersByTimeAsync(1000);
    }
    const before = titles((await ProjectSession.open(folder.device('devAAAAAAAAA'))).doc);
    await ProjectSession.open(folder.device('devAAAAAAAAA'), { compactAfterUpdates: 3 });
    expect(folder.snapshots.get('devAAAAAAAAA')).toHaveLength(1);
    expect(folder.logs.get('devAAAAAAAAA')).toEqual([]);
    expect(titles((await ProjectSession.open(folder.device('devAAAAAAAAA'))).doc)).toEqual(before);
  });

  it('leaves a short history alone', async () => {
    const { folder } = await savedProject();
    await ProjectSession.open(folder.device('devAAAAAAAAA'));
    expect(folder.snapshots.get('devAAAAAAAAA')).toBeUndefined();
  });

  it('still opens when compaction fails', async () => {
    const { folder } = await savedProject();
    const failing = folder.device('devAAAAAAAAA');
    failing.failWrites = true;
    const session = await ProjectSession.open(failing, { compactAfterUpdates: 1 });
    expect(titles(session.doc)).toEqual(['First']);
    expect(session.notes).toContain('compaction failed; it will be tried next time');
  });
});

describe('company details on open', () => {
  it('turns typed placeholders into references and saves that, with nothing to undo', async () => {
    const { folder, course, slide } = await savedProject();
    const detail = course.addDetail('ClientName', { en: 'Contoso' });
    course.addSegment(slide, {
      text: {
        en: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello {ClientName}' }] }],
      },
    });
    await vi.advanceTimersByTimeAsync(1000);
    const reopened = await ProjectSession.open(folder.device('devAAAAAAAAA'));
    const [segment] = new CourseDoc(reopened.doc).segments(slide);
    expect(segment?.text.en).toEqual([
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Hello ' },
          { type: 'variable', variableId: detail },
        ],
      },
    ]);
    expect(reopened.hasUnsavedChanges).toBe(true);
    expect(createUndoManager(reopened.doc).canUndo()).toBe(false);
  });
});
