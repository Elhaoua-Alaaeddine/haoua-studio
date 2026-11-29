import {
  type CourseClip,
  copyLayers,
  copyObjects,
  copySlides,
  type PasteReport,
  pasteBank,
  pasteLayers,
  pasteObjects,
  pasteSlides,
} from '@haoua/schema';
import { t } from '../i18n';
import { deleteSlide } from '../slides/slide-commands';
import type { Editor } from './editor-context';

/** Each paste onto the slide something was copied from steps this far further. */
const NUDGE = 24;

/**
 * The editor's clipboard, for this window. A copy is a snapshot, so pasting works after the
 * original was cut, as often as wanted, each time with new IDs, and since stage W (ADR 0027) in
 * another project opened after it: the copy's pictures and recordings are read when copying, so
 * they can be stored in that project.
 */
let clipboard: {
  clip: CourseClip;
  slideId: string;
  layerId: string;
  pastes: number;
  /** The files of the copy's pictures and recordings, by asset key; null where unreadable. */
  files: Promise<Map<string, Uint8Array | null>>;
  /** Where the report was shown already: said once per copy and place (stage AC). */
  reported: Set<string>;
} | null = null;

/** What a paste couldn't keep or had to change, for the paste report. */
export interface PasteOutcome {
  report: PasteReport;
  /** Pictures and recordings whose files couldn't be brought, by file name. */
  missingFiles: string[];
  /** From another project. */
  fromElsewhere: boolean;
}

const reportListeners = new Set<(outcome: PasteOutcome) => void>();

/** Calls `listener` after a paste with something to report. */
export function onPasteReport(listener: (outcome: PasteOutcome) => void): () => void {
  reportListeners.add(listener);
  return () => reportListeners.delete(listener);
}

/** Forgets what was copied (tests). */
export function clearClipboard(): void {
  clipboard = null;
}

export function hasClip(kind?: CourseClip['kind']): boolean {
  return !!clipboard && (!kind || clipboard.clip.kind === kind);
}

function hold(editor: Editor, clip: CourseClip, slideId: string, layerId: string): void {
  const { platform } = editor;
  const files = Promise.all(
    clip.assets.map(async (asset): Promise<[string, Uint8Array | null]> => {
      try {
        return [asset.key, await platform.readAssetBytes(asset.key)];
      } catch {
        return [asset.key, null];
      }
    }),
  ).then((entries) => new Map(entries));
  clipboard = { clip, slideId, layerId, pastes: 0, files, reported: new Set() };
}

// Objects -------------------------------------------------------------------------------------

export function copySelection(editor: Editor): boolean {
  const { course, slideId, layerId, selection } = editor;
  if (!slideId || selection.length === 0) return false;
  hold(editor, copyObjects(course, slideId, layerId, selection), slideId, layerId);
  return true;
}

export function deleteSelection(editor: Editor): void {
  const { course, slideId, layerId, selection, select, commit } = editor;
  if (!slideId || selection.length === 0) return;
  commit(() =>
    course.transact(() => {
      for (const objectId of selection) {
        // A group's members go with it (Phase 5): skip one already gone.
        if (course.hasObject({ slideId, layerId, objectId })) {
          course.removeObject({ slideId, layerId, objectId });
        }
      }
    }),
  );
  select([]);
}

/**
 * Groups the selected objects (Phase 5, ADR 0041): the group is then selected. Says why when
 * they can't be grouped.
 */
export function groupSelection(editor: Editor): void {
  const { course, slideId, layerId, selection, select, commit, notify } = editor;
  if (!slideId || selection.length < 2) {
    notify(t('group.needTwo'), 'problem');
    return;
  }
  try {
    select([commit(() => course.groupObjects(slideId, layerId, selection))]);
  } catch {
    notify(t('group.cant'), 'problem');
  }
}

/** Ungroups each selected group; its members are then selected. */
export function ungroupSelection(editor: Editor): void {
  const { course, slideId, layerId, selection, select, commit, current } = editor;
  if (!slideId) return;
  const slide = current.slides.find((s) => s.id === slideId);
  const layer = slide ? [slide.base, ...slide.layers].find((l) => l.id === layerId) : undefined;
  const groups = selection.filter(
    (id) => layer?.objects.find((o) => o.id === id)?.type === 'group',
  );
  if (groups.length === 0) return;
  const members = layer?.objects.filter((o) => o.groupId && groups.includes(o.groupId)) ?? [];
  commit(() =>
    course.transact(() => {
      for (const objectId of groups) course.ungroup({ slideId, layerId, objectId });
    }),
  );
  select(members.map((o) => o.id));
}

export function cutSelection(editor: Editor): void {
  if (copySelection(editor)) deleteSelection(editor);
}

/**
 * Brings the copy's pictures and recordings this project doesn't have: their files, then their
 * records. Returns the keys they were stored under and the names of any that couldn't be.
 */
async function bringFiles(
  editor: Editor,
  held: NonNullable<typeof clipboard>,
): Promise<{ assetKeys: Map<string, string>; missingFiles: string[] }> {
  const { course, platform } = editor;
  const assetKeys = new Map<string, string>();
  const missingFiles: string[] = [];
  const wanted = held.clip.assets.filter((asset) => !course.roots.assets.has(asset.key));
  if (!wanted.length) return { assetKeys, missingFiles };
  const files = await held.files;
  for (const asset of wanted) {
    const bytes = files.get(asset.key);
    try {
      if (!bytes) throw new Error('unreadable');
      const stored = await platform.importAssetBytes(bytes, asset.name);
      course.registerAsset({ ...asset, ...stored });
      if (stored.key !== asset.key) assetKeys.set(asset.key, stored.key);
    } catch {
      missingFiles.push(asset.name);
    }
  }
  return { assetKeys, missingFiles };
}

/**
 * Pastes what was copied: objects onto the slide and layer being edited (nudged when that is
 * where they came from), layers onto the slide being edited, slides after the current one.
 * From another project, its pictures and recordings come too, and the paste report says what
 * was merged, changed or couldn't be kept.
 */
export async function paste(
  editor: Editor,
  /**
   * Phase 5: slides go into this bank (questions only), or into a new bank named after the one
   * they were copied from. Without it, into the bank of the slide being edited, if any.
   */
  into?: { bankId: string } | 'newBank',
): Promise<void> {
  const { course, slideId, layerId, select, selectSlide, selectLayer, commit } = editor;
  if (!clipboard) return;
  const held = clipboard;
  if (held.clip.kind !== 'slides' && !slideId) return;
  const { assetKeys, missingFiles } = await bringFiles(editor, held);
  const options = { assetKeys };
  let report: PasteReport;
  if (held.clip.kind === 'slides') {
    const bankId =
      into && into !== 'newBank' ? into.bankId : slideId ? course.bankOf(slideId) : null;
    const pasted = commit(() =>
      into === 'newBank'
        ? pasteBank(course, held.clip, options)
        : pasteSlides(course, held.clip, bankId ? null : slideId, {
            ...options,
            ...(bankId ? { bankId } : {}),
          }),
    );
    report = pasted.report;
    const last = pasted.ids.at(-1);
    if (last) selectSlide(last);
  } else if (held.clip.kind === 'layers') {
    const target = slideId as string;
    const pasted = commit(() => pasteLayers(course, held.clip, target, options));
    report = pasted.report;
    const last = pasted.ids.at(-1);
    if (last) selectLayer(last);
  } else {
    const target = slideId as string;
    const same = held.slideId === target && held.layerId === layerId;
    if (same) held.pastes += 1;
    const offset = same ? NUDGE * held.pastes : 0;
    const pasted = commit(() =>
      pasteObjects(course, held.clip, target, layerId, offset, {
        ...options,
        otherSlide: held.slideId !== target,
      }),
    );
    report = pasted.report;
    select(pasted.ids);
  }
  const fromElsewhere = held.clip.courseId !== String(course.roots.meta.get('courseId') ?? '');
  const worthSaying =
    report.dropped.length > 0 ||
    missingFiles.length > 0 ||
    (fromElsewhere &&
      (report.variablesAdded.length > 0 ||
        report.variablesMatched.length > 0 ||
        report.detailsAdded.length > 0 ||
        report.detailsMatched.length > 0 ||
        report.renumbered.length > 0));
  // The same copy pasted again into the same place says the same thing: once is enough (stage
  // AC: pasting one button three times opened the same report three times).
  const place = `${slideId ?? ''}/${layerId ?? ''}`;
  if (worthSaying && !held.reported.has(place)) {
    held.reported.add(place);
    for (const listener of reportListeners) listener({ report, missingFiles, fromElsewhere });
  }
}

/** Ctrl+D: a copy next to the original, without touching the clipboard. */
export function duplicateSelection(editor: Editor): void {
  const { course, slideId, layerId, selection, select, commit } = editor;
  if (!slideId || selection.length === 0) return;
  const clip = copyObjects(course, slideId, layerId, selection);
  select(commit(() => pasteObjects(course, clip, slideId, layerId, NUDGE)).ids);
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
  hold(editor, copySlides(course, [slideId]), slideId, '');
  return true;
}

/** Phase 5: copies a bank's questions, with its title, to paste as a bank anywhere. */
export function copyBank(editor: Editor, bankId: string): boolean {
  const { course } = editor;
  const ids = course.bankSlideIds(bankId);
  if (!ids.length) return false;
  hold(editor, copySlides(course, ids), ids[0] as string, '');
  return true;
}

/** Phase 5: what was copied came from a question bank, so it can be pasted as one. */
export function hasBankClip(): boolean {
  return !!clipboard && clipboard.clip.kind === 'slides' && clipboard.clip.banks.length > 0;
}

export function cutSlide(editor: Editor): void {
  const { course, slideId, selectSlide, commit } = editor;
  if (!slideId || !copySlide(editor)) return;
  selectSlide(commit(() => deleteSlide(course, slideId)));
}

// Layers (stage W) ----------------------------------------------------------------------------

export function copyLayer(editor: Editor, layerId: string): boolean {
  const { course, slideId } = editor;
  if (!slideId || layerId === course.baseLayerId(slideId)) return false;
  hold(editor, copyLayers(course, slideId, [layerId]), slideId, layerId);
  return true;
}
