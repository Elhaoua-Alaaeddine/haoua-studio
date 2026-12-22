import {
  type Course,
  type Layer,
  placeChoiceButtons,
  type Rect,
  type RichText,
} from '@haoua/course-format';
import * as Y from 'yjs';
import { cloneWithIds, collectEntityIds } from './clone';
import type { CourseDoc, ObjectAddress } from './course-doc';
import { toCourseJson } from './export';
import type { AddedLanguageInit } from './language-settings';
import { readRichText } from './rich-text';
import type { YEntity } from './roots';

/**
 * Added languages (ADR 0053): the language choice slide gets a button for each language the
 * author adds (user, 22 Dec 2026), in the looks of the buttons there, wrapping onto new rows.
 */

/**
 * Adds a language to the course, with its button on every language choice slide, in one undo
 * step. Returns its id. Refuses one that can't be added, in words.
 */
export function addLanguage(course: CourseDoc, init: AddedLanguageInit): string {
  return course.transact(() => {
    const id = course.addLanguageSettings(init);
    addLanguageButtons(course, id, init.learnerName?.trim() || init.name.trim());
    return id;
  });
}

/**
 * Removes an added language: its words, recordings, dialects, names, font file and its buttons
 * on the language choice slides, in one undo step.
 */
export function removeLanguage(course: CourseDoc, id: string): void {
  course.transact(() => {
    removeLanguageButtons(course, id);
    course.removeLanguageSettings(id);
  });
}

interface ChoiceButton {
  address: ObjectAddress;
  triggerId: string;
  language: string;
  rect: Rect;
}

function layerOf(json: Course, slideId: string, layerId: string): Layer | undefined {
  const slide = json.slides.find((each) => each.id === slideId);
  return slide ? [slide.base, ...slide.layers].find((layer) => layer.id === layerId) : undefined;
}

/** The buttons on a layer that choose a language, in the order they are read. */
export function choiceButtons(json: Course, slideId: string, layerId: string): ChoiceButton[] {
  const layer = layerOf(json, slideId, layerId);
  if (!layer) return [];
  const buttons: ChoiceButton[] = [];
  for (const trigger of layer.triggers) {
    if (trigger.event.type !== 'click' || trigger.event.target.kind !== 'object') continue;
    const action = trigger.actions.find((each) => each.type === 'changeLanguage');
    if (action?.type !== 'changeLanguage') continue;
    const objectId = trigger.event.target.objectId;
    const object = layer.objects.find((each) => each.id === objectId);
    if (!object) continue;
    buttons.push({
      address: { slideId, layerId, objectId },
      triggerId: trigger.id,
      language: action.language,
      rect: object.geometry.base,
    });
  }
  return buttons.sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x);
}

/** The slides with a language choice: their base layer has buttons that choose a language. */
export function languageChoiceSlides(json: Course): string[] {
  return json.slides
    .filter((slide) => choiceButtons(json, slide.id, slide.base.id).length > 0)
    .map((slide) => slide.id);
}

/** The words of a button with `text` in place of its own, keeping the first words' looks. */
function renamed(rich: RichText, text: string): RichText {
  const block = rich.find((each) => each.type === 'paragraph');
  const first =
    block?.type === 'paragraph'
      ? block.content.find((inline) => inline.type === 'text')
      : undefined;
  const marks = first?.type === 'text' ? first.marks : undefined;
  const { content: _content, ...attributes } =
    block?.type === 'paragraph' ? block : { type: 'paragraph' as const, content: [] };
  return [
    {
      ...attributes,
      type: 'paragraph',
      content: [{ type: 'text', text, ...(marks ? { marks } : {}) }],
    },
  ];
}

/**
 * Adds a button for language `id` to every language choice slide (user, 22 Dec 2026): a copy of
 * the last button there, its looks, states and size, the language's name for learners in every
 * language, choosing the language as the others do; then every button is spaced again in rows.
 */
export function addLanguageButtons(course: CourseDoc, id: string, learnerName: string): void {
  const json = toCourseJson(course.doc);
  for (const slideId of languageChoiceSlides(json)) {
    const layerId = course.baseLayerId(slideId);
    const buttons = choiceButtons(json, slideId, layerId);
    const template = buttons[buttons.length - 1];
    if (!template || buttons.some((button) => button.language === id)) continue;
    const source = course.object(slideId, layerId, template.address.objectId);
    const ids = new Map(collectEntityIds(source).map((each) => [each, course.newEntityId()]));
    const copy = cloneWithIds(source, ids) as YEntity;
    const objectId = ids.get(template.address.objectId) ?? course.newEntityId();
    copy.set('id', objectId);
    copy.set('name', `${learnerName} button`);
    course.insertObjectEntity(slideId, layerId, objectId, copy, template.address.objectId);
    const content = copy.get('content');
    if (content instanceof Y.Map) {
      // The language's name in every language the button has words in, and in its own.
      const first = readRichText(content.get('en') as Y.XmlFragment | undefined);
      for (const language of new Set<string>([...content.keys(), id])) {
        course.setRichText({ slideId, layerId, objectId }, language, renamed(first, learnerName));
      }
    }
    const trigger = layerOf(json, slideId, layerId)?.triggers.find(
      (each) => each.id === template.triggerId,
    );
    if (trigger) {
      course.addTrigger(slideId, layerId, {
        enabled: trigger.enabled,
        event: { type: 'click', target: { kind: 'object', objectId } },
        conditions: trigger.conditions,
        actions: trigger.actions.map((action) =>
          action.type === 'changeLanguage' ? { ...action, language: id } : action,
        ),
        ...(trigger.match === 'any' ? { match: 'any' as const } : {}),
      });
    }
    spaceChoiceButtons(course, slideId, layerId, objectId);
  }
}

/** Removes the buttons that choose language `id`, with their triggers, and spaces the others. */
export function removeLanguageButtons(course: CourseDoc, id: string): void {
  const json = toCourseJson(course.doc);
  for (const slideId of languageChoiceSlides(json)) {
    const layerId = course.baseLayerId(slideId);
    const gone = choiceButtons(json, slideId, layerId).filter((button) => button.language === id);
    if (!gone.length) continue;
    for (const button of gone) {
      course.removeTrigger(slideId, layerId, button.triggerId);
      course.removeObject(button.address);
    }
    spaceChoiceButtons(course, slideId, layerId);
  }
}

/**
 * The language choice buttons on a layer in rows, wrapping rather than shrinking; `last` goes at
 * the end. In the Arabic layout the rows read from the right when the buttons were mirrored.
 */
function spaceChoiceButtons(
  course: CourseDoc,
  slideId: string,
  layerId: string,
  last?: string,
): void {
  const json = toCourseJson(course.doc);
  const buttons = choiceButtons(json, slideId, layerId);
  const ordered = [
    ...buttons.filter((button) => button.address.objectId !== last),
    ...buttons.filter((button) => button.address.objectId === last),
  ];
  const width = course.stageSize().width;
  const places = placeChoiceButtons(
    ordered.map((button) => button.rect),
    width,
  );
  const layer = layerOf(json, slideId, layerId);
  const mirrored = ordered.some(
    (button) =>
      layer?.objects.find((object) => object.id === button.address.objectId)?.geometry.ar?.x !==
      undefined,
  );
  ordered.forEach((button, index) => {
    const place = places[index];
    if (!place) return;
    course.setGeometry(button.address, { x: place.x, y: place.y });
    if (mirrored) {
      course.setGeometry(button.address, { x: width - place.x - place.width, y: place.y }, 'ar');
    }
  });
}
