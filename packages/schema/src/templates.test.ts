import { plainText, type RichText, type Slide } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { checkCourse } from './check';
import { toCourseJson } from './export';
import { addRevealLayer, addRevealSlide, addStarterSlides } from './templates';
import { newTestCourse } from './test-utils';
import { translationGaps } from './translation';
import { createUndoManager } from './undo';

function slideOf(doc: Parameters<typeof toCourseJson>[0], id: string): Slide {
  const slide = toCourseJson(doc).slides.find((candidate) => candidate.id === id);
  if (!slide) throw new Error('slide missing');
  return slide;
}

describe('click to reveal', () => {
  it('makes three buttons, each showing its own layer that its Close button hides', () => {
    const { doc, course } = newTestCourse();
    const first = course.addSlide();
    const undo = createUndoManager(doc, { captureTimeoutMs: 0 });
    const id = addRevealSlide(course, first);
    expect(course.slideIds()).toEqual([first, id]);

    const slide = slideOf(doc, id);
    expect(slide.title).toEqual({ en: 'Key points', ar: 'نقاط أساسية' });
    expect(slide.layers.map((layer) => layer.name)).toEqual(['Point 1', 'Point 2', 'Point 3']);
    const buttons = slide.base.objects.filter((object) => object.type === 'button');
    expect(buttons).toHaveLength(3);
    // The first point is on the left in English and on the right in Arabic.
    const [one, , three] = buttons;
    expect(one?.geometry.ar?.x).toBe(three?.geometry.base.x);

    slide.layers.forEach((layer, index) => {
      const show = slide.base.triggers.find(
        (trigger) =>
          trigger.event.type === 'click' &&
          trigger.event.target.kind === 'object' &&
          trigger.event.target.objectId === buttons[index]?.id,
      );
      expect(show?.actions).toEqual([{ type: 'showLayer', layerId: layer.id }]);
      expect(layer.triggers[0]?.actions).toEqual([{ type: 'hideLayer', layerId: layer.id }]);
      expect(JSON.stringify(layer.objects)).toContain('إغلاق');
    });

    // One undo step.
    undo.undo();
    expect(course.slideIds()).toEqual([first]);
  });
});

describe('security-awareness starter', () => {
  it('builds the current courses’ structure in both languages', () => {
    const { doc, course } = newTestCourse();
    course.setCourseTitle('en', 'Password safety');
    course.setCourseTitle('ar', '');
    addStarterSlides(course);
    const json = toCourseJson(doc);
    expect(json.slides.map((slide) => slide.title.en)).toEqual([
      'Choose your language',
      'Introduction',
      'Key points',
      'What would you do?',
      'Question',
      'Your result',
    ]);
    expect(json.slides.map((slide) => slide.kind)).toEqual([
      'content',
      'content',
      'content',
      'content',
      'question',
      'result',
    ]);
    // The language buttons pick a language and go on; that slide has no Next trigger.
    const choose = json.slides[0];
    expect(choose?.base.triggers.map((trigger) => trigger.actions)).toEqual([
      [
        { type: 'changeLanguage', language: 'en' },
        { type: 'jumpToSlide', target: { kind: 'next' } },
      ],
      [
        { type: 'changeLanguage', language: 'ar' },
        { type: 'jumpToSlide', target: { kind: 'next' } },
      ],
    ]);

    // Every slide text is in both languages; only the course title (one language, from the
    // project name) waits for a translation.
    expect(translationGaps(json)).toEqual([{ field: 'courseTitle', missing: 'ar' }]);
    // The question and the template's notes to the author are still to be written, so
    // publishing waits for them.
    const errors = checkCourse(json).filter((issue) => issue.severity === 'error');
    expect(errors.length).toBeGreaterThan(0);
    expect(
      errors.every(
        (issue) =>
          issue.code === 'templateText' ||
          issue.slideId === json.slides[4]?.id ||
          // The course title still needs its Arabic (decision 59: an error now).
          (issue.code === 'missingInOneLanguage' && issue.field === 'courseTitle'),
      ),
    ).toBe(true);
  });
});

describe('a reveal for text that does not fit (stage AC)', () => {
  const text = (value: string): RichText => [
    { type: 'paragraph', content: [{ type: 'text', text: value }] },
  ];

  it('puts the rest on a large panel layer that a mirrored button in the bottom row opens', () => {
    const { doc, course } = newTestCourse();
    const id = course.addSlide();
    const first = addRevealLayer(course, id, {
      name: 'More',
      button: { en: 'More', ar: 'المزيد' },
      content: { en: text('The rest'), ar: text('الباقي') },
    });
    const second = addRevealLayer(course, id, {
      name: 'More 2',
      button: { en: 'More', ar: 'المزيد' },
      content: { en: text('Even more'), ar: text('المزيد أيضا') },
    });
    const slide = slideOf(doc, id);
    expect(slide.layers.map((layer) => layer.id)).toEqual([first, second]);
    const layer = slide.layers[0];
    const panelText = layer?.objects.find(
      (object) => object.type === 'text' && plainText(object.content.en) === 'The rest',
    );
    expect(panelText && 'content' in panelText && plainText(panelText.content.ar)).toBe('الباقي');
    const buttons = slide.base.objects.filter((object) => object.type === 'button');
    // The second button takes the next place in the row, and each is mirrored in Arabic.
    expect(buttons.map((button) => button.geometry.base.x)).toEqual([80, 370]);
    expect(buttons.map((button) => button.geometry.base.y)).toEqual([584, 584]);
    expect(buttons[0]?.geometry.ar?.x).toBe(1280 - 80 - 260);
    const opens = slide.base.triggers
      .flatMap((trigger) => trigger.actions)
      .filter((action) => action.type === 'showLayer');
    expect(opens).toEqual([
      { type: 'showLayer', layerId: first },
      { type: 'showLayer', layerId: second },
    ]);
  });
});
