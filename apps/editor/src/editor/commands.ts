import { type CourseClip, copyObjects, copySlides, pasteObjects, pasteSlides } from '@haoua/schema';
import { deleteSlide } from '../slides/slide-commands';
import type { Editor } from './editor-context';

/** Each paste onto the slide something was copied from steps this far further. */
const NUDGE = 24;

/**
 * The editor's clipboard, within this window and project. A copy is a snapshot, so pasting
 * works after the original was cut, and as often as wanted, each time with new IDs.
 */
let clipboard: { clip: CourseClip; slideId: string; layerId: string; pastes: number } | null = null;

/** Forgets what was copied: another project's IDs mean nothing here. */
export function clearClipboard(): void {
  clipboard = null;
}

export function hasClip(kind?: 'objects' | 'slides'): boolean {
  return !!clipboard && (!kind || clipboard.clip.kind === kind);
}

// Objects -------------------------------------------------------------------------------------

export function copySelection(editor: Editor): boolean {
  const { course, slideId, layerId, selection } = editor;
  if (!slideId || selection.length === 0) return false;
  clipboard = {
    clip: copyObjects(course, slideId, layerId, selection),
    slideId,
    layerId,
    pastes: 0,
  };
  return true;
}

export function deleteSelection(editor: Editor): void {
  const { course, slideId, layerId, selection, select, commit } = editor;
  if (!slideId || selection.length === 0) return;
  commit(() =>
    course.transact(() => {
      for (const objectId of selection) course.removeObject({ slideId, layerId, objectId });
    }),
  );
  select([]);
}

export function cutSelection(editor: Editor): void {
  if (copySelection(editor)) deleteSelection(editor);
}

/**
 * Pastes what was copied: objects onto the slide and layer being edited (nudged when that is
 * where they came from), slides after the current one.
 */
export function paste(editor: Editor): void {
  const { course, slideId, layerId, select, selectSlide, commit } = editor;
  if (!clipboard) return;
  const held = clipboard;
  if (held.clip.kind === 'slides') {
    const added = commit(() => pasteSlides(course, held.clip, slideId));
    if (added[0]) selectSlide(added.at(-1) ?? added[0]);
    return;
  }
  if (!slideId) return;
  const same = held.slideId === slideId && held.layerId === layerId;
  if (same) held.pastes += 1;
  const offset = same ? NUDGE * held.pastes : 0;
  select(commit(() => pasteObjects(course, held.clip, slideId, layerId, offset)));
}

/** Ctrl+D: a copy next to the original, without touching the clipboard. */
export function duplicateSelection(editor: Editor): void {
  const { course, slideId, layerId, selection, select, commit } = editor;
  if (!slideId || selection.length === 0) return;
  const clip = copyObjects(course, slideId, layerId, selection);
  select(commit(() => pasteObjects(course, clip, slideId, layerId, NUDGE)));
}

export function arrange(editor: Editor, where: 'front' | 'forward' | 'backward' | 'back'): void {
  const { course, slideId, layerId, selection, commit } = editor;
  if (!slideId || selection.length === 0) return;
  // Moving several to the back goes from the top down, so their own order is kept.
  const ids = where === 'back' || where === 'forward' ? [...selection].reverse() : selection;
  commit(() =>
    course.transact(() => {
      for (const objectId of ids) course.arrangeObject({ slideId, layerId, objectId }, where);
    }),
  );
}

// Slides --------------------------------------------------------------------------------------

export function copySlide(editor: Editor): boolean {
  const { course, slideId } = editor;
  if (!slideId) return false;
  clipboard = { clip: copySlides(course, [slideId]), slideId, layerId: '', pastes: 0 };
  return true;
}

export function cutSlide(editor: Editor): void {
  const { course, slideId, selectSlide, commit } = editor;
  if (!slideId || !copySlide(editor)) return;
  selectSlide(commit(() => deleteSlide(course, slideId)));
}
