// @vitest-environment happy-dom
import type { RichText } from '@haoua/course-format';
import {
  buildSampleCourse,
  CourseDoc,
  createUndoManager,
  readRichText,
  sequentialIds,
} from '@haoua/schema';
import { Editor } from '@tiptap/core';
import { ySyncPluginKey } from '@tiptap/y-tiptap';
import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { DirectionChord, directionFromChord } from './direction-keys';
import { textExtensions } from './extensions';

const editors: Editor[] = [];
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

function sample() {
  const doc = new Y.Doc();
  buildSampleCourse(doc, { newId: sequentialIds('s'), createdAt: '2026-10-16T00:00:00Z' });
  return { doc, course: new CourseDoc(doc) };
}

/** Every rich-text fragment in the sample: each text, shape and button, in both languages. */
function fragments(course: CourseDoc): Y.XmlFragment[] {
  return course.slideIds().flatMap((slideId) =>
    [course.baseLayerId(slideId), ...course.layerIds(slideId)].flatMap((layerId) =>
      course.objectIds(slideId, layerId).flatMap((objectId) => {
        const content = course.object(slideId, layerId, objectId).get('content');
        return content instanceof Y.Map
          ? (['en', 'ar'] as const).map((language) => content.get(language) as Y.XmlFragment)
          : [];
      }),
    ),
  );
}

function bind(fragment: Y.XmlFragment, undo?: Y.UndoManager) {
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: textExtensions({
      fragment,
      variableLabel: (id) => (id === 'builtin.score' ? 'Score' : id),
      undo: () => undo?.undo(),
      redo: () => undo?.redo(),
      exit: () => {},
    }),
  });
  editors.push(editor);
  return editor;
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('the text editor and the course format', () => {
  it('opens every text of the sample without changing a thing', async () => {
    const { course } = sample();
    const all = fragments(course);
    expect(all.length).toBeGreaterThan(20);
    for (const fragment of all) {
      const before: RichText = readRichText(fragment);
      const editor = bind(fragment);
      await tick();
      expect(readRichText(fragment)).toEqual(before);
      editor.destroy();
    }
    // About 40 editors in happy-dom take 4 s, too close to the 5 s default on a busy machine.
  }, 30_000);

  it('saves typing and formatting in the course format', async () => {
    const { course } = sample();
    const slideId = course.slideIds()[1] ?? '';
    const base = course.baseLayerId(slideId);
    const bodyId = course.objectIds(slideId, base)[1] ?? '';
    const content = course.object(slideId, base, bodyId).get('content') as Y.Map<Y.XmlFragment>;
    const fragment = content.get('en') as Y.XmlFragment;
    const editor = bind(fragment);
    await tick();

    editor.chain().setContent('<p>Report it</p>').selectAll().toggleBold().run();
    editor
      .chain()
      .setFontSize('32px')
      .setColor('#B91C1C')
      .setTextAlign('center')
      .setParagraphDirection('rtl')
      .run();
    expect(readRichText(fragment)).toEqual([
      {
        type: 'paragraph',
        align: 'center',
        dir: 'rtl',
        content: [
          { type: 'text', text: 'Report it', marks: { bold: true, size: 32, color: '#B91C1C' } },
        ],
      },
    ]);

    editor.chain().selectAll().toggleBulletList().run();
    expect(readRichText(fragment)[0]?.type).toBe('bulletList');
  });

  it('keeps variables as variables', async () => {
    const { course } = sample();
    const slideId = course.slideIds()[4] ?? '';
    const base = course.baseLayerId(slideId);
    const scoreId = course.objectIds(slideId, base)[1] ?? '';
    const content = course.object(slideId, base, scoreId).get('content') as Y.Map<Y.XmlFragment>;
    const fragment = content.get('ar') as Y.XmlFragment;
    const editor = bind(fragment);
    await tick();
    expect(editor.getText()).toContain('{Score}');
    editor.chain().focus('end').insertContent('!').run();
    const inlines = readRichText(fragment)[0];
    expect(inlines?.type === 'paragraph' && inlines.content.map((i) => i.type)).toEqual([
      'text',
      'variable',
      'text',
    ]);
  });

  it('undoes typing with the editor’s one undo history', async () => {
    const { doc, course } = sample();
    const undo = createUndoManager(doc, { captureTimeoutMs: 0 });
    undo.addTrackedOrigin(ySyncPluginKey);
    const fragment = fragments(course)[0] as Y.XmlFragment;
    const before = readRichText(fragment);
    const editor = bind(fragment, undo);
    await tick();
    editor.chain().focus('end').insertContent(' extra').run();
    expect(readRichText(fragment)).not.toEqual(before);
    undo.undo();
    expect(readRichText(fragment)).toEqual(before);
  });
});

describe('Right Ctrl+Shift and Left Ctrl+Shift', () => {
  it('ask for right to left with a right-hand key, left to right with both left', () => {
    expect(directionFromChord(new Set(['ControlLeft', 'ShiftRight']))).toBe('rtl');
    expect(directionFromChord(new Set(['ControlRight', 'ShiftRight']))).toBe('rtl');
    expect(directionFromChord(new Set(['ControlLeft', 'ShiftLeft']))).toBe('ltr');
    expect(directionFromChord(new Set(['ControlLeft']))).toBeNull();
    expect(directionFromChord(new Set(['ControlLeft', 'ShiftLeft', 'KeyZ']))).toBeNull();
  });

  it('count only once every key of the chord is released', () => {
    const chord = new DirectionChord();
    chord.keyDown('ControlRight');
    chord.keyDown('ShiftRight');
    expect(chord.keyUp('ShiftRight')).toBeNull();
    expect(chord.keyUp('ControlRight')).toBe('rtl');
    chord.keyDown('ControlLeft');
    chord.keyDown('ShiftLeft');
    chord.keyDown('KeyZ');
    chord.keyUp('KeyZ');
    chord.keyUp('ShiftLeft');
    expect(chord.keyUp('ControlLeft')).toBeNull();
  });
});
