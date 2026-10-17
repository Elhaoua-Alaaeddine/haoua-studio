import { CourseDoc, createUndoManager, sequentialIds, toCourseJson } from '@haoua/schema';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { commandFor } from '../editor/shortcuts';
import { addSlideAfter, deleteSlide, moveSlideBy, moveSlideOnto } from './slide-commands';

function course(titles: string[]) {
  const doc = new Y.Doc();
  const course = new CourseDoc(doc, { newId: sequentialIds('s') });
  course.initialize({ title: { en: 'Course' } });
  const ids = titles.map((title) => course.addSlide({ title: { en: title } }));
  const titlesNow = () => toCourseJson(doc).slides.map((slide) => slide.title.en);
  return { doc, course, ids, titlesNow };
}

describe('slide commands', () => {
  it('add a blank slide after the current one, or at the end', () => {
    const { course: doc, ids, titlesNow } = course(['One', 'Two']);
    const added = addSlideAfter(doc, ids[0] ?? null);
    expect(doc.slideIds()).toEqual([ids[0], added, ids[1]]);
    const last = addSlideAfter(doc, null);
    expect(doc.slideIds().at(-1)).toBe(last);
    expect(titlesNow()).toEqual(['One', '', 'Two', '']);
  });

  it('delete a slide and show the next one, else the previous, else nothing', () => {
    const { course: doc, ids } = course(['One', 'Two', 'Three']);
    const [one, two, three] = ids as [string, string, string];
    expect(deleteSlide(doc, two)).toBe(three);
    expect(deleteSlide(doc, three)).toBe(one);
    expect(deleteSlide(doc, one)).toBeNull();
    expect(doc.slideIds()).toEqual([]);
  });

  it('move a slide one place, and stop at the ends', () => {
    const { course: doc, ids, titlesNow } = course(['One', 'Two', 'Three']);
    const [one, , three] = ids as [string, string, string];
    expect(moveSlideBy(doc, one, -1)).toBe(false);
    expect(moveSlideBy(doc, one, 1)).toBe(true);
    expect(titlesNow()).toEqual(['Two', 'One', 'Three']);
    expect(moveSlideBy(doc, three, 1)).toBe(false);
    moveSlideOnto(doc, three, one);
    expect(titlesNow()).toEqual(['Two', 'Three', 'One']);
  });

  it('can all be undone', () => {
    const { doc, course: c, ids, titlesNow } = course(['One', 'Two']);
    const undo = createUndoManager(doc, { captureTimeoutMs: 0 });
    deleteSlide(c, ids[0] ?? '');
    moveSlideBy(c, ids[1] ?? '', -1);
    undo.undo();
    undo.undo();
    expect(titlesNow()).toEqual(['One', 'Two']);
  });
});

describe('keyboard shortcuts', () => {
  const key = (k: string, mods: { ctrl?: boolean; shift?: boolean; alt?: boolean } = {}) =>
    commandFor({
      key: k,
      ctrlKey: !!mods.ctrl,
      shiftKey: !!mods.shift,
      altKey: !!mods.alt,
    });

  it('follow Windows and PowerPoint', () => {
    expect(key('s', { ctrl: true })).toBe('save');
    expect(key('Z', { ctrl: true })).toBe('undo');
    expect(key('y', { ctrl: true })).toBe('redo');
    expect(key('Z', { ctrl: true, shift: true })).toBe('redo');
    expect(key('m', { ctrl: true })).toBe('newSlide');
    expect(key('d', { ctrl: true })).toBe('duplicate');
    expect(key('Delete')).toBe('delete');
    expect(key('ArrowUp', { alt: true })).toBe('moveUp');
    expect(key('ArrowDown')).toBe('nextItem');
  });

  it('work with the Arabic keyboard layout on, by physical key', () => {
    expect(
      commandFor({ key: 'ؤ', code: 'KeyC', ctrlKey: true, shiftKey: false, altKey: false }),
    ).toBe('copy');
    expect(
      commandFor({ key: 'ج', code: 'BracketRight', ctrlKey: true, shiftKey: true, altKey: false }),
    ).toBe('bringToFront');
  });

  it('need the exact modifiers', () => {
    expect(key('s')).toBeNull();
    expect(key('d', { ctrl: true, alt: true })).toBeNull();
    expect(key('ArrowUp', { ctrl: true })).toBeNull();
  });
});
