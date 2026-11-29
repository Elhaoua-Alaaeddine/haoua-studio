import {
  type AnimationSpec,
  type Block,
  LANGUAGES,
  type RichText,
  type TextAlign,
  type TextMarks,
} from '@haoua/course-format';
import * as Y from 'yjs';
import { type CourseDoc, type ObjectAddress, plain } from './course-doc';
import { readRichText } from './rich-text';
import { getEntity } from './roots';

/**
 * The format painter and the animation painter (Phase 5, ADR 0041): one object's look, or its
 * movement, given to another. Colours stay as stored, so colour roles stay roles and the copy
 * still follows the client profile.
 */

/** Text formatting a painter carries: everything but a link, which belongs to its words. */
const PAINTED: Array<keyof TextMarks> = ['bold', 'italic', 'underline', 'color', 'size', 'font'];

/** The formatting of the text's first run, and the alignment of its first paragraph. */
export function firstFormat(rich: RichText): { marks: TextMarks; align?: TextAlign } {
  for (const block of rich) {
    if (block.type !== 'paragraph') continue;
    const run = block.content.find((inline) => inline.type === 'text');
    const marks: Record<string, unknown> = {};
    if (run?.type === 'text') {
      for (const key of PAINTED) {
        const value = run.marks?.[key];
        if (value !== undefined) marks[key] = value;
      }
    }
    return { marks: marks as TextMarks, ...(block.align ? { align: block.align } : {}) };
  }
  return { marks: {} };
}

/** The text with every run given `marks` (links kept) and every paragraph `align`. */
export function withFormat(
  rich: RichText,
  marks: TextMarks,
  align: TextAlign | undefined,
): RichText {
  return rich.map((block): Block => {
    if (block.type !== 'paragraph') {
      return { ...block, items: block.items.map((item) => withFormat(item, marks, align)) };
    }
    const { align: _old, ...rest } = block;
    return {
      ...rest,
      ...(align ? { align } : {}),
      content: block.content.map((inline) => {
        if (inline.type !== 'text') return inline;
        const link = inline.marks?.link;
        const next: TextMarks = { ...marks, ...(link ? { link } : {}) };
        return Object.keys(next).length
          ? { ...inline, marks: next }
          : { type: 'text' as const, text: inline.text };
      }),
    };
  });
}

/**
 * Gives `to` the look of `from`: its box style (fill, border, corners, padding, opacity, text
 * size and colour, vertical alignment), its state looks, and, in each language, its text's
 * formatting and alignment. Parts the target doesn't have are left. Returns whether anything
 * changed.
 */
export function paintFormat(course: CourseDoc, from: ObjectAddress, to: ObjectAddress): boolean {
  if (from.objectId === to.objectId) return false;
  return course.transact(() => {
    const sourceObject = course.objectAt(from);
    const targetObject = course.objectAt(to);
    let changed = false;
    const style = sourceObject.get('style');
    if (style && typeof style === 'object' && targetObject.get('style')) {
      targetObject.set('style', plain(style));
      changed = true;
    }
    const states = sourceObject.get('states');
    const canHaveStates = ['button', 'shape', 'text'].includes(String(targetObject.get('type')));
    if (canHaveStates) {
      if (states && typeof states === 'object') targetObject.set('states', plain(states));
      else targetObject.delete('states');
      changed = true;
    }
    const sourceContent = getEntity(sourceObject, 'content');
    const targetContent = getEntity(targetObject, 'content');
    if (sourceContent && targetContent) {
      for (const language of LANGUAGES) {
        const source = sourceContent.get(language);
        const target = targetContent.get(language);
        if (!(source instanceof Y.XmlFragment) || !(target instanceof Y.XmlFragment)) continue;
        const format = firstFormat(readRichText(source));
        course.setRichText(
          to,
          language,
          withFormat(readRichText(target), format.marks, format.align),
        );
      }
      changed = true;
    }
    return changed;
  });
}

/**
 * Gives `to` the movement of `from`: its entrance and exit, with their timing and points one
 * by one, and its emphasis. Returns whether anything changed.
 */
export function paintAnimations(
  course: CourseDoc,
  from: ObjectAddress,
  to: ObjectAddress,
): boolean {
  if (from.objectId === to.objectId) return false;
  return course.transact(() => {
    const source = course.objectAt(from);
    const list = source.get('animations');
    const animations = list instanceof Y.Array ? (list.toArray() as AnimationSpec[]) : [];
    course.setAnimations(to, plain(animations));
    const emphasis = source.get('emphasis');
    const target = course.objectAt(to);
    if (emphasis && typeof emphasis === 'object') target.set('emphasis', plain(emphasis));
    else target.delete('emphasis');
    return true;
  });
}
