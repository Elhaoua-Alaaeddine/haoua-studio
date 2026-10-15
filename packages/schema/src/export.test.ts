import {
  COURSE_FORMAT_VERSION,
  type Course,
  type CourseObject,
  hasText,
  LANGUAGES,
} from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { toCourseJson } from './export';
import { sequentialIds } from './ids';
import { getEntity, getRoots } from './roots';
import { buildSampleCourse, SAMPLE_EMAIL_ASSET } from './sample';
import { newTestCourse } from './test-utils';

function sampleCourse(): { doc: Y.Doc; course: Course } {
  const doc = new Y.Doc();
  buildSampleCourse(doc, { newId: sequentialIds('s'), createdAt: '2026-10-15T00:00:00.000Z' });
  return { doc, course: toCourseJson(doc) };
}

function allObjects(course: Course): CourseObject[] {
  return course.slides.flatMap((slide) =>
    [slide.base, ...slide.layers].flatMap((layer) => layer.objects),
  );
}

describe('toCourseJson', () => {
  it('matches the golden course.json for the sample course', async () => {
    const { course } = sampleCourse();
    await expect(`${JSON.stringify(course, null, 2)}\n`).toMatchFileSnapshot(
      './__golden__/sample-course.json',
    );
  });

  it('exports a new course with its defaults', () => {
    const { doc } = newTestCourse();
    expect(toCourseJson(doc)).toEqual({
      formatVersion: COURSE_FORMAT_VERSION,
      id: 'course000001',
      title: { en: 'Phishing basics', ar: 'أساسيات التصيّد' },
      settings: expect.objectContaining({
        stage: { width: 1280, height: 720 },
        defaultLanguage: 'en',
        numerals: 'latn',
        labels: { en: {}, ar: {} },
      }),
      variables: [],
      slides: [],
      assets: [],
    });
  });

  it('reads without changing the document and gives the same result each time', () => {
    const { doc, course } = sampleCourse();
    const before = Y.encodeStateVector(doc);
    expect(toCourseJson(doc)).toEqual(course);
    expect(Y.encodeStateVector(doc)).toEqual(before);
  });

  it('lists slides once each, in order, even after concurrent moves', () => {
    const { doc, course } = newTestCourse();
    const [a, b] = [course.addSlide(), course.addSlide()];
    getRoots(doc).slideOrder.push([a, 'deleted-slide']);
    expect(toCourseJson(doc).slides.map((slide) => slide.id)).toEqual([a, b]);
  });

  it('lists only the assets objects use', () => {
    const { doc, course } = newTestCourse();
    course.registerAsset({ ...SAMPLE_EMAIL_ASSET, key: 'unused.png', name: 'unused.png' });
    course.registerAsset(SAMPLE_EMAIL_ASSET);
    const slide = course.addSlide();
    course.addObject(slide, course.baseLayerId(slide), {
      type: 'image',
      name: 'Email',
      rect: { x: 0, y: 0, width: 10, height: 10 },
      media: { base: SAMPLE_EMAIL_ASSET.key, ar: 'not-imported-yet.png' },
    });
    expect(toCourseJson(doc).assets).toEqual([SAMPLE_EMAIL_ASSET]);
  });

  it('skips object types it does not know', () => {
    const { doc, course } = newTestCourse();
    const slide = course.addSlide();
    const layer = course.baseLayerId(slide);
    const id = course.addObject(slide, layer, {
      type: 'hotspot',
      name: 'Future',
      rect: { x: 0, y: 0, width: 1, height: 1 },
    });
    course.object(slide, layer, id).set('type', 'webObject');
    expect(toCourseJson(doc).slides[0]?.base.objects).toEqual([]);
  });
});

describe('the sample course', () => {
  it('has the five slides of samples/sample-course.md', () => {
    const { course } = sampleCourse();
    expect(course.slides.map((slide) => [slide.kind, slide.title.en])).toEqual([
      ['content', 'Choose your language'],
      ['content', 'Spot the phishing email'],
      ['content', 'Three warning signs'],
      ['question', 'Question'],
      ['result', 'Your result'],
    ]);
  });

  it('is fully translated: every text in both languages, alt text where needed', () => {
    const { course } = sampleCourse();
    for (const object of allObjects(course)) {
      for (const language of LANGUAGES) {
        if ('content' in object && object.type !== 'shape') {
          expect(hasText(object.content[language]), `${object.name} (${language})`).toBe(true);
        }
        if ((object.type === 'image' || object.type === 'hotspot') && !object.decorative) {
          expect(object.altText[language], `${object.name} alt (${language})`).not.toBe('');
        }
      }
    }
    for (const slide of course.slides) {
      for (const language of LANGUAGES) expect(slide.title[language]).not.toBe('');
    }
  });

  it('reports the question with ASCII IDs and a bilingual prompt', () => {
    const { course } = sampleCourse();
    const question = course.slides[3]?.question;
    expect(question?.reportingId).toBe('Q01');
    expect(question?.choices.map((choice) => choice.reportingId)).toEqual([
      'Q01_A',
      'Q01_B',
      'Q01_C',
      'Q01_D',
    ]);
    expect(question?.correctChoiceId).toBe(question?.choices[2]?.id);
    expect(question?.prompt.ar).toContain('ماذا يجب أن تفعل؟');
    for (const choice of question?.choices ?? []) {
      expect(choice.reportingId).toMatch(/^[\x21-\x7e]+$/);
    }
  });

  it('mirrors the asymmetric layouts for Arabic', () => {
    const { course } = sampleCourse();
    const objects = allObjects(course);
    const byName = (slideIndex: number, name: string) =>
      [course.slides[slideIndex]?.base, ...(course.slides[slideIndex]?.layers ?? [])]
        .flatMap((layer) => layer?.objects ?? [])
        .find((object) => object.name === name);
    expect(byName(1, 'Body')?.geometry.ar).toEqual({ x: 480 });
    expect(byName(2, 'Sender hotspot')?.geometry.ar).toEqual({ x: 100 });
    expect(objects.filter((object) => object.geometry.ar).length).toBeGreaterThan(5);
  });

  it('only references assets it registers', () => {
    const { doc, course } = sampleCourse();
    expect(course.assets).toEqual([SAMPLE_EMAIL_ASSET]);
    expect(getEntity(getRoots(doc).settings, 'title')).toBeDefined();
  });
});

describe('course logo', () => {
  it('exports the logo with its language variants and lists its files', () => {
    const { doc, course } = newTestCourse();
    course.registerAsset(SAMPLE_EMAIL_ASSET);
    course.roots.settings.set('logo', { base: SAMPLE_EMAIL_ASSET.key, ar: 'missing.png' });
    const exported = toCourseJson(doc);
    expect(exported.settings.logo).toEqual({ base: SAMPLE_EMAIL_ASSET.key, ar: 'missing.png' });
    expect(exported.assets).toEqual([SAMPLE_EMAIL_ASSET]);
  });

  it('leaves the logo out when the course has none', () => {
    const { doc } = newTestCourse();
    expect('logo' in toCourseJson(doc).settings).toBe(false);
  });
});
