import { LANGUAGES, type RichText } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { CourseDoc, type ObjectAddress } from './course-doc';
import { toCourseJson } from './export';
import { sequentialIds } from './ids';
import { readLocalized } from './localized';
import { REMOTE_ORIGIN } from './origins';
import { readContent, readGeometry } from './read';
import { getEntity } from './roots';
import { newTestCourse } from './test-utils';

/** Exchanges updates between every pair, as a sync server or shared folder would. */
function sync(...docs: Y.Doc[]): void {
  for (const from of docs) {
    for (const to of docs) {
      if (from === to) continue;
      Y.applyUpdate(to, Y.encodeStateAsUpdate(from, Y.encodeStateVector(to)), REMOTE_ORIGIN);
    }
  }
}

/** A second device that starts from a copy of `doc`. */
function fork(doc: Y.Doc, prefix: string): { doc: Y.Doc; course: CourseDoc } {
  const copy = new Y.Doc();
  Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc), REMOTE_ORIGIN);
  return { doc: copy, course: new CourseDoc(copy, { newId: sequentialIds(prefix) }) };
}

function text(value: string): RichText {
  return [{ type: 'paragraph', content: [{ type: 'text', text: value }] }];
}

function startingCourse() {
  const { doc, course } = newTestCourse('a');
  const slideId = course.addSlide({ title: { en: 'Intro' } });
  const layerId = course.baseLayerId(slideId);
  const address: ObjectAddress = {
    slideId,
    layerId,
    objectId: course.addObject(slideId, layerId, {
      type: 'text',
      name: 'Body',
      rect: { x: 80, y: 170, width: 720, height: 220 },
      content: { en: text('Phishing'), ar: text('التصيّد') },
    }),
  };
  return { doc, course, address };
}

describe('two devices editing at once', () => {
  it('converge and keep both sides of a bilingual edit', () => {
    const author = startingCourse();
    const translator = fork(author.doc, 'b');

    author.course.setRichText(author.address, 'en', text('Spot the phishing email'));
    author.course.setGeometry(author.address, { y: 200 });
    author.course.addSlide({ title: { en: 'Signs' } });

    translator.course.setRichText(author.address, 'ar', text('اكتشف رسالة التصيّد الاحتيالي'));
    translator.course.setGeometry(author.address, { x: 480 }, 'ar');
    translator.course.setAltText(author.address, 'ar', 'نص');
    translator.course.addLayer(author.address.slideId, 'Feedback');

    sync(author.doc, translator.doc);

    expect(author.doc.toJSON()).toEqual(translator.doc.toJSON());
    const object = author.course.objectAt(author.address);
    expect(readContent(object)).toEqual({
      en: text('Spot the phishing email'),
      ar: text('اكتشف رسالة التصيّد الاحتيالي'),
    });
    expect(readGeometry(object)).toMatchObject({ base: { y: 200 }, ar: { x: 480 } });
    expect(author.course.slideIds()).toHaveLength(2);
    expect(author.course.layerIds(author.address.slideId)).toHaveLength(1);
  });

  it('keep an English and an Arabic edit to the same short text', () => {
    const author = startingCourse();
    const translator = fork(author.doc, 'b');
    author.course.setAltText(author.address, 'en', 'Body text');
    translator.course.setAltText(author.address, 'ar', 'النص');
    sync(author.doc, translator.doc);
    for (const course of [author.course, translator.course]) {
      expect(readLocalized(getEntity(course.objectAt(author.address), 'altText'))).toEqual({
        en: 'Body text',
        ar: 'النص',
      });
    }
  });

  it('merge two people typing in the same paragraph', () => {
    const author = startingCourse();
    const other = fork(author.doc, 'b');
    const fragmentOf = (doc: Y.Doc) => {
      const course = new CourseDoc(doc);
      const fragment = getEntity(course.objectAt(author.address), 'content')?.get('en');
      if (!(fragment instanceof Y.XmlFragment)) throw new Error('English text is missing');
      const paragraph = fragment.get(0) as Y.XmlElement;
      return paragraph.get(0) as Y.XmlText;
    };
    author.doc.transact(() => fragmentOf(author.doc).insert(0, 'Spot '));
    other.doc.transact(() => fragmentOf(other.doc).insert(8, ' emails'));
    sync(author.doc, other.doc);
    expect(readContent(author.course.objectAt(author.address)).en).toEqual(
      text('Spot Phishing emails'),
    );
  });

  it('do not duplicate a slide both of them moved', () => {
    const { doc, course } = newTestCourse('a');
    const ids = [course.addSlide(), course.addSlide(), course.addSlide()];
    const other = fork(doc, 'b');
    course.moveSlide(ids[2] as string, 0);
    other.course.moveSlide(ids[2] as string, 1);
    sync(doc, other.doc);
    expect(course.slideIds()).toEqual(other.course.slideIds());
    expect([...course.slideIds()].sort()).toEqual([...ids].sort());
  });

  it('agree when one deletes a slide the other is editing', () => {
    const author = startingCourse();
    const other = fork(author.doc, 'b');
    author.course.removeSlide(author.address.slideId);
    other.course.setRichText(author.address, 'en', text('Edited meanwhile'));
    other.course.moveSlide(author.address.slideId, 0);
    sync(author.doc, other.doc);
    expect(author.doc.toJSON()).toEqual(other.doc.toJSON());
    expect(author.course.slideIds()).toEqual([]);
    expect(other.course.slideIds()).toEqual([]);
  });
});

describe('three devices with random edits and syncs', () => {
  /** Small seeded generator, so a failure can be replayed. */
  function random(seed: number) {
    let state = seed >>> 0;
    const next = () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return {
      next,
      int: (max: number) => Math.floor(next() * max),
      pick: <T>(items: readonly T[]): T | undefined => items[Math.floor(next() * items.length)],
    };
  }

  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
    it(`converge (seed ${seed})`, () => {
      const rng = random(seed);
      const first = newTestCourse('a');
      const devices = [first, fork(first.doc, 'b'), fork(first.doc, 'c')];
      let counter = 0;

      for (let step = 0; step < 300; step++) {
        const { course } = rng.pick(devices) ?? first;
        const slides = course.slideIds();
        const slideId = rng.pick(slides);
        // Extra moves: concurrent moves are the hardest case for ordering.
        const op = rng.next() < 0.25 ? 1 : rng.int(8);
        if (op === 0 || slideId === undefined) {
          course.addSlide({ index: rng.int(slides.length + 1), title: { en: `S${counter++}` } });
        } else if (op === 1) {
          course.moveSlide(slideId, rng.int(slides.length));
        } else if (op === 2 && rng.next() < 0.3) {
          course.removeSlide(slideId);
        } else if (op === 3) {
          course.addLayer(slideId, `L${counter++}`);
        } else if (op === 4) {
          course.addVariable({ name: `v${counter++}${course.doc.clientID}`, type: 'number' });
        } else {
          const layerId = course.baseLayerId(slideId);
          const objectId = rng.pick(course.objectIds(slideId, layerId));
          if (objectId === undefined || op === 5) {
            course.addObject(slideId, layerId, {
              type: 'text',
              name: `T${counter++}`,
              rect: { x: rng.int(1000), y: rng.int(600), width: 200, height: 80 },
            });
          } else {
            const address = { slideId, layerId, objectId };
            const language = rng.pick(LANGUAGES) ?? 'en';
            if (op === 6) course.setRichText(address, language, text(`t${counter++}`));
            else
              course.setGeometry(
                address,
                { x: rng.int(1000) },
                rng.next() < 0.5 ? language : undefined,
              );
          }
        }
        if (rng.next() < 0.1) {
          const a = rng.pick(devices) ?? first;
          const b = rng.pick(devices) ?? first;
          sync(a.doc, b.doc);
        }
      }

      sync(...devices.map((device) => device.doc));
      const [reference, ...others] = devices.map((device) => device.doc.toJSON());
      for (const other of others) expect(other).toEqual(reference);
      const exported = devices.map((device) => toCourseJson(device.doc));
      for (const course of exported) expect(course).toEqual(exported[0]);
      const orders = devices.map((device) => device.course.slideIds());
      for (const order of orders) {
        expect(order).toEqual(orders[0]);
        expect(new Set(order).size).toBe(order.length);
      }
    });
  }
});
