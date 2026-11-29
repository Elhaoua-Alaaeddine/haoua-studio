import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { checkCourse, type Issue } from './check';
import { CourseDoc } from './course-doc';
import { toCourseJson } from './export';
import { sequentialIds } from './ids';
import { buildSampleCourse } from './sample';
import {
  addQuestionSlide,
  addResultSlide,
  addRevealSlide,
  addStarterSlides,
  INSTRUCTIONS,
} from './templates';
import { newTestCourse } from './test-utils';

const codes = (issues: Issue[]) => issues.map((issue) => `${issue.severity}:${issue.code}`);

describe('the pre-publish check', () => {
  it('finds no errors in the sample course', () => {
    const doc = new Y.Doc();
    buildSampleCourse(doc);
    const issues = checkCourse(toCourseJson(doc));
    expect(issues.filter((issue) => issue.severity === 'error')).toEqual([]);
  });

  it('blocks an empty course', () => {
    const { doc } = newTestCourse();
    expect(codes(checkCourse(toCourseJson(doc)))).toEqual(['error:noSlides']);
  });

  it('blocks a question that is empty, has an empty choice or no right answer', () => {
    const { doc, course } = newTestCourse();
    const id = addQuestionSlide(course, null, 'multipleChoice');
    addResultSlide(course, null);
    const issues = checkCourse(toCourseJson(doc));
    expect(codes(issues).filter((code) => code.startsWith('error'))).toEqual([
      'error:emptyQuestion',
      'error:noRightAnswer',
      'error:emptyChoice',
      'error:emptyChoice',
      'error:emptyChoice',
      'error:emptyChoice',
    ]);
    expect(issues.every((issue) => issue.slideId === id || issue.severity === 'warning')).toBe(
      true,
    );
  });

  it('blocks text missing in one language in a bilingual course (decision 59)', () => {
    const { doc, course } = newTestCourse();
    const id = addQuestionSlide(course, null, 'trueFalse');
    addResultSlide(course, null);
    const [yes] = course.choiceIds(id) as [string];
    course.updateQuestion(id, { correctChoiceId: yes });
    course.setChoiceText(id, yes, 'ar', '');
    const issues = checkCourse(toCourseJson(doc));
    expect(issues).toContainEqual({
      severity: 'error',
      code: 'missingInOneLanguage',
      field: 'choice',
      language: 'ar',
      slideId: id,
      choiceId: yes,
    });
    // A course set to English only isn't asked for the Arabic; one set to Arabic only is
    // still asked for the Arabic answer.
    course.updateSettings({ languages: 'en' });
    expect(codes(checkCourse(toCourseJson(doc)))).not.toContain('error:missingInOneLanguage');
    course.updateSettings({ languages: 'ar' });
    expect(checkCourse(toCourseJson(doc))).toContainEqual(
      expect.objectContaining({ code: 'missingInOneLanguage', language: 'ar' }),
    );
    expect(toCourseJson(doc).settings.languages).toBe('ar');
    course.updateSettings({ languages: 'both' });
    expect(toCourseJson(doc).settings.languages).toBeUndefined();
  });

  it('blocks a trigger that points at a deleted layer, and warns about missing alt text', () => {
    const { doc, course } = newTestCourse();
    const slide = course.addSlide();
    const base = course.baseLayerId(slide);
    const layer = course.addLayer(slide, 'Tip');
    const hotspot = course.addObject(slide, base, {
      type: 'hotspot',
      name: 'Sender',
      rect: { x: 0, y: 0, width: 100, height: 40 },
    });
    course.addTrigger(slide, base, {
      event: { type: 'click', target: { kind: 'object', objectId: hotspot } },
      actions: [{ type: 'showLayer', layerId: layer }],
    });
    course.removeLayer(slide, layer);
    const issues = checkCourse(toCourseJson(doc));
    expect(issues[0]).toMatchObject({
      severity: 'error',
      code: 'brokenTrigger',
      slideId: slide,
      layerId: base,
      // The hotspot whose trigger it is, so Fix selects it (stage AC).
      objectId: hotspot,
      detail: 'layer',
    });
    expect(issues).toContainEqual({
      severity: 'warning',
      code: 'missingAltText',
      slideId: slide,
      layerId: base,
      objectId: hotspot,
    });
  });

  it('warns about a hotspot over a picture with an Arabic variant, and big pictures', () => {
    const { doc, course } = newTestCourse();
    const slide = course.addSlide();
    const base = course.baseLayerId(slide);
    course.registerAsset({
      key: 'big.png',
      sha256: 'x',
      ext: 'png',
      mime: 'image/png',
      bytes: 3 * 1024 * 1024,
      name: 'inbox.png',
      width: 1280,
      height: 720,
    });
    course.addObject(slide, base, {
      type: 'image',
      name: 'Inbox',
      rect: { x: 0, y: 0, width: 600, height: 400 },
      media: { base: 'big.png', ar: 'big.png' },
      decorative: true,
    });
    const hotspot = course.addObject(slide, base, {
      type: 'hotspot',
      name: 'Sender',
      rect: { x: 50, y: 50, width: 100, height: 40 },
      decorative: true,
    });
    const issues = checkCourse(toCourseJson(doc));
    expect(issues).toContainEqual({
      severity: 'warning',
      code: 'hotspotOverArabicPicture',
      slideId: slide,
      layerId: base,
      objectId: hotspot,
    });
    expect(issues).toContainEqual({
      severity: 'warning',
      code: 'largePicture',
      detail: 'inbox.png',
    });
  });

  it('blocks a course with questions and no result slide: the LMS could never complete it', () => {
    const { doc, course } = newTestCourse();
    addQuestionSlide(course, null, 'trueFalse');
    const issues = checkCourse(toCourseJson(doc));
    expect(issues).toContainEqual(
      expect.objectContaining({
        severity: 'error',
        code: 'cannotComplete',
        detail: 'noReportedResult',
      }),
    );
    expect(codes(issues)).not.toContain('warning:noResultSlide');
  });

  it('blocks a script placeholder left in text, titles or answers, in either language', () => {
    const { doc, course } = newTestCourse();
    const slideId = course.addSlide({ title: { en: 'Help', ar: 'مساعدة {ClientName}' } });
    const box = course.addObject(slideId, course.baseLayerId(slideId), {
      type: 'text',
      name: 'Body',
      rect: { x: 0, y: 0, width: 100, height: 40 },
      content: {
        en: [{ type: 'paragraph', content: [{ type: 'text', text: 'Call {ITSupportPhone}.' }] }],
      },
    });
    const placeholders = () =>
      checkCourse(toCourseJson(doc)).filter((issue) => issue.code === 'placeholderText');
    expect(placeholders()).toEqual([
      expect.objectContaining({
        severity: 'error',
        language: 'en',
        objectId: box,
        detail: '{ITSupportPhone}',
      }),
      expect.objectContaining({
        field: 'slideTitle',
        language: 'ar',
        slideId,
        detail: '{ClientName}',
      }),
    ]);
    course.setSlideTitle(slideId, 'ar', 'مساعدة');
    course.setRichText({ slideId, layerId: course.baseLayerId(slideId), objectId: box }, 'en', [
      { type: 'paragraph', content: [{ type: 'text', text: 'Call the help desk.' }] },
    ]);
    expect(placeholders()).toEqual([]);
  });

  it('blocks a template instruction left as it is, in either language, until it is replaced', () => {
    const { doc, course } = newTestCourse();
    const slideId = addRevealSlide(course, null);
    const template = () =>
      checkCourse(toCourseJson(doc)).filter((issue) => issue.code === 'templateText');
    // Three panels and their three "Point" buttons (stage AC), each in two languages.
    expect(template()).toHaveLength(12);
    expect(template()).toContainEqual(
      expect.objectContaining({
        severity: 'error',
        language: 'en',
        slideId,
        detail: INSTRUCTIONS.point.en,
      }),
    );
    expect(template()).toContainEqual(
      expect.objectContaining({ severity: 'error', language: 'ar', slideId, detail: 'النقطة 1' }),
    );

    // Replacing the English leaves the Arabic one to do; extra text around it doesn't count.
    const panel = toCourseJson(doc).slides[0]?.layers[0];
    const text = panel?.objects.find((object) => object.name === 'Text')?.id ?? '';
    const layerId = panel?.id ?? '';
    const box = { slideId, layerId, objectId: text };
    course.setRichText(box, 'en', [
      { type: 'paragraph', content: [{ type: 'text', text: 'Urgency is a warning sign.' }] },
    ]);
    expect(
      template()
        .filter((issue) => issue.objectId === text)
        .map((i) => i.language),
    ).toEqual(['ar']);
    course.setRichText(box, 'ar', [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: `${INSTRUCTIONS.point.ar} الإلحاح علامة تحذير.` }],
      },
    ]);
    expect(template().filter((issue) => issue.objectId === text)).toEqual([]);
  });

  it('warns about objects placed by hand that sit in the same place in Arabic (stage AC)', () => {
    const sampleDoc = new Y.Doc();
    buildSampleCourse(sampleDoc);
    expect(checkCourse(toCourseJson(sampleDoc)).filter((i) => i.code === 'notMirrored')).toEqual(
      [],
    );
    const { doc, course } = newTestCourse();
    const slideId = course.addSlide();
    const base = course.baseLayerId(slideId);
    course.addObject(slideId, base, {
      type: 'text',
      name: 'Left',
      rect: { x: 80, y: 200, width: 400, height: 60 },
      content: {
        en: [{ type: 'paragraph', content: [{ type: 'text', text: 'Check the sender.' }] }],
        ar: [{ type: 'paragraph', content: [{ type: 'text', text: 'تحقّق من المرسل.' }] }],
      },
    });
    // Centred, and a label that is the same in both languages: not counted.
    course.addObject(slideId, base, {
      type: 'text',
      name: 'Middle',
      rect: { x: 340, y: 300, width: 600, height: 60 },
    });
    course.addObject(slideId, base, {
      type: 'button',
      name: 'English button',
      rect: { x: 380, y: 400, width: 240, height: 72 },
      content: {
        en: [{ type: 'paragraph', content: [{ type: 'text', text: 'English' }] }],
        ar: [{ type: 'paragraph', content: [{ type: 'text', text: 'English' }] }],
      },
    });
    const mirror = () => checkCourse(toCourseJson(doc)).filter((i) => i.code === 'notMirrored');
    expect(mirror()).toEqual([
      expect.objectContaining({ severity: 'warning', slideId, detail: '1' }),
    ]);
    course.mirrorSlideForArabic(slideId, 1280);
    expect(mirror()).toEqual([]);
  });

  it('blocks a reporting ID that two devices both gave a question, or two answers share', () => {
    // Device A starts the course; device B gets a copy. Each adds a question offline.
    const a = newTestCourse('a');
    const bDoc = new Y.Doc();
    Y.applyUpdate(bDoc, Y.encodeStateAsUpdate(a.doc));
    const b = { course: new CourseDoc(bDoc, { newId: sequentialIds('b') }) };
    addQuestionSlide(a.course, null, 'multipleChoice');
    const second = addQuestionSlide(b.course, null, 'multipleChoice');
    Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(bDoc));
    Y.applyUpdate(bDoc, Y.encodeStateAsUpdate(a.doc));

    const duplicates = () =>
      checkCourse(toCourseJson(a.doc)).filter((issue) => issue.code === 'duplicateReportingId');
    expect(duplicates()).toEqual([expect.objectContaining({ severity: 'error', detail: 'Q01' })]);
    // Renaming one clears it.
    const flagged = duplicates()[0]?.slideId as string;
    a.course.setQuestionReportingId(flagged, 'Q02');
    expect(duplicates()).toEqual([]);

    // Two answers can only share an ID through concurrent renames: B renames another answer
    // to the ID A gives the first one.
    Y.applyUpdate(bDoc, Y.encodeStateAsUpdate(a.doc));
    const [first, otherChoice] = a.course.choiceIds(second);
    a.course.setChoiceReportingId(second, first as string, 'REPORT');
    b.course.setChoiceReportingId(second, otherChoice as string, 'REPORT');
    Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(bDoc));
    expect(duplicates()).toEqual([
      expect.objectContaining({ slideId: second, detail: 'REPORT', choiceId: otherChoice }),
    ]);
  });

  it('finds every instruction of the starter, in both languages', () => {
    const { doc, course } = newTestCourse();
    addStarterSlides(course);
    const left = checkCourse(toCourseJson(doc)).filter((issue) => issue.code === 'templateText');
    const texts = new Set(left.map((issue) => issue.detail));
    // The policy's instruction is in its own template (stage S), not in the starter.
    const { policy: _policy, ...starter } = INSTRUCTIONS;
    for (const instruction of Object.values(starter)) {
      expect(texts.has(instruction.en)).toBe(true);
      expect(texts.has(instruction.ar)).toBe(true);
    }
  });
});

describe('publish settings', () => {
  it('start at SCORM 2004 and remember the last choice', () => {
    const { course } = newTestCourse();
    expect(course.publishSettings().standard).toBe('scorm2004');
    course.setPublishStandard('scorm12');
    expect(course.publishSettings()).toEqual({
      standard: 'scorm12',
      reporting: 'passedFailed',
      level: 'standard',
      newWindow: false,
      sendToLrs: false,
    });
  });
});

describe('links (Phase 5)', () => {
  /** The sample, with `en` and `ar` links on its first text box. */
  function withLinks(en: string[], ar: string[]) {
    const doc = new Y.Doc();
    buildSampleCourse(doc);
    const course = new CourseDoc(doc);
    const json = toCourseJson(doc);
    const slide = json.slides.find((s) => s.base.objects.some((o) => o.type === 'text'));
    const object = slide?.base.objects.find((o) => o.type === 'text');
    if (!slide || !object) throw new Error('a text box');
    const address = { slideId: slide.id, layerId: slide.base.id, objectId: object.id };
    const rich = (hrefs: string[]) => [
      {
        type: 'paragraph' as const,
        content: hrefs.map((href, i) => ({
          type: 'text' as const,
          text: `link ${i} `,
          marks: { link: { href } },
        })),
      },
    ];
    course.setRichText(address, 'en', rich(en));
    course.setRichText(address, 'ar', rich(ar));
    return { doc, objectId: object.id };
  }
  const linkCodes = (issues: Issue[]) =>
    codes(issues).filter((code) => /Link|linkOnlyIn/.test(code));

  it('blocks a link the course can’t open and warns about http', () => {
    const { doc } = withLinks(
      ['javascript:alert(1)', 'http://example.com'],
      ['', 'https://example.com'],
    );
    expect(linkCodes(checkCourse(toCourseJson(doc)))).toEqual([
      'error:brokenLink',
      'error:brokenLink',
      'warning:insecureLink',
    ]);
  });

  it('warns about links in one language only, for the language without', () => {
    const { doc } = withLinks(
      ['https://example.com/a', 'https://example.com/b'],
      ['https://example.com/a'],
    );
    const issues = checkCourse(toCourseJson(doc)).filter((issue) => issue.code === 'linkOnlyIn');
    expect(issues.map((issue) => issue.language)).toEqual(['ar']);
  });

  it('checks a link to a company detail as the address it becomes', () => {
    const { doc } = withLinks(['{PolicyURL}'], ['{PolicyURL}']);
    const details = [
      { id: 'd1', name: 'PolicyURL', value: { en: 'https://client.example/p', ar: 'policy page' } },
    ];
    const issues = checkCourse(toCourseJson(doc), details).filter((i) => i.code === 'brokenLink');
    expect(issues.map((issue) => [issue.language, issue.detail])).toEqual([['ar', '{PolicyURL}']]);
    // Without such a detail, the link stays as typed and can't be opened.
    expect(codes(checkCourse(toCourseJson(doc)))).toContain('error:brokenLink');
  });
});
