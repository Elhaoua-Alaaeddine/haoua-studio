import * as Y from 'yjs';
import { LOCAL_ORIGIN } from './origins';
import { getRoots } from './roots';

/**
 * Undo and redo for this session's own edits. Tracks only LOCAL_ORIGIN, so another
 * author's merged edits, loading and migrations are never undone, and has no step limit.
 * `meta` is left out: a course's identity and schema version are not user edits.
 * Edits within `captureTimeoutMs` of each other (typing, dragging) form one step.
 */
export function createUndoManager(
  doc: Y.Doc,
  options: { captureTimeoutMs?: number } = {},
): Y.UndoManager {
  const roots = getRoots(doc);
  const { settings, assets, variables, variableOrder, slides, slideOrder } = roots;
  const scripts = [
    roots.segments,
    roots.segmentOrder,
    roots.details,
    roots.detailOrder,
    // Voiceover clips (stage N) and the course background (stage Q).
    roots.clips,
    roots.backgroundObjects,
    roots.backgroundOrder,
  ];
  return new Y.UndoManager(
    [settings, assets, variables, variableOrder, slides, slideOrder, ...scripts],
    {
      trackedOrigins: new Set([LOCAL_ORIGIN]),
      captureTimeout: options.captureTimeoutMs ?? 500,
    },
  );
}
