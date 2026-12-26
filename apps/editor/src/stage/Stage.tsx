import {
  COLOUR_ROLES,
  type CourseObject,
  type ImageObject,
  isBaseLanguage,
  languageButtonFonts,
  type Palette,
  type Rect,
  resolveGeometry,
  resolveLayerTiming,
  resolveMedia,
  textFonts,
} from '@haoua/course-format';
import {
  applyLook,
  applyPoseAt,
  currentLook,
  fitStage,
  movedAt,
  renderSlide,
  type SlideView,
  timedMoves,
} from '@haoua/player/render';
import { BACKGROUND_ID, paintAnimations, paintFormat } from '@haoua/schema';
import type { Editor as TextEditorInstance } from '@tiptap/react';
import { LanguagesIcon, MinusIcon, PlusIcon } from 'lucide-react';
import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type WheelEvent,
} from 'react';
import type * as Y from 'yjs';
import { Button } from '../components/ui/button';
import { ContextMenu, ContextMenuTrigger } from '../components/ui/context-menu';
import {
  arrange,
  copySelection,
  cutSelection,
  deleteSelection,
  duplicateSelection,
  groupSelection,
  paste,
  ungroupSelection,
} from '../editor/commands';
import { editedSlide } from '../editor/edited-slide';
import { useEditor } from '../editor/editor-context';
import { editorRenderContext } from '../editor/render-context';
import { commandFor } from '../editor/shortcuts';
import { variableLabel } from '../editor/variables';
import { t } from '../i18n';
import { insertFiles } from '../insert/insert-files';
import { placeAddedVideo } from '../insert/place-added-video';
import { StageToolbar } from '../insert/StageToolbar';
import { joinMessages } from '../lib/message';
import { withProgress } from '../lib/progress';
import { isSoundFile } from '../recordings/recordings';
import { putSegmentOnSlide } from '../script/put-on-slide';
import { SEGMENT_DROP, type SegmentDrop } from '../script/segment-drag';
import { overflowOf } from '../text/overflow';
import { describeGaps, objectGaps } from '../translation/gaps';
import { languageName } from '../translation/LanguageToggle';
import { CropOverlay } from './CropOverlay';
import {
  type Box,
  bounds,
  boxFrom,
  contains,
  type Guide,
  HANDLES,
  type Handle,
  hitTest,
  type Point,
  resize,
  rounded,
  snapLines,
  snapMove,
  snapResize,
  stepZoom,
} from './geometry';
import { PathOverlay } from './PathOverlay';
import { cropTo, fullPicture } from './pictures';
import { StageMenu } from './StageMenu';

/**
 * The text editor (TipTap and ProseMirror, a third of the editor's code) is its own chunk, so
 * opening a project doesn't wait for it (stage AC: first launch had 20 ms to spare); it is
 * fetched right after the editor's first frame.
 */
type TextModules = {
  TextEditor: typeof import('../text/TextEditor').TextEditor;
  TextToolbar: typeof import('../text/TextToolbar').TextToolbar;
};
let textModules: TextModules | null = null;
/** Loads the text editor's chunk once; afterwards it mounts in the same render as before. */
function loadTextModules(): Promise<TextModules> {
  return Promise.all([import('../text/TextEditor'), import('../text/TextToolbar')]).then(
    ([editor, toolbar]) => {
      textModules = { TextEditor: editor.TextEditor, TextToolbar: toolbar.TextToolbar };
      return textModules;
    },
  );
}
/** Snapping reaches this far, in screen pixels, whatever the zoom. */
const SNAP_PX = 6;
const MARGIN = 32;

type Drag =
  | { kind: 'move'; start: Point; originals: Map<string, Box>; preview: Map<string, Box> }
  | { kind: 'resize'; id: string; handle: Handle; start: Point; original: Box; preview: Box }
  | { kind: 'marquee'; start: Point; current: Point }
  | {
      kind: 'crop';
      id: string;
      handle: Handle;
      start: Point;
      full: Box;
      original: Box;
      preview: Box;
    };

interface Item {
  object: CourseObject;
  /** Where it shows on the stage: for an object in a scrolling panel, scrolled with it. */
  rect: Rect;
  /** Stage S: the panel it sits in, which clips it, and how far that panel is scrolled. */
  panel?: { id: string; rect: Rect; inner: { x: number; y: number }; scroll: number };
}

type TextObject = Extract<CourseObject, { type: 'text' | 'shape' | 'button' }>;

function hasText(object: CourseObject | undefined): object is TextObject {
  return object?.type === 'text' || object?.type === 'shape' || object?.type === 'button';
}

/**
 * The slide being edited. Objects are drawn by the player's renderers; a transparent layer
 * on top takes the mouse and keyboard: click to select (Shift or Ctrl adds), drag a box to
 * select several, drag to move with snapping (Alt turns it off), handles to resize (Shift
 * keeps the proportions), arrows to nudge, Delete to remove, Ctrl+wheel to zoom.
 * Double-click, Enter or F2 edits a box's text in place; Escape or a click outside ends it.
 */
export function Stage() {
  const editor = useEditor();
  // Fetched as soon as the editor's first frame is painted: after start-up is measured, and
  // before an author can click Text box and type (keys typed before it loads would be lost).
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const frame = requestAnimationFrame(() => {
      if (!textModules) timer = setTimeout(() => void loadTextModules().then(setText), 0);
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, []);
  const {
    // Dialects (ADR 0053): in a dialect the stage shows its words in its parent's place.
    shown: current,
    editingLanguage,
    slideId,
    language,
    assetUrl,
    course,
    selection,
    select,
    undo,
    platform,
    notify,
    layerId,
    gaps,
    textLanguage,
  } = editor;
  const slide = editedSlide(current, slideId);
  const { stage } = current.settings;
  const { playhead } = editor;
  // Timing redraws the slide; leaving it redraws it again, everything shown for editing.
  const timing = playhead !== null;
  const area = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<SlideView | null>(null);
  const [areaSize, setAreaSize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState<number | 'fit'>('fit');
  const [drag, setDrag] = useState<Drag | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  // Phase 5: the group whose members a double-click opened, so a click picks a member.
  const [entered, setEntered] = useState<string | null>(null);
  // Phase 5: the table cell being edited in place, and where it is in stage pixels.
  const [editingCell, setEditingCell] = useState<{
    objectId: string;
    cellId: string;
    box: Box;
  } | null>(null);
  const [textEditor, setTextEditor] = useState<TextEditorInstance | null>(null);
  const [text, setText] = useState(textModules);
  // Editing before the chunk has come (the first moments after opening): it loads now.
  useEffect(() => {
    if (editing && !text) void loadTextModules().then(setText);
  }, [editing, text]);
  const [cropping, setCropping] = useState<string | null>(null);
  const surface = useRef<HTMLDivElement>(null);
  const instructions = useId();

  // Only the layer being edited takes clicks; the base layer shows faded under another layer.
  const layer = slide
    ? ([slide.base, ...slide.layers].find((l) => l.id === layerId) ?? slide.base)
    : undefined;
  // How far each scrolling panel is scrolled on the stage (stage S): the wheel scrolls it.
  const [panelScroll, setPanelScroll] = useState<Record<string, number>>({});
  const items: Item[] = useMemo(() => {
    const objects = layer?.objects ?? [];
    const panels = new Map(
      objects.flatMap((object) => (object.type === 'panel' ? [[object.id, object] as const] : [])),
    );
    const groups = new Map(
      objects.flatMap((object, index) =>
        object.type === 'group' ? [[object.id, index] as const] : [],
      ),
    );
    const list = objects.map((object, index): Item & { order: number } => {
      const rect = resolveGeometry(object.geometry, language);
      // A group's members are drawn just above it, in their order (Phase 5).
      const groupIndex = object.groupId ? groups.get(object.groupId) : undefined;
      if (groupIndex !== undefined) {
        return { object, rect, order: groupIndex + (index + 1) / (objects.length + 1) };
      }
      const panel = object.panelId ? panels.get(object.panelId) : undefined;
      if (!panel || object.type === 'panel') return { object, rect, order: index };
      const frame = resolveGeometry(panel.geometry, language);
      const edge = panel.style.stroke && panel.style.strokeWidth > 0 ? panel.style.strokeWidth : 0;
      const scroll = panelScroll[panel.id] ?? 0;
      return {
        object,
        rect: { ...rect, y: rect.y - scroll },
        panel: {
          id: panel.id,
          rect: frame,
          inner: { x: frame.x + edge, y: frame.y + edge },
          scroll,
        },
        // Drawn inside its panel, so it is picked as if just above it.
        order: objects.indexOf(panel) + (index + 1) / (objects.length + 1),
      };
    });
    return list.sort((a, b) => a.order - b.order).map(({ order: _order, ...item }) => item);
  }, [layer, language, panelScroll]);
  /** What is under a point, before groups: an object in a panel only where the panel shows it. */
  const pickObject = useCallback(
    (point: Point) =>
      hitTest(
        items.filter(
          (item) =>
            item.object.type !== 'group' && (!item.panel || contains(item.panel.rect, point)),
        ),
        point,
      ),
    [items],
  );
  /** What a click picks: a group for one of its members, unless that group was opened. */
  const pick = useCallback(
    (point: Point) => {
      const hit = pickObject(point);
      const groupId = hit?.object.groupId;
      if (!hit || !groupId || groupId === entered) return hit;
      return items.find((item) => item.object.id === groupId) ?? hit;
    },
    [items, pickObject, entered],
  );
  /** How far up an object shows because its panel is scrolled: added back when it is stored. */
  const scrollOf = (id: string) => items.find((item) => item.object.id === id)?.panel?.scroll ?? 0;
  /** Objects moving with a moved panel or group aren't moved again themselves. */
  const insideMoved = (id: string, moved: ReadonlySet<string>) => {
    const item = items.find((candidate) => candidate.object.id === id);
    const panelId = item?.panel?.id;
    const groupId = item?.object.groupId;
    return (
      (panelId !== undefined && moved.has(panelId)) || (groupId !== undefined && moved.has(groupId))
    );
  };
  /** A group's members, shown moving with it while it is dragged. */
  const membersOf = (ids: readonly string[]) =>
    items.filter((item) => item.object.groupId && ids.includes(item.object.groupId));
  // Phase 5: the edited cell's drawn text is hidden under the editor.
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !editingCell) return;
    const cell = view.objects
      .get(editingCell.objectId)
      ?.querySelector<HTMLElement>(`[data-cell-id="${editingCell.cellId}"]`);
    if (!cell) return;
    for (const child of cell.children) (child as HTMLElement).style.visibility = 'hidden';
    return () => {
      for (const child of cell.children) (child as HTMLElement).style.visibility = '';
    };
  });
  useEffect(() => {
    if (editingCell && !selection.includes(editingCell.objectId)) setEditingCell(null);
  }, [editingCell, selection]);
  // Leaving the opened group: when nothing in it is selected any more.
  useEffect(() => {
    if (!entered) return;
    const inside = selection.some(
      (id) => items.find((item) => item.object.id === id)?.object.groupId === entered,
    );
    if (!inside) setEntered(null);
  }, [entered, selection, items]);

  // Measured once at once, then kept up to date: the observer reports only at the next frame,
  // and a busy or backgrounded page can go seconds without one, leaving the stage no size (a
  // test that waited 5 s for it, 7 Dec 2026). No padding, so its client size is its content.
  useLayoutEffect(() => {
    const element = area.current;
    if (!element) return;
    setAreaSize({ width: element.clientWidth, height: element.clientHeight });
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setAreaSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const fit = fitStage(
    {
      width: Math.max(0, areaSize.width - MARGIN * 2),
      height: Math.max(0, areaSize.height - MARGIN * 2),
    },
    stage,
  );
  const scale = zoom === 'fit' ? fit.scale : zoom;
  const frame = {
    width: stage.width * scale,
    height: stage.height * scale,
    left: zoom === 'fit' ? MARGIN + fit.x : MARGIN,
    top: zoom === 'fit' ? MARGIN + fit.y : MARGIN,
  };

  // Draw the slide with the player's renderers. Objects hidden at the start stay visible
  // here, faded, so they can be edited.
  const drawing = useMemo(
    () =>
      JSON.stringify([slide, current.settings, current.variables, current.background, language]),
    [slide, current.settings, current.variables, current.background, language],
  );
  const { statePreview } = editor;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `drawing` stands for its inputs
  useEffect(() => {
    if (!host.current) return;
    if (!slide) {
      host.current.replaceChildren();
      viewRef.current = null;
      return;
    }
    // Slides show the course background behind them (stage Q); it can't be picked there.
    const view = renderSlide(
      slide,
      editorRenderContext(current, language, assetUrl, slide),
      slide.id === BACKGROUND_ID ? undefined : current.background,
    );
    for (const element of view.objects.values()) {
      if (element.hidden) {
        element.hidden = false;
        element.style.opacity = '0.45';
      }
    }
    for (const [id, element] of view.layers) {
      const isBase = id === slide.base.id;
      element.hidden = !isBase && id !== layerId;
      element.style.opacity = isBase && layerId !== slide.base.id ? '0.4' : '';
    }
    // The text being edited shows in the editor on top, not twice.
    const edited = editing ? view.objects.get(editing) : undefined;
    const text = edited?.querySelector<HTMLElement>('.haoua-text-content');
    if (text) text.style.visibility = 'hidden';
    // The picture being cropped is drawn by the crop overlay instead.
    const cropped = cropping ? view.objects.get(cropping) : undefined;
    if (cropped) cropped.style.visibility = 'hidden';
    // The state whose look is being edited (stage Q).
    const previewed = statePreview && view.objects.get(statePreview.objectId);
    const object =
      statePreview &&
      [slide.base, ...slide.layers]
        .flatMap((l) => l.objects)
        .find((candidate) => candidate.id === statePreview.objectId);
    if (previewed && object && statePreview) {
      const { state } = statePreview;
      const passing = state === 'hover' || state === 'pressed' ? state : null;
      const lasting = state === 'hover' || state === 'pressed' ? 'normal' : state;
      applyLook(previewed, object, currentLook(object, lasting, passing), {
        lasting,
        visitedLabel: '',
      });
    }
    viewRef.current = view;
    host.current.replaceChildren(view.element);
    // Each panel as far scrolled as the author left it.
    for (const [id, scroll] of Object.entries(panelScroll)) {
      const element = view.objects.get(id);
      if (element) element.scrollTop = scroll;
    }
    // Text that doesn't fit its box in this language is outlined (stage AC); Properties says
    // what to do about it. Measured after the slide is painted: measuring forces a layout,
    // which right after drawing cost a fifth of a second when a project opened.
    const markOverflow = () => {
      for (const layer of [slide.base, ...slide.layers]) {
        for (const object of layer.objects) {
          if (object.type !== 'text' && object.type !== 'shape' && object.type !== 'button') {
            continue;
          }
          const element = view.objects.get(object.id);
          if (element && !element.hidden && overflowOf(element) > 0) {
            element.style.outline = '2px dashed #dc2626';
            element.style.outlineOffset = '2px';
            element.dataset.overflow = 'true';
          }
        }
      }
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(markOverflow, 0);
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [drawing, assetUrl, editing, cropping, layerId, timing, statePreview, panelScroll]);

  // On the timeline's playhead (stage L), the edited layer shows as learners see it then:
  // what has appeared, mid-entrance or mid-exit. Hidden-at-start objects stay hidden.
  // biome-ignore lint/correctness/useExhaustiveDependencies: \	iming\ re-applies the poses after the redraw it causes
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !slide || playhead === null) return;
    const shown = [slide.base, ...slide.layers].find((l) => l.id === layerId) ?? slide.base;
    // Timed to the recordings of the language shown (stage N), as the player times them.
    const layer = resolveLayerTiming(shown, language);
    const context = {
      stage,
      language,
      rtl: current.settings.textDirection[language] === 'rtl',
      reducedMotion: false,
    };
    // Moves along motion paths that the timeline starts (stage R), as the player plays them.
    const moves = timedMoves(layer);
    for (const object of layer.objects) {
      const element = view.objects.get(object.id);
      if (!element) continue;
      applyPoseAt(
        element,
        object,
        playhead,
        context,
        movedAt(object, moves, playhead, language, false),
      );
      if (object.hiddenAtStart) element.hidden = true;
    }
  }, [playhead, slide, layerId, language, stage, current.settings.textDirection, timing]);

  // Cropping ends when its picture is no longer the one selected.
  const croppedItem = items.find((item) => item.object.id === cropping);
  useEffect(() => {
    if (cropping && (!croppedItem || selection.length !== 1 || selection[0] !== cropping)) {
      setCropping(null);
    }
  }, [cropping, croppedItem, selection]);

  // Pictures dropped from Explorer land where they were dropped, or mid-stage. The handler is
  // read through a ref, so the window's drop listeners (four apiece) are set once, not again
  // on every change of slide, layer or zoom (stage AC: opening a project set them three times).
  const onDropped = useRef<(paths: string[], at: { x: number; y: number }) => void>(() => {});
  useEffect(() => platform.onFilesDropped((paths, at) => onDropped.current(paths, at)), [platform]);
  useEffect(() => {
    onDropped.current = async (paths, at) => {
      if (!slide) return;
      // A file dropped on a recording in the timeline replaces its audio (stage AF), and sound
      // dropped elsewhere on the timeline goes on it at the playhead (Session 3): there.
      const target = document.elementFromPoint(at.x, at.y);
      if (target?.closest('[data-clip-id]')) return;
      if (target?.closest('[data-timeline-drop]') && paths.some(isSoundFile)) return;
      const rect = host.current?.getBoundingClientRect();
      const inside =
        rect && at.x >= rect.left && at.x <= rect.right && at.y >= rect.top && at.y <= rect.bottom;
      const point =
        inside && rect
          ? { x: (at.x - rect.left) / scale, y: (at.y - rect.top) / scale }
          : undefined;
      const { added, videos, problems } = await withProgress(
        notify,
        t('pictures.adding'),
        () => insertFiles({ course, platform, slideId: slide.id, layerId, stage }, paths, point),
        () => t('pictures.added'),
      );
      // A video never covers text (decision 61).
      for (const id of videos) placeAddedVideo(editor, slide.id, layerId, id);
      if (added.length) select(added);
      if (problems.length) notify(joinMessages(problems), 'problem');
    };
  });

  // A script segment dropped on the stage (stage K): onto a text box it becomes that box's
  // next point; anywhere else, a new text box where it was dropped.
  useEffect(() => {
    const onDrop = (event: Event) => {
      const { segmentId, clientX, clientY } = (event as CustomEvent<SegmentDrop>).detail;
      const rect = host.current?.getBoundingClientRect();
      if (!slide || !rect) return;
      if (
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom
      ) {
        return;
      }
      const segment = course.segments(slide.id).find((candidate) => candidate.id === segmentId);
      if (!segment) return;
      const point = { x: (clientX - rect.left) / scale, y: (clientY - rect.top) / scale };
      const hit = pick(point);
      const into = hit && hit.object.type === 'text' ? hit.object.id : undefined;
      undo.stopCapturing();
      const id = putSegmentOnSlide(
        course,
        { slideId: slide.id, layerId },
        segment,
        into ? { into } : { at: point },
      );
      undo.stopCapturing();
      select([id]);
      notify(t(into ? 'script.addedToBox' : 'script.putOnSlide', { code: segment.code }));
    };
    window.addEventListener(SEGMENT_DROP, onDrop);
    return () => window.removeEventListener(SEGMENT_DROP, onDrop);
  }, [slide, course, pick, scale, layerId, undo, select, notify]);

  // Stop editing when the box goes away: another slide, a delete, an undo.
  const editingItem = items.find((item) => item.object.id === editing);
  useEffect(() => {
    if (editing && !editingItem) setEditing(null);
  }, [editing, editingItem]);

  // The box being edited and its slide. Leaving a new question's text box with English in it
  // gives the question's reporting ID its label, once (decision 33).
  const editedBox = useRef<{ slideId: string; layerId: string; objectId: string } | null>(null);
  const leaveBox = useCallback(() => {
    const box = editedBox.current;
    editedBox.current = null;
    if (!box) return;
    course.labelQuestionReportingId(box.slideId, box.objectId);
    // A dialect's copy left as its parent's words goes, so it follows the parent again.
    if (!isBaseLanguage(editingLanguage)) {
      try {
        course.dropUnchangedVariantText(
          { slideId: box.slideId, layerId: box.layerId, objectId: box.objectId },
          editingLanguage,
        );
      } catch {
        // The box is gone (deleted or undone): nothing to tidy.
      }
    }
  }, [course, editingLanguage]);
  useEffect(() => {
    if (editing === null) leaveBox();
  }, [editing, leaveBox]);

  const startEditing = (id: string) => {
    leaveBox();
    if (slide) {
      editedBox.current = { slideId: slide.id, layerId, objectId: id };
      // Dialects (ADR 0053): typing in a dialect starts its own copy of the words.
      if (!isBaseLanguage(editingLanguage)) {
        course.startVariantText({ slideId: slide.id, layerId, objectId: id }, editingLanguage);
      }
    }
    select([id]);
    setEditing(id);
  };

  const stopEditing = () => {
    setEditing(null);
    surface.current?.focus();
  };

  const fragmentOf = (objectId: string): Y.XmlFragment | null => {
    if (!slide) return null;
    const content = course.object(slide.id, layerId, objectId).get('content') as
      | Y.Map<Y.XmlFragment>
      | undefined;
    return content?.get(editingLanguage) ?? null;
  };

  // While dragging, move the drawn objects directly; the course changes once, on release.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const previews =
      drag?.kind === 'move'
        ? drag.preview
        : drag?.kind === 'resize'
          ? new Map([[drag.id, drag.preview]])
          : new Map<string, Box>();
    // A group's members are drawn inside it (Phase 5): placed from its corner, as it moves.
    const groupBoxes = new Map(
      items
        .filter((item) => item.object.type === 'group')
        .map((item) => [item.object.id, previews.get(item.object.id) ?? item.rect] as const),
    );
    for (const { object, rect, panel } of items) {
      const element = view.objects.get(object.id);
      if (!element) continue;
      const box = previews.get(object.id) ?? rect;
      const group = object.groupId ? groupBoxes.get(object.groupId) : undefined;
      // Inside a panel, an object is placed from the panel's inner corner, in its content.
      element.style.left = `${box.x - (group?.x ?? 0) - (panel?.inner.x ?? 0)}px`;
      element.style.top = `${box.y - (group?.y ?? 0) + (panel?.scroll ?? 0) - (panel?.inner.y ?? 0)}px`;
      element.style.width = `${box.width}px`;
      element.style.height = `${box.height}px`;
    }
  }, [drag, items]);

  const toStage = (event: { clientX: number; clientY: number }): Point => {
    const rect = host.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: (event.clientX - rect.left) / scale, y: (event.clientY - rect.top) / scale };
  };

  const lines = (exclude: Set<string>) =>
    snapLines(
      { x: 0, y: 0, width: stage.width, height: stage.height },
      items.filter((item) => !exclude.has(item.object.id)).map((item) => item.rect),
    );

  const rectOf = (id: string) => items.find((item) => item.object.id === id)?.rect;

  const onDoubleClick = (event: { clientX: number; clientY: number }) => {
    const point = toStage(event);
    // A double-click on a table edits the cell under the pointer (Phase 5).
    const table = pick(point);
    if (table?.object.type === 'table') {
      // The drawn slide takes no pointer events: the cell is found by where it is.
      const cell = [
        ...(viewRef.current?.objects
          .get(table.object.id)
          ?.querySelectorAll<HTMLElement>('[data-cell-id]') ?? []),
      ].find((element) => {
        const rect = element.getBoundingClientRect();
        return (
          event.clientX >= rect.left &&
          event.clientX <= rect.right &&
          event.clientY >= rect.top &&
          event.clientY <= rect.bottom
        );
      });
      const frame = host.current?.getBoundingClientRect();
      // A dialect's table words are typed in the translation table (ADR 0053); an added
      // language types its own, starting from none.
      const addedLanguage =
        editor.textLanguage === editingLanguage && !isBaseLanguage(editingLanguage);
      if (cell?.dataset.cellId && frame && !isBaseLanguage(editingLanguage) && !addedLanguage) {
        notify(t('dialect.cellsInTable'));
        return;
      }
      if (cell?.dataset.cellId && frame && addedLanguage && slide) {
        course.startCellText(
          { slideId: slide.id, layerId, objectId: table.object.id },
          cell.dataset.cellId,
          editingLanguage,
        );
      }
      if (cell?.dataset.cellId && frame) {
        const rect = cell.getBoundingClientRect();
        setEditing(null);
        select([table.object.id]);
        setEditingCell({
          objectId: table.object.id,
          cellId: cell.dataset.cellId,
          box: {
            x: (rect.left - frame.left) / scale,
            y: (rect.top - frame.top) / scale,
            width: rect.width / scale,
            height: rect.height / scale,
          },
        });
      }
      return;
    }
    // A double-click on a group opens it and picks the member under the pointer (Phase 5).
    const member = pickObject(point);
    if (member?.object.groupId && member.object.groupId !== entered) {
      setEntered(member.object.groupId);
      select([member.object.id]);
      return;
    }
    const hit = pick(point);
    if (hit && hasText(hit.object)) startEditing(hit.object.id);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button === 2 && slide) {
      // A right-click acts on what is under it, as in PowerPoint: an object outside the
      // selection becomes the selection, empty space clears it. The menu opens after.
      if (editing) setEditing(null);
      event.currentTarget.focus();
      const hit = pick(toStage(event));
      if (!hit) select([]);
      else if (!selection.includes(hit.object.id)) select([hit.object.id]);
      return;
    }
    if (event.button !== 0 || !slide) return;
    if (editing) setEditing(null);
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus();
    const point = toStage(event);
    // Phase 5: a painter gives its look or movement to the object clicked; empty space stops it.
    const { painter, setPainter } = editor;
    if (painter) {
      const target = pick(point);
      if (target && target.object.id !== painter.from.objectId) {
        const to = { slideId: slide.id, layerId, objectId: target.object.id };
        editor.commit(() =>
          painter.kind === 'format'
            ? paintFormat(course, painter.from, to)
            : paintAnimations(course, painter.from, to),
        );
        select([target.object.id]);
      }
      if (!painter.sticky || !target) setPainter(null);
      return;
    }
    const cropHandle = (event.target as HTMLElement).dataset.cropHandle as Handle | undefined;
    if (cropping && croppedItem && croppedItem.object.type === 'image') {
      if (cropHandle) {
        const window = croppedItem.rect;
        const full = fullPicture(window, croppedItem.object.crop);
        setDrag({
          kind: 'crop',
          id: cropping,
          handle: cropHandle,
          start: point,
          full,
          original: window,
          preview: window,
        });
        return;
      }
      setCropping(null);
    }
    const handle = (event.target as HTMLElement).dataset.handle as Handle | undefined;
    const only = selection.length === 1 ? selection[0] : undefined;
    const original = only ? rectOf(only) : undefined;
    if (handle && only && original) {
      setDrag({ kind: 'resize', id: only, handle, start: point, original, preview: original });
      return;
    }
    const hit = pick(point);
    const adding = event.shiftKey || event.ctrlKey;
    if (!hit) {
      if (!adding) select([]);
      setDrag({ kind: 'marquee', start: point, current: point });
      return;
    }
    const id = hit.object.id;
    let next = selection;
    if (adding) {
      next = selection.includes(id) ? selection.filter((s) => s !== id) : [...selection, id];
    } else if (!selection.includes(id)) {
      next = [id];
    }
    select(next);
    if (!next.includes(id)) return;
    // A group's members are shown moving with it (Phase 5).
    const moving = [...next, ...membersOf(next).map((item) => item.object.id)];
    const originals = new Map(
      moving.flatMap((sid) => {
        const rect = rectOf(sid);
        return rect ? [[sid, rect as Box] as const] : [];
      }),
    );
    setDrag({ kind: 'move', start: point, originals, preview: originals });
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const point = toStage(event);
    const threshold = event.altKey ? 0 : SNAP_PX / scale;
    if (drag.kind === 'marquee') {
      setDrag({ ...drag, current: point });
    } else if (drag.kind === 'move') {
      const dx = point.x - drag.start.x;
      const dy = point.y - drag.start.y;
      const moved = [...drag.originals.values()].map((b) => ({ ...b, x: b.x + dx, y: b.y + dy }));
      const group = bounds(moved);
      const snap = group
        ? snapMove(group, lines(new Set(drag.originals.keys())), threshold)
        : { dx: 0, dy: 0, guides: [] };
      const preview = new Map(
        [...drag.originals].map(([id, b]) => [
          id,
          { ...b, x: b.x + dx + snap.dx, y: b.y + dy + snap.dy },
        ]),
      );
      setGuides(snap.guides);
      setDrag({ ...drag, preview });
    } else if (drag.kind === 'crop') {
      const raw = resize(
        drag.original,
        drag.handle,
        point.x - drag.start.x,
        point.y - drag.start.y,
        event.shiftKey,
      );
      setDrag({ ...drag, preview: cropTo(drag.full, raw).frame });
    } else {
      const raw = resize(
        drag.original,
        drag.handle,
        point.x - drag.start.x,
        point.y - drag.start.y,
        event.shiftKey,
      );
      const snapped = event.shiftKey
        ? { box: raw, guides: [] }
        : snapResize(raw, drag.handle, lines(new Set([drag.id])), threshold);
      setGuides(snapped.guides);
      setDrag({ ...drag, preview: snapped.box });
    }
  };

  const onPointerUp = () => {
    if (!drag || !slide) return;
    if (drag.kind === 'crop') {
      const { frame, crop } = cropTo(drag.full, drag.preview);
      const address = { slideId: slide.id, layerId, objectId: drag.id };
      course.transact(() => {
        course.setObjectFields(address, { crop });
        const stored = rounded(frame);
        course.editGeometry(address, language, { ...stored, y: stored.y + scrollOf(drag.id) });
      });
      setDrag(null);
      return;
    }
    if (drag.kind === 'marquee') {
      const box = boxFrom(drag.start, drag.current);
      if (box.width > 2 || box.height > 2) {
        const inside = items.filter(
          ({ rect }) =>
            rect.x >= box.x &&
            rect.y >= box.y &&
            rect.x + rect.width <= box.x + box.width &&
            rect.y + rect.height <= box.y + box.height,
        );
        select(inside.map((item) => item.object.id));
      }
    } else {
      const changes =
        drag.kind === 'move' ? drag.preview : new Map([[drag.id, drag.preview] as const]);
      const originals =
        drag.kind === 'move' ? drag.originals : new Map([[drag.id, drag.original] as const]);
      const moved = new Set(changes.keys());
      course.transact(() => {
        for (const [id, box] of changes) {
          const before = originals.get(id);
          const after = rounded(box);
          if (!before || (drag.kind === 'move' && insideMoved(id, moved))) continue;
          const changed = Object.fromEntries(
            (['x', 'y', 'width', 'height'] as const)
              .filter((key) => Math.round(before[key]) !== after[key])
              .map((key) => [key, key === 'y' ? after.y + scrollOf(id) : after[key]]),
          );
          if (Object.keys(changed).length) {
            course.editGeometry({ slideId: slide.id, layerId, objectId: id }, language, changed);
          }
        }
      });
    }
    setDrag(null);
    setGuides([]);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // A text box is opening and takes focus in a moment: its keys are not stage commands.
    if (!slide || editing) return;
    // Phase 5: Escape puts a painter down.
    if (editor.painter && event.key === 'Escape') {
      event.preventDefault();
      editor.setPainter(null);
      return;
    }
    if (cropping && (event.key === 'Escape' || event.key === 'Enter')) {
      event.preventDefault();
      setCropping(null);
      return;
    }
    const only = selection.length === 1 ? selection[0] : undefined;
    // From the keyboard, Enter or Space picks the first object; Tab then steps through them.
    const first = items[0];
    if ((event.key === 'Enter' || event.key === ' ') && selection.length === 0 && first) {
      event.preventDefault();
      select([first.object.id]);
      return;
    }
    if ((event.key === 'Enter' || event.key === 'F2') && only) {
      if (hasText(items.find((item) => item.object.id === only)?.object)) {
        event.preventDefault();
        startEditing(only);
      }
      return;
    }
    const step = event.shiftKey ? 10 : 1;
    const nudges: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const nudge = nudges[event.key];
    if (nudge && selection.length > 0 && !event.altKey && !event.ctrlKey) {
      event.preventDefault();
      const moved = new Set(selection);
      course.transact(() => {
        for (const id of selection) {
          const rect = rectOf(id);
          if (!rect || insideMoved(id, moved)) continue;
          course.editGeometry({ slideId: slide.id, layerId, objectId: id }, language, {
            x: Math.round(rect.x + nudge[0]),
            y: Math.round(rect.y + nudge[1] + scrollOf(id)),
          });
        }
      });
    } else if (stageCommand(event)) {
      event.preventDefault();
    } else if (event.key === 'Escape' && selection.length > 0) {
      event.preventDefault();
      select([]);
    } else if (event.key === 'Tab' && selection.length > 0 && items.length > 0) {
      // Tab steps through the objects while one is selected; Escape, then Tab, leaves.
      event.preventDefault();
      const index = items.findIndex((item) => item.object.id === selection.at(-1));
      const next = (index + (event.shiftKey ? -1 : 1) + items.length) % items.length;
      const item = items[next];
      if (item) select([item.object.id]);
    } else if (event.ctrlKey && (event.key === '=' || event.key === '+')) {
      event.preventDefault();
      setZoom(stepZoom(scale, 1));
    } else if (event.ctrlKey && event.key === '-') {
      event.preventDefault();
      setZoom(stepZoom(scale, -1));
    } else if (event.ctrlKey && event.key === '0') {
      event.preventDefault();
      setZoom('fit');
    }
  };

  /** Clipboard, delete, select all and arrange, from the shared table. True when handled. */
  const stageCommand = (event: KeyboardEvent<HTMLDivElement>): boolean => {
    const command = event.key === 'Backspace' ? 'delete' : commandFor(event);
    const actions: Partial<Record<NonNullable<typeof command>, () => void>> = {
      copy: () => copySelection(editor),
      cut: () => cutSelection(editor),
      paste: () => paste(editor),
      duplicate: () => duplicateSelection(editor),
      delete: () => deleteSelection(editor),
      selectAll: () => select(items.map((item) => item.object.id)),
      bringForward: () => arrange(editor, 'forward'),
      sendBackward: () => arrange(editor, 'backward'),
      bringToFront: () => arrange(editor, 'front'),
      sendToBack: () => arrange(editor, 'back'),
      group: () => groupSelection(editor),
      ungroup: () => ungroupSelection(editor),
    };
    const action = command ? actions[command] : undefined;
    if (!action) return false;
    action();
    return true;
  };

  const onWheel = (event: WheelEvent<HTMLDivElement>) => {
    if (!event.ctrlKey) {
      // Over a scrolling panel, the wheel scrolls the panel, so what is in it can be edited.
      const point = toStage(event);
      const panel = items.find(
        (item) => item.object.type === 'panel' && contains(item.rect, point),
      );
      const element = panel && viewRef.current?.objects.get(panel.object.id);
      if (!panel || !element) return;
      const most = Math.max(0, element.scrollHeight - element.clientHeight);
      const now = panelScroll[panel.object.id] ?? 0;
      const next = Math.min(most, Math.max(0, now + event.deltaY / scale));
      if (next === now) return;
      event.preventDefault();
      setPanelScroll((scrolls) => ({ ...scrolls, [panel.object.id]: next }));
      return;
    }
    event.preventDefault();
    setZoom(stepZoom(scale, event.deltaY < 0 ? 1 : -1));
  };

  const selectedBoxes = selection
    .filter((id) => id !== cropping)
    .flatMap((id) => {
      const preview =
        drag?.kind === 'move'
          ? drag.preview.get(id)
          : drag?.kind === 'resize'
            ? drag.preview
            : null;
      const rect = preview ?? rectOf(id);
      return rect ? [{ id, box: rect }] : [];
    });
  const only = selectedBoxes.length === 1 ? selectedBoxes[0] : undefined;
  const names = selection
    .map((id) => items.find((item) => item.object.id === id)?.object.name)
    .filter(Boolean)
    .join(', ');

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      {!editing && (
        <StageToolbar cropping={cropping} onCrop={setCropping} onTextAdded={startEditing} />
      )}
      {text && textEditor && editingItem && hasText(editingItem.object) && slide && (
        <text.TextToolbar
          editor={textEditor}
          boxDirection={editingItem.object.textDirection[language] ?? null}
          courseDirection={current.settings.textDirection[language]}
          onBoxDirection={(direction) =>
            course.setTextDirection(
              { slideId: slide.id, layerId, objectId: editingItem.object.id },
              language,
              direction,
            )
          }
        />
      )}
      <div ref={area} className="relative min-h-0 flex-1 overflow-auto bg-muted" onWheel={onWheel}>
        {slide ? (
          <div
            className="relative"
            style={{
              width: Math.max(areaSize.width, frame.width + MARGIN * 2),
              height: Math.max(areaSize.height, frame.height + MARGIN * 2),
            }}
          >
            <div
              className="absolute bg-white shadow-sm"
              style={{
                left: frame.left,
                top: frame.top,
                width: frame.width,
                height: frame.height,
                // The course's colour roles, for text being edited (cssColour in extensions.ts).
                ...paletteVariables(course.palette()),
              }}
            >
              <div
                ref={host}
                inert
                dir="ltr"
                className="haoua-editor-stage absolute top-0 left-0 origin-top-left"
                style={{
                  width: stage.width,
                  height: stage.height,
                  transform: `scale(${scale})`,
                }}
              />
              {/* Selection, handles, guides and the selection box, in screen pixels. */}
              <ContextMenu>
                <ContextMenuTrigger asChild>
                  <div
                    role="application"
                    aria-label={t('stage.region', {
                      title: slide.title[language] || slide.title.en,
                    })}
                    aria-describedby={instructions}
                    // biome-ignore lint/a11y/noNoninteractiveTabindex: a custom keyboard widget, which is what the application role is for
                    tabIndex={0}
                    className="absolute inset-0 select-none outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                    onPointerCancel={onPointerUp}
                    onKeyDown={onKeyDown}
                    onDoubleClick={onDoubleClick}
                    ref={surface}
                  >
                    {selectedBoxes.map(({ id, box }) => (
                      <div
                        key={id}
                        data-selected={id}
                        className="pointer-events-none absolute outline-2 outline-primary"
                        style={{
                          left: box.x * scale,
                          top: box.y * scale,
                          width: box.width * scale,
                          height: box.height * scale,
                        }}
                      />
                    ))}
                    {only &&
                      HANDLES.map((handle) => (
                        <div
                          key={handle}
                          data-handle={handle}
                          className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-[2px] border border-primary bg-white"
                          style={{
                            ...handlePosition(handle, only.box, scale),
                            cursor: `${handle}-resize`,
                          }}
                        />
                      ))}
                    {only &&
                      !editing &&
                      !cropping &&
                      (() => {
                        const object = items.find((item) => item.object.id === only.id)?.object;
                        return object ? (
                          <PathOverlay
                            object={object}
                            rect={{ ...only.box, rotation: 0 }}
                            language={language}
                            scale={scale}
                            onChange={(pathId, patch) =>
                              editor.commit(() =>
                                course.setMotionPath(
                                  { slideId: slide.id, layerId, objectId: object.id },
                                  pathId,
                                  patch,
                                ),
                              )
                            }
                          />
                        ) : null;
                      })()}
                    {croppedItem &&
                      croppedItem.object.type === 'image' &&
                      (() => {
                        const image = croppedItem.object as ImageObject;
                        const key = resolveMedia(image.media, language);
                        const window = drag?.kind === 'crop' ? drag.preview : croppedItem.rect;
                        const full =
                          drag?.kind === 'crop'
                            ? drag.full
                            : fullPicture(croppedItem.rect, image.crop);
                        return key ? (
                          <CropOverlay
                            full={full}
                            window={window}
                            url={assetUrl(key)}
                            scale={scale}
                          />
                        ) : null;
                      })()}
                    {items.map(({ object, rect }) => {
                      const missing = objectGaps(gaps, object.id, textLanguage);
                      if (missing.length === 0) return null;
                      return (
                        <div
                          key={`gap-${object.id}`}
                          data-gap={object.id}
                          aria-hidden="true"
                          title={describeGaps(missing)}
                          className="absolute flex size-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-warning font-bold text-[11px] text-white shadow-sm"
                          style={{ left: (rect.x + rect.width) * scale, top: rect.y * scale }}
                        >
                          <LanguagesIcon className="size-3" aria-hidden="true" />
                        </div>
                      );
                    })}
                    {items.length === 0 && (
                      // An empty slide or layer says what to do next. It never takes clicks.
                      <p
                        data-empty-slide
                        className="pointer-events-none absolute inset-0 flex items-center justify-center p-8 text-center text-muted-foreground text-sm"
                      >
                        {t(layerId === slide?.base.id ? 'stage.emptySlide' : 'stage.emptyLayer')}
                      </p>
                    )}
                    {guides.map((guide) => (
                      <div
                        key={`${guide.axis}${guide.at}`}
                        data-guide={guide.axis}
                        className="pointer-events-none absolute bg-pink-500"
                        style={
                          guide.axis === 'x'
                            ? { left: guide.at * scale, top: 0, width: 1, height: '100%' }
                            : { top: guide.at * scale, left: 0, height: 1, width: '100%' }
                        }
                      />
                    ))}
                    {drag?.kind === 'marquee' && (
                      <div
                        data-marquee=""
                        className="pointer-events-none absolute border border-primary bg-primary/10"
                        style={(() => {
                          const box = boxFrom(drag.start, drag.current);
                          return {
                            left: box.x * scale,
                            top: box.y * scale,
                            width: box.width * scale,
                            height: box.height * scale,
                          };
                        })()}
                      />
                    )}
                  </div>
                </ContextMenuTrigger>
                <StageMenu
                  onEditText={(() => {
                    const id = selection.length === 1 ? selection[0] : undefined;
                    const object = items.find((item) => item.object.id === id)?.object;
                    return id && hasText(object) ? () => startEditing(id) : null;
                  })()}
                  onSelectAll={() => select(items.map((item) => item.object.id))}
                />
              </ContextMenu>
              {editingCell &&
                text &&
                slide &&
                (() => {
                  const table = items.find(
                    (item) => item.object.id === editingCell.objectId,
                  )?.object;
                  if (table?.type !== 'table') return null;
                  let fragment: Y.XmlFragment;
                  try {
                    // An added language's own words; English's or Arabic's otherwise.
                    fragment = course.cellFragment(
                      { slideId: slide.id, layerId, objectId: table.id },
                      editingCell.cellId,
                      editor.textLanguage === editingLanguage ? editingLanguage : language,
                    );
                  } catch {
                    return null;
                  }
                  return (
                    <text.TextEditor
                      key={`${editingCell.cellId}-${language}`}
                      fragment={fragment}
                      box={editingCell.box}
                      scale={scale}
                      style={{ ...table.style, fill: null, stroke: null, strokeWidth: 0 }}
                      font={textFonts(current, current.settings.fonts[language])}
                      language={language}
                      dir={current.settings.textDirection[language]}
                      variableLabel={(id) => variableLabel(current, id, editor.details)}
                      undo={undo}
                      onExit={() => {
                        setEditingCell(null);
                        surface.current?.focus();
                      }}
                      onReady={setTextEditor}
                    />
                  );
                })()}
              {editingItem &&
                hasText(editingItem.object) &&
                (() => {
                  const fragment = fragmentOf(editingItem.object.id);
                  const object = editingItem.object;
                  return fragment ? (
                    text ? (
                      <text.TextEditor
                        key={`${object.id}-${editingLanguage}`}
                        fragment={fragment}
                        box={editingItem.rect}
                        scale={scale}
                        style={object.style}
                        // As the stage draws it: a language button in its language's fonts.
                        font={
                          languageButtonFonts(current, slide).get(object.id)?.font ??
                          textFonts(current, current.settings.fonts[language])
                        }
                        language={language}
                        dir={
                          object.textDirection[language] ?? current.settings.textDirection[language]
                        }
                        variableLabel={(id) => variableLabel(current, id, editor.details)}
                        undo={undo}
                        onExit={stopEditing}
                        onReady={setTextEditor}
                      />
                    ) : null
                  ) : null;
                })()}
            </div>
          </div>
        ) : (
          <p className="absolute inset-0 flex items-center justify-center text-muted-foreground">
            {t('stage.empty')}
          </p>
        )}
      </div>
      <p id={instructions} className="sr-only">
        {t('stage.instructions')}
      </p>
      <p className="sr-only" aria-live="polite">
        {names ? t('stage.selected', { names }) : ''}
      </p>
      <div className="flex h-9 shrink-0 items-center justify-end gap-1 border-t bg-background px-2 text-sm">
        {(() => {
          const needing = items.filter(
            ({ object }) => objectGaps(gaps, object.id, textLanguage).length > 0,
          );
          if (needing.length === 0) return null;
          return (
            <p className="me-auto truncate text-warning text-xs" data-gap-summary="">
              {t('gaps.stageNeeds', {
                language: languageName(editor.current, textLanguage),
                names: needing.map(({ object }) => object.name).join(', '),
              })}
            </p>
          );
        })()}
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={t('stage.zoomOut')}
          title={t('stage.zoomOutHint')}
          onClick={() => setZoom(stepZoom(scale, -1))}
        >
          <MinusIcon aria-hidden="true" />
        </Button>
        <span className="w-12 text-center tabular-nums" aria-live="polite">
          {t('stage.zoomPercent', { percent: Math.round(scale * 100) })}
        </span>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={t('stage.zoomIn')}
          title={t('stage.zoomInHint')}
          onClick={() => setZoom(stepZoom(scale, 1))}
        >
          <PlusIcon aria-hidden="true" />
        </Button>
        <Button
          size="sm"
          variant={zoom === 'fit' ? 'secondary' : 'ghost'}
          title={t('stage.fitHint')}
          onClick={() => setZoom('fit')}
        >
          {t('stage.fit')}
        </Button>
      </div>
    </div>
  );
}

function handlePosition(handle: Handle, box: Box, scale: number) {
  const x = handle.includes('w')
    ? box.x
    : handle.includes('e')
      ? box.x + box.width
      : box.x + box.width / 2;
  const y = handle.includes('n')
    ? box.y
    : handle.includes('s')
      ? box.y + box.height
      : box.y + box.height / 2;
  return { left: x * scale, top: y * scale };
}

/** `--haoua-role-primary: #1E40AF` and the rest, as inline CSS custom properties. */
function paletteVariables(palette: Palette): CSSProperties {
  return Object.fromEntries(
    COLOUR_ROLES.map((role) => [`--haoua-role-${role}`, palette[role]]),
  ) as CSSProperties;
}
