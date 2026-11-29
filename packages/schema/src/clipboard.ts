import {
  type Action,
  type Asset,
  BUILT_IN_VARIABLES,
  type Condition,
  type LocalizedText,
  type Slide,
  type Trigger,
  type TriggerEvent,
  type VariableType,
  type VariableValue,
} from '@haoua/course-format';
import * as Y from 'yjs';
import { cloneWithIds, collectEntityIds } from './clone';
import type { CourseDoc } from './course-doc';
import { type Detail, PLACEHOLDER, readDetails } from './details';
import { toCourseJson } from './export';
import { readLocalized } from './localized';
import { getEntity, getString, requireArray, requireEntity, type YEntity } from './roots';
import { nextSegmentCode, slideCodePrefix } from './script';

/**
 * Copy and paste (stage F15), within a project and, since stage W (ADR 0027), between projects.
 * What was copied is a snapshot in a scratch document of its own, so it can be pasted after the
 * original changed or was deleted (cut), as often as wanted, each time with new IDs, and after
 * another project has been opened.
 *
 * It carries what its parts refer to outside themselves: the course's variables and company
 * details it uses (merged by name into the course it is pasted into), its pictures' and
 * recordings' asset records (the editor brings the files), a slide's or layer's script segments
 * and recordings, and the triggers that start from copied objects. Colour roles stay roles, so
 * the pasted parts take the target course's colours.
 */
export type ClipKind = 'objects' | 'slides' | 'layers';

export interface ClipVariable {
  id: string;
  name: string;
  type: VariableType;
  defaultValue: VariableValue;
}

export class CourseClip {
  private constructor(
    readonly kind: ClipKind,
    private readonly doc: Y.Doc,
    /** The course it was copied from. */
    readonly courseId: string,
    /** The course variables and company details it refers to. */
    readonly variables: readonly ClipVariable[],
    readonly details: readonly Detail[],
    /** The pictures and recordings it shows or plays, by asset record. */
    readonly assets: readonly Asset[],
  ) {}

  /** The copied objects, slides or layers, in order. */
  get items(): YEntity[] {
    return this.doc.getArray<YEntity>('items').toArray();
  }

  /** Script segments that come with copied slides and layers. */
  get segments(): YEntity[] {
    return this.doc.getArray<YEntity>('segments').toArray();
  }

  /** Recordings (voiceover clips) that come with copied slides and layers. */
  get recordings(): YEntity[] {
    return this.doc.getArray<YEntity>('recordings').toArray();
  }

  /** The layer's triggers that start from copied objects. */
  get triggers(): YEntity[] {
    return this.doc.getArray<YEntity>('triggers').toArray();
  }

  /** Phase 5: the question banks copied slides came from, with their titles. */
  get banks(): Array<{ id: string; title: LocalizedText }> {
    return [...this.doc.getMap<LocalizedText>('banks').entries()].map(([id, title]) => ({
      id,
      title,
    }));
  }

  static of(
    course: CourseDoc,
    kind: ClipKind,
    parts: {
      items: YEntity[];
      segments?: YEntity[];
      recordings?: YEntity[];
      triggers?: YEntity[];
    },
  ): CourseClip {
    const doc = new Y.Doc();
    const all: YEntity[] = [];
    for (const name of ['items', 'segments', 'recordings', 'triggers'] as const) {
      const entities = parts[name] ?? [];
      all.push(...entities);
      // Same IDs in the snapshot; fresh ones are made at paste time.
      doc.getArray<YEntity>(name).push(entities.map((e) => cloneWithIds(e, new Map()) as YEntity));
    }
    const used = referencedStrings(all);
    const variables = course.variableIds().flatMap((id): ClipVariable[] => {
      if (!used.ids.has(id)) return [];
      const variable = course.roots.variables.get(id) as YEntity;
      return [
        {
          id,
          name: getString(variable, 'name'),
          type: getString(variable, 'type') as VariableType,
          defaultValue: variable.get('defaultValue') as VariableValue,
        },
      ];
    });
    const details = readDetails(course.doc).filter(
      (detail) => used.ids.has(detail.id) || used.placeholders.has(detail.name),
    );
    const assets = [...course.roots.assets.values()].filter(
      (asset): asset is Asset =>
        !!asset && typeof asset === 'object' && used.ids.has((asset as Asset).key),
    );
    // Phase 5: copied bank questions bring their bank's title, to paste as a bank.
    for (const item of parts.items) {
      const bankId = item.get('bankId');
      const bank = typeof bankId === 'string' ? course.roots.banks.get(bankId) : undefined;
      if (bank && typeof bankId === 'string') {
        doc.getMap('banks').set(bankId, readLocalized(getEntity(bank, 'title')));
      }
    }
    const courseId = getString(course.roots.meta, 'courseId');
    return new CourseClip(kind, doc, courseId, variables, details, assets);
  }
}

/** Every string inside entities, attributes of rich text included, and the `{Name}`s in them. */
function referencedStrings(entities: YEntity[]): { ids: Set<string>; placeholders: Set<string> } {
  const ids = new Set<string>();
  const placeholders = new Set<string>();
  const text = (value: string) => {
    for (const match of value.matchAll(PLACEHOLDER)) placeholders.add(match[1] as string);
  };
  const walk = (value: unknown): void => {
    if (typeof value === 'string') {
      ids.add(value);
      text(value);
    } else if (value instanceof Y.XmlText) {
      text(value.toString());
    } else if (value instanceof Y.XmlElement) {
      for (const attribute of Object.values(value.getAttributes())) walk(attribute);
      for (const child of value.toArray()) walk(child);
    } else if (value instanceof Y.XmlFragment) {
      for (const child of value.toArray()) walk(child);
    } else if (value instanceof Y.Map) {
      for (const [key, child] of value.entries()) {
        ids.add(key);
        walk(child);
      }
    } else if (value instanceof Y.Array) {
      for (const child of value.toArray()) walk(child);
    } else if (Array.isArray(value)) {
      for (const child of value) walk(child);
    } else if (value && typeof value === 'object') {
      for (const child of Object.values(value)) walk(child);
    }
  };
  for (const entity of entities) walk(entity);
  return { ids, placeholders };
}

// Copying ------------------------------------------------------------------------------------

export function copyObjects(
  course: CourseDoc,
  slideId: string,
  layerId: string,
  objectIds: string[],
): CourseClip {
  // A group comes with its members (Phase 5).
  const all = course.objectIds(slideId, layerId);
  const wanted = new Set(objectIds);
  for (const id of all) {
    const groupId = course.object(slideId, layerId, id).get('groupId');
    if (typeof groupId === 'string' && wanted.has(groupId)) wanted.add(id);
  }
  // Keep the stacking order of the slide, whatever order they were picked in.
  const ordered = all.filter((id) => wanted.has(id));
  const copied = new Set(ordered);
  // Their own triggers come along, as in Storyline: the ones that start from them.
  const triggers = course.triggerIds(slideId, layerId).flatMap((id) => {
    const trigger = getEntity(requireEntity(course.layer(slideId, layerId), 'triggers', 't'), id);
    const subject = trigger ? eventObject(trigger.get('event') as TriggerEvent) : null;
    return trigger && subject && copied.has(subject) ? [trigger] : [];
  });
  return CourseClip.of(course, 'objects', {
    items: ordered.map((id) => course.object(slideId, layerId, id)),
    triggers,
  });
}

/** The object a trigger's event is about, if any. */
function eventObject(event: TriggerEvent | undefined): string | null {
  if (!event) return null;
  if (event.type === 'click') return event.target.kind === 'object' ? event.target.objectId : null;
  if (event.type === 'stateChange' || event.type === 'panelEnd' || event.type === 'mediaEnd') {
    return event.objectId;
  }
  return null;
}

export function copySlides(course: CourseDoc, slideIds: string[]): CourseClip {
  // Bank questions (Phase 5) after the course's slides, bank by bank.
  const ordered = [
    ...course.slideIds(),
    ...course.bankIds().flatMap((bankId) => course.bankSlideIds(bankId)),
  ].filter((id) => slideIds.includes(id));
  return CourseClip.of(course, 'slides', {
    items: ordered.map((id) => course.slide(id)),
    // Their script and recordings come along (stage W).
    segments: ordered.flatMap((id) => course.segmentIds(id).map((s) => course.segment(s))),
    recordings: ordered.flatMap((id) =>
      course.clips(id).map((clip) => course.roots.clips.get(clip.id) as YEntity),
    ),
  });
}

/**
 * Copies layers of a slide (stage W) with their objects, triggers and recordings, and the
 * script segments those recordings speak or that belong to the layers.
 */
export function copyLayers(course: CourseDoc, slideId: string, layerIds: string[]): CourseClip {
  const ordered = course.layerIds(slideId).filter((id) => layerIds.includes(id));
  const clips = course.clips(slideId).filter((clip) => ordered.includes(clip.layerId));
  const spoken = new Set(clips.flatMap((clip) => clip.codes));
  const segments = course.segmentIds(slideId).filter((id) => {
    const segment = course.segment(id);
    return (
      spoken.has(getString(segment, 'code')) ||
      ordered.includes(getString(segment, 'layerId', '\0'))
    );
  });
  return CourseClip.of(course, 'layers', {
    items: ordered.map((id) => course.layer(slideId, id)),
    segments: segments.map((id) => course.segment(id)),
    recordings: clips.map((clip) => course.roots.clips.get(clip.id) as YEntity),
  });
}

// Pasting ------------------------------------------------------------------------------------

/** A reference a paste couldn't keep: what pointed at something the course doesn't have. */
export interface DroppedReference {
  slideId: string;
  layerId: string;
  /** The trigger as pasted, before anything was taken off it. */
  trigger: Trigger;
  /** The whole trigger (its event points nowhere), one action, or one condition. */
  part: 'trigger' | 'action' | 'condition';
  index: number;
}

export interface PasteReport {
  dropped: DroppedReference[];
  /** Variables the course didn't have, added; and ones it had by that name, used instead. */
  variablesAdded: string[];
  variablesMatched: string[];
  detailsAdded: string[];
  detailsMatched: string[];
  /** Reporting IDs the course already used, changed to the next free one. */
  renumbered: Array<{ from: string; to: string }>;
}

export interface PasteOptions {
  /** Assets the editor stored in this project under a key other than the copy's. */
  assetKeys?: ReadonlyMap<string, string>;
  /** Objects pasted onto another slide than the one they were copied from (stage AC). */
  otherSlide?: boolean;
  /**
   * Phase 5: paste question slides into this bank. Without it, slides go in the slide list,
   * bank questions included.
   */
  bankId?: string;
}

export interface Pasted {
  ids: string[];
  report: PasteReport;
}

function emptyReport(): PasteReport {
  return {
    dropped: [],
    variablesAdded: [],
    variablesMatched: [],
    detailsAdded: [],
    detailsMatched: [],
    renumbered: [],
  };
}

/** Fresh IDs for every entity in the clip, and the course's own for its variables and details. */
function pasteIds(
  course: CourseDoc,
  clip: CourseClip,
  report: PasteReport,
  options: PasteOptions,
): Map<string, string> {
  const entities = [...clip.items, ...clip.segments, ...clip.recordings, ...clip.triggers];
  const ids = new Map(
    entities.flatMap((item) => collectEntityIds(item)).map((id) => [id, course.newEntityId()]),
  );
  // Pictures and recordings stored under another key in this project, if any.
  for (const [from, to] of options.assetKeys ?? []) ids.set(from, to);
  const names = () => [
    ...course.variableIds().map((id) => course.variableName(id).toLowerCase()),
    ...course.details().map((detail) => detail.name.toLowerCase()),
  ];
  const free = (name: string) => {
    let candidate = name;
    for (let n = 2; names().includes(candidate.toLowerCase()); n++) candidate = `${name} ${n}`;
    return candidate;
  };
  for (const variable of clip.variables) {
    if (course.roots.variables.has(variable.id)) continue;
    const same = course
      .variableIds()
      .find(
        (id) =>
          course.variableName(id).toLowerCase() === variable.name.toLowerCase() &&
          getString(course.roots.variables.get(id) as YEntity, 'type') === variable.type,
      );
    if (same) {
      ids.set(variable.id, same);
      report.variablesMatched.push(variable.name);
    } else {
      const name = free(variable.name);
      const id = course.addVariable({
        name,
        type: variable.type,
        defaultValue: variable.defaultValue,
      });
      ids.set(variable.id, id);
      report.variablesAdded.push(name);
    }
  }
  for (const detail of clip.details) {
    if (course.roots.details.has(detail.id)) continue;
    const same = course.details().find((d) => d.name === detail.name);
    if (same) {
      ids.set(detail.id, same.id);
      report.detailsMatched.push(detail.name);
    } else if (!names().includes(detail.name.toLowerCase())) {
      ids.set(detail.id, course.addDetail(detail.name, detail.value));
      report.detailsAdded.push(detail.name);
    }
  }
  return ids;
}

/**
 * Script codes the course doesn't use yet, before anything is cloned: a code that is taken
 * gets the next free one under the prefix of the slide it lands on (by its place, from 1), and
 * recordings and objects that start with that segment follow it.
 */
function renameCodes(
  course: CourseDoc,
  clip: CourseClip,
  ids: Map<string, string>,
  placeOf: (sourceSlideId: string) => number,
): void {
  const taken = new Set(course.segmentCodes());
  for (const segment of clip.segments) {
    const code = getString(segment, 'code');
    if (!taken.has(code)) {
      taken.add(code);
      continue;
    }
    const fresh = nextSegmentCode(slideCodePrefix(placeOf(getString(segment, 'slideId'))), taken);
    taken.add(fresh);
    ids.set(code, fresh);
  }
}

function insertScript(
  course: CourseDoc,
  clip: CourseClip,
  ids: Map<string, string>,
  slideOf: (sourceSlideId: string) => string,
  layerOf: (sourceLayerId: string) => string,
): void {
  for (const segment of clip.segments) {
    const id = ids.get(getString(segment, 'id')) ?? course.newEntityId();
    const copy = cloneWithIds(segment, ids) as YEntity;
    copy.set('slideId', slideOf(getString(segment, 'slideId')));
    course.roots.segments.set(id, copy);
    course.roots.segmentOrder.push([id]);
  }
  for (const recording of clip.recordings) {
    const id = ids.get(getString(recording, 'id')) ?? course.newEntityId();
    const copy = cloneWithIds(recording, ids) as YEntity;
    copy.set('slideId', slideOf(getString(recording, 'slideId')));
    copy.set('layerId', layerOf(getString(recording, 'layerId')));
    course.roots.clips.set(id, copy);
  }
}

/** A pasted question whose reporting ID the course already uses gets the next free one. */
function renumberIfTaken(course: CourseDoc, slideId: string, report: PasteReport): void {
  const question = getEntity(course.slide(slideId), 'question');
  if (!question) return;
  const from = getString(question, 'reportingId');
  if (!course.questionReportingIds(slideId).includes(from)) return;
  course.renumberQuestion(slideId);
  report.renumbered.push({ from, to: getString(question, 'reportingId') });
}

/**
 * Takes off what pasted triggers point at that isn't there: an action or condition on a
 * slide, layer, object or variable the course or slide doesn't have, or the whole trigger
 * when its event does. Each is listed in the report.
 */
function dropBroken(
  course: CourseDoc,
  slideId: string,
  layerId: string,
  triggerIds: readonly string[],
  report: PasteReport,
): void {
  const slide = toCourseJson(course.doc).slides.find((s) => s.id === slideId) as Slide;
  const objects = new Set([slide.base, ...slide.layers].flatMap((l) => l.objects.map((o) => o.id)));
  const layers = new Set(slide.layers.map((l) => l.id));
  const slides = new Set(course.slideIds());
  const variables = new Set([...course.variableIds(), ...Object.values(BUILT_IN_VARIABLES)]);
  const layer = [slide.base, ...slide.layers].find((l) => l.id === layerId);
  const paths = new Map(
    [slide.base, ...slide.layers].flatMap((l) =>
      l.objects.map((o) => [o.id, new Set((o.paths ?? []).map((p) => p.id))] as const),
    ),
  );
  const eventOk = (event: TriggerEvent) => {
    const subject = eventObject(event);
    if (subject) return objects.has(subject);
    if (event.type === 'variableChange') return variables.has(event.variableId);
    if (event.type === 'cuePoint') return true;
    return true;
  };
  const actionOk = (action: Action) => {
    switch (action.type) {
      case 'jumpToSlide':
        return action.target.kind !== 'slide' || slides.has(action.target.slideId);
      case 'showLayer':
      case 'hideLayer':
        return layers.has(action.layerId);
      case 'showObject':
      case 'hideObject':
      case 'changeState':
      case 'playMedia':
      case 'stopMedia':
      case 'emphasise':
        return objects.has(action.objectId);
      case 'movePath':
        return !!paths.get(action.objectId)?.has(action.pathId);
      case 'setVariable':
        return variables.has(action.variableId);
      default:
        return true;
    }
  };
  const conditionOk = (condition: Condition) =>
    condition.kind === 'state'
      ? objects.has(condition.objectId)
      : variables.has(condition.variableId);
  for (const triggerId of triggerIds) {
    const trigger = layer?.triggers.find((t) => t.id === triggerId);
    if (!trigger) continue;
    const drop = (part: DroppedReference['part'], index: number) =>
      report.dropped.push({ slideId, layerId, trigger, part, index });
    if (!eventOk(trigger.event)) {
      drop('trigger', 0);
      course.removeTrigger(slideId, layerId, triggerId);
      continue;
    }
    const actions = trigger.actions.filter((action, index) => {
      if (actionOk(action)) return true;
      drop('action', index);
      return false;
    });
    const conditions = trigger.conditions.filter((condition, index) => {
      if (conditionOk(condition)) return true;
      drop('condition', index);
      return false;
    });
    if (actions.length === 0) {
      course.removeTrigger(slideId, layerId, triggerId);
    } else if (
      actions.length !== trigger.actions.length ||
      conditions.length !== trigger.conditions.length
    ) {
      course.updateTrigger(slideId, layerId, triggerId, { actions, conditions });
    }
  }
}

/** Every trigger of a slide, layer by layer. */
function slideTriggers(course: CourseDoc, slideId: string): Array<[string, string[]]> {
  return [course.baseLayerId(slideId), ...course.layerIds(slideId)].map((layerId) => [
    layerId,
    course.triggerIds(slideId, layerId),
  ]);
}

/**
 * Pastes copied objects on top of the layer, `offset` pixels down and right of where they
 * were (PowerPoint's nudge when pasting onto the same slide), with the triggers that start
 * from them.
 */
export function pasteObjects(
  course: CourseDoc,
  clip: CourseClip,
  slideId: string,
  layerId: string,
  offset: number,
  options: PasteOptions = {},
): Pasted {
  const report = emptyReport();
  if (clip.kind !== 'objects') return { ids: [], report };
  return course.transact(() => {
    const layer = course.layer(slideId, layerId);
    const objects = requireEntity(layer, 'objects', 'objects');
    const order = requireArray<string>(layer, 'objectOrder', 'object order');
    const ids = pasteIds(course, clip, report, options);
    const added: string[] = [];
    for (const item of clip.items) {
      // A copy not yet in a document can't be read: its new ID comes from the map.
      const id = ids.get(getString(item, 'id')) ?? course.newEntityId();
      const copy = cloneWithIds(item, ids) as YEntity;
      // Out of a scrolling panel that didn't come along (stage S).
      const panel = copy.get('panelId');
      if (typeof panel === 'string' && !objects.has(panel) && !added.includes(panel)) {
        copy.delete('panelId');
      }
      // Out of a group that didn't come along (Phase 5).
      const group = copy.get('groupId');
      const groupComes = clip.items.some(
        (other) => (ids.get(getString(other, 'id')) ?? '') === group,
      );
      if (typeof group === 'string' && !objects.has(group) && !groupComes) {
        copy.delete('groupId');
      }
      objects.set(id, copy);
      order.push([id]);
      if (offset) nudge(copy, offset);
      // On another slide, a copy follows the shared position in Arabic too (stage AC: copies of
      // a template button kept its own Arabic place and stacked there, out of the author's
      // sight); Mirror for Arabic places it, and the check says when it is still to do.
      if (options.otherSlide) {
        const geometry = getEntity(copy, 'geometry');
        geometry?.delete('ar');
      }
      added.push(id);
    }
    const triggers = requireEntity(layer, 'triggers', 'triggers');
    const triggerOrder = requireArray<string>(layer, 'triggerOrder', 'trigger order');
    const pastedTriggers = clip.triggers.map((trigger) => {
      const id = ids.get(getString(trigger, 'id')) ?? course.newEntityId();
      triggers.set(id, cloneWithIds(trigger, ids) as YEntity);
      triggerOrder.push([id]);
      return id;
    });
    dropBroken(course, slideId, layerId, pastedTriggers, report);
    return { ids: added, report };
  });
}

function nudge(copy: YEntity, offset: number): void {
  const geometry = requireEntity(copy, 'geometry', 'object geometry');
  for (const key of ['base', 'en', 'ar']) {
    const rect = geometry.get(key) as { x?: number; y?: number } | undefined;
    if (!rect) continue;
    geometry.set(key, {
      ...rect,
      ...(rect.x !== undefined ? { x: rect.x + offset } : {}),
      ...(rect.y !== undefined ? { y: rect.y + offset } : {}),
    });
  }
}

/**
 * Pastes copied slides after `afterSlideId` (at the end when null), with their script and
 * recordings. A pasted question whose reporting ID is taken gets the next free one.
 */
export function pasteSlides(
  course: CourseDoc,
  clip: CourseClip,
  afterSlideId: string | null,
  options: PasteOptions = {},
): Pasted {
  const report = emptyReport();
  if (clip.kind !== 'slides') return { ids: [], report };
  return course.transact(() => {
    const ids = pasteIds(course, clip, report, options);
    const start =
      afterSlideId === null
        ? course.slideIds().length
        : course.slideIds().indexOf(afterSlideId) + 1;
    const sources = clip.items.map((item) => getString(item, 'id'));
    renameCodes(course, clip, ids, (source) => start + sources.indexOf(source) + 1);
    let index = start;
    const added: string[] = [];
    for (const item of clip.items) {
      const id = ids.get(getString(item, 'id')) ?? course.newEntityId();
      const copy = cloneWithIds(item, ids) as YEntity;
      copy.delete('bankId');
      if (options.bankId && getString(item, 'kind') === 'question') {
        course.insertSlideEntity(id, copy, course.slideIds().length);
        course.moveSlideToBank(id, options.bankId);
      } else course.insertSlideEntity(id, copy, index++);
      added.push(id);
    }
    const remapped = (source: string) => ids.get(source) ?? source;
    insertScript(course, clip, ids, remapped, remapped);
    for (const id of added) {
      renumberIfTaken(course, id, report);
      for (const [layerId, triggerIds] of slideTriggers(course, id)) {
        dropBroken(course, id, layerId, triggerIds, report);
      }
      // A result slide keeps only the questions the course has.
      const result = course.slide(id).get('result') as { questions?: string[] } | undefined;
      if (result?.questions) {
        const kept = result.questions.filter((q) => course.slideIds().includes(q));
        if (kept.length !== result.questions.length) course.setResultQuestions(id, kept);
      }
    }
    return { ids: added, report };
  });
}

/** Pastes copied layers onto a slide (stage W), after its own, with their recordings. */
export function pasteLayers(
  course: CourseDoc,
  clip: CourseClip,
  slideId: string,
  options: PasteOptions = {},
): Pasted {
  const report = emptyReport();
  if (clip.kind !== 'layers') return { ids: [], report };
  return course.transact(() => {
    const ids = pasteIds(course, clip, report, options);
    const slideOf = () => slideId;
    renameCodes(course, clip, ids, () => course.slideIds().indexOf(slideId) + 1);
    const slide = course.slide(slideId);
    const layers = requireEntity(slide, 'layers', 'layers');
    const order = requireArray<string>(slide, 'layerOrder', 'layer order');
    const added: string[] = [];
    for (const item of clip.items) {
      const id = ids.get(getString(item, 'id')) ?? course.newEntityId();
      layers.set(id, cloneWithIds(item, ids) as YEntity);
      order.push([id]);
      added.push(id);
    }
    insertScript(course, clip, ids, slideOf, (source) => ids.get(source) ?? source);
    for (const layerId of added) {
      dropBroken(course, slideId, layerId, course.triggerIds(slideId, layerId), report);
    }
    return { ids: added, report };
  });
}

/**
 * Phase 5: pastes copied questions as a new bank, with the title of the bank they came from
 * (decision 52: a bank can be copied to another project). Gives back the new bank's ID.
 */
export function pasteBank(
  course: CourseDoc,
  clip: CourseClip,
  options: PasteOptions = {},
): Pasted & { bankId: string } {
  return course.transact(() => {
    const bankId = course.addBank(clip.banks[0]?.title ?? {});
    return { ...pasteSlides(course, clip, null, { ...options, bankId }), bankId };
  });
}
