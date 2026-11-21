import { type CourseDoc, placeVideo } from '@haoua/schema';
import type * as Y from 'yjs';
import type { NoticeAction } from '../editor/editor-context';
import { t } from '../i18n';

/**
 * A video just added to a slide goes where it covers no text (decision 61), as its own undo
 * step. When that changed the slide's layout, the author is told, with Undo.
 */
export function placeAddedVideo(
  editor: {
    course: CourseDoc;
    undo: Y.UndoManager;
    commit<T>(change: () => T): T;
    notify(text: string, kind?: 'info' | 'problem', action?: NoticeAction): void;
  },
  slideId: string,
  layerId: string,
  objectId: string,
): void {
  const placed = editor.commit(() => placeVideo(editor.course, slideId, layerId, objectId));
  if (!placed.layoutChanged) return;
  editor.notify(t('video.layoutChanged', { layout: t(`layout.${placed.layoutChanged}`) }), 'info', {
    label: t('editor.undo'),
    run: () => editor.undo.undo(),
  });
}
