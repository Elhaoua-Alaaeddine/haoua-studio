import {
  addedLanguages,
  type Course,
  courseLanguages,
  type Layer,
  languageButtons,
  languageFonts,
  lineHeightFor,
  placeChoiceButtons,
  plainText,
  type Rect,
  type RichText,
  TEXT_LINE_HEIGHT,
} from '@haoua/course-format';
import * as Y from 'yjs';
import { cloneWithIds, collectEntityIds } from './clone';
import type { CourseDoc, ObjectAddress } from './course-doc';
import { toCourseJson } from './export';
import type { AddedLanguageInit } from './language-settings';
import { MIN_TITLE_SIZE } from './outline/build';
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
    showTitlesInEveryLanguage(course);
    fitTitlesInEveryLanguage(course);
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

/** Letters of the Arabic script, in any of its blocks: a paragraph with one is Arabic's line. */
const ARABIC_LETTER = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

/**
 * A language choice slide's title made before ADR 0059 holds both lines in English and again in
 * Arabic: "Choose your language", then "اختر لغتك". When a language is added (user, 23 Dec
 * 2026), English keeps its line, Arabic its own, and the title is shown in every language, so
 * English and Arabic look as before and the added language's line is asked for. Text that
 * doesn't hold lines in both scripts, in English and in Arabic, stays as it is, as do buttons.
 */
export function showTitlesInEveryLanguage(course: CourseDoc): void {
  const json = toCourseJson(course.doc);
  const lines = (rich: RichText, arabic: boolean) =>
    rich.filter((block) => {
      const text = plainText([block]).trim();
      return text !== '' && ARABIC_LETTER.test(text) === arabic;
    });
  const both = (rich: RichText) => lines(rich, false).length > 0 && lines(rich, true).length > 0;
  for (const slideId of languageChoiceSlides(json)) {
    const slide = json.slides.find((each) => each.id === slideId);
    if (!slide) continue;
    const buttons = languageButtons(slide);
    for (const layer of [slide.base, ...slide.layers]) {
      for (const object of layer.objects) {
        if (object.type !== 'text' && object.type !== 'shape') continue;
        if (object.everyLanguage || buttons.has(object.id)) continue;
        if (!both(object.content.en) || !both(object.content.ar)) continue;
        const address = { slideId, layerId: layer.id, objectId: object.id };
        course.setRichText(address, 'en', lines(object.content.en, false));
        course.setRichText(address, 'ar', lines(object.content.ar, true));
        course.setEveryLanguage(address, true);
      }
    }
  }
}

/** `rich` with every run's own text size scaled by `factor`. */
function scaledRuns(rich: RichText, factor: number): RichText {
  const scale = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(scale);
    if (!value || typeof value !== 'object') return value;
    const copy: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value)) {
      copy[key] =
        key === 'marks' && child && typeof child === 'object' && 'size' in child
          ? { ...child, size: Math.max(1, Math.floor((child as { size: number }).size * factor)) }
          : scale(child);
    }
    return copy;
  };
  return scale(rich) as RichText;
}

/** Whether any run in `rich` has a text size of its own. */
function hasRunSizes(rich: RichText | undefined): boolean {
  return JSON.stringify(rich ?? []).includes('"size":');
}

/**
 * Grows each language choice slide's title shown in every language to hold a line from each of
 * the course's languages (ADR 0059), at its text size and the line height each one's font needs:
 * Nastaliq's lines are taller. A language without its line yet counts as one line, as it will
 * have. It grows upward, so the buttons below it stay clear, and never shrinks.
 *
 * When the lines can't fit even with the title reaching the slide's top (six languages in the
 * starter's title, user, 24 Dec 2026), every line shrinks by the same factor, as layouts shrink
 * text, but not below MIN_TITLE_SIZE. Its bottom never moves, so it never reaches the buttons;
 * what still doesn't fit is left to Publish's check, which says the title doesn't fit.
 */
export function fitTitlesInEveryLanguage(course: CourseDoc): void {
  const json = toCourseJson(course.doc);
  const fonts = languageFonts(json);
  const languages = [
    ...courseLanguages(json),
    ...addedLanguages(json).map((language) => language.id),
  ];
  for (const slideId of languageChoiceSlides(json)) {
    const slide = json.slides.find((each) => each.id === slideId);
    for (const layer of slide ? [slide.base, ...slide.layers] : []) {
      for (const object of layer.objects) {
        if (!('content' in object) || !object.everyLanguage) continue;
        const { size, sizes } = object.style.text;
        const content = object.content as Record<string, RichText | undefined>;
        const sizeOf = (id: string) => sizes?.[id] ?? size;
        // The height of every language's lines with each size scaled by `factor`.
        const linesHeight = (factor: number) =>
          languages.reduce((height, id) => {
            const count = Math.max(1, content[id]?.length ?? 0);
            const lineSize = Math.floor(sizeOf(id) * factor);
            return height + count * lineSize * (lineHeightFor(fonts[id] ?? '') ?? TEXT_LINE_HEIGHT);
          }, 0);
        const frame = 2 * object.style.padding + 2 * object.style.strokeWidth;
        const address = { slideId, layerId: layer.id, objectId: object.id };
        const layouts = (['base', 'en', 'ar'] as const).flatMap((language) => {
          const rect = language === 'base' ? object.geometry.base : object.geometry[language];
          if (!rect || (language !== 'base' && rect.height === undefined && rect.y === undefined)) {
            return [];
          }
          const { y, height } = { ...object.geometry.base, ...rect };
          return [{ language, bottom: y + height, height }];
        });
        // The most room the title can have: grown up to the slide's top, in every layout.
        const room = Math.min(...layouts.map((layout) => layout.bottom)) - frame;
        let factor = 1;
        if (linesHeight(1) > room) {
          const smallest = Math.min(size, ...languages.map(sizeOf));
          const floor = Math.min(1, MIN_TITLE_SIZE / smallest);
          factor = Math.max(floor, room / linesHeight(1));
          // Rounding sizes down can leave a pixel over: step down until it fits or hits the floor.
          while (factor > floor && linesHeight(factor) > room)
            factor = Math.max(floor, factor - 0.01);
          course.setStyle(address, {
            text: {
              size: Math.floor(size * factor),
              ...(sizes
                ? {
                    sizes: Object.fromEntries(
                      Object.entries(sizes).map(([id, each]) => [id, Math.floor(each * factor)]),
                    ),
                  }
                : {}),
            },
          });
          for (const [language, rich] of Object.entries(content)) {
            if (rich && hasRunSizes(rich)) {
              course.setRichText(address, language, scaledRuns(rich, factor));
            }
          }
        }
        const needed = Math.ceil(linesHeight(factor) + frame);
        for (const { language, bottom, height } of layouts) {
          if (height >= needed) continue;
          const top = Math.max(0, bottom - needed);
          course.setGeometry(
            address,
            { y: top, height: bottom - top },
            language === 'base' ? undefined : language,
          );
        }
      }
    }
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
