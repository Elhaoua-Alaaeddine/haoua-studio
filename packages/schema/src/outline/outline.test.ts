import type { IconGlyph, RichText } from '@haoua/course-format';
import { DEFAULT_PALETTE, plainText, resolveGeometry } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { checkCourse } from '../check';
import { toCourseJson } from '../export';
import { readContent, readGeometry } from '../read';
import { addLanguageChoiceSlide, addQuestionSlide, addResultSlide, addTitle } from '../templates';
import { newTestCourse } from '../test-utils';
import { createUndoManager } from '../undo';
import { courseAfterOutline } from './after';
import { applyOutline, approvedBeforeBuild, type OutlineAssets } from './build';
import { exportOutline } from './export';
import { OUTLINE_FORMAT, OUTLINE_VERSION } from './format';
import { authoringGuide, GUIDE_BUDGET } from './guide';
import {
  changedSlides,
  messagesForAssistant,
  outlineChangesCourse,
  parseOutline,
  planOutline,
} from './plan';
import { revealOutline } from './reveal';
import { closestPassage, findSpan, normalise } from './verbatim';

const paragraph = (text: string): RichText => [
  { type: 'paragraph', content: [{ type: 'text', text }] },
];

const glyph = (name: string): IconGlyph => ({
  name,
  weight: 'regular',
  drawing: { viewBox: [0, 0, 256, 256], nodes: [{ tag: 'path', attrs: { d: 'M0 0H256' } }] },
});

const assets: OutlineAssets = {
  glyph: (name) => (['lock', 'envelope'].includes(name) ? glyph(name) : null),
  illustration: (id) =>
    id === 'placeholder-idea'
      ? {
          illustration: {
            id,
            placeholder: true,
            drawing: { viewBox: [0, 0, 800, 600], nodes: [] },
          },
          parts: [],
        }
      : null,
};

const SCRIPT = [
  ['Spot a phishing email', 'اكتشفْ رسالةَ التصيّد'],
  ['Check the sender. Look at the whole address.', 'تحقّقْ من المُرسِل. انظر إلى العنوان كاملاً.'],
  ['Hover over “links” first.', 'مرّر المؤشر فوق «الروابط» أولاً.'],
  ['Why it matters', 'لماذا يهمّ ذلك'],
  ['One click can let attackers in.', 'نقرة واحدة قد تُدخل المهاجمين.'],
] as const;

function scripted() {
  const { doc, course } = newTestCourse();
  const slideId = course.addSlide({ title: { en: 'Phishing', ar: 'التصيّد' } });
  for (const [en, ar] of SCRIPT) {
    course.addSegment(slideId, { text: { en: paragraph(en), ar: paragraph(ar) } });
  }
  const codes = course.segments(slideId).map((segment) => segment.code);
  const context = {
    course,
    icons: new Set(['lock', 'envelope', 'link']),
    illustrations: new Set(['placeholder-idea', 'phishing-email']),
  };
  return { doc, course, slideId, codes, context };
}

describe('finding a passage', () => {
  it('ignores spacing, tatweel, invisible marks, diacritics, letter variants and quotes', () => {
    expect(normalise('اكتشـــفْ رسالةَ').text).toBe(normalise('اكتشف رساله').text);
    expect(normalise('أنا إلى آخر').text).toBe(normalise('انا الي اخر').text);
    const rlm = String.fromCodePoint(0x200f);
    const isolate = (text: string) =>
      `${String.fromCodePoint(0x2066)}${text}${String.fromCodePoint(0x2069)}`;
    expect(normalise(`a${rlm}b ${isolate('c')}`).text).toBe('abc');
    expect(normalise('“links”').text).toBe(normalise('links').text);
    expect(normalise('“links” «x»').text).toBe(normalise('"links" "x"').text);
    expect(normalise('Café').text).toBe(normalise('Cafe').text);
  });

  it('gives back the script’s exact words, diacritics and all', () => {
    const script = 'تحقّقْ من المُرسِل. انظر إلى العنوان كاملاً.';
    const span = findSpan('تحقق من المرسل', script);
    expect(span && script.slice(span.start, span.end)).toBe('تحقّقْ من المُرسِل');
    expect(findSpan('Hover over "links"', 'Hover over “links” first.')).toEqual({
      start: 0,
      end: 18,
    });
    expect(findSpan('Something else', 'Hover over links')).toBeNull();
  });

  it('finds the closest passage for a miss', () => {
    expect(
      closestPassage('Check who sent it', ['Check the sender. Look at the whole address.']),
    ).toBe('Check the sender.');
  });
});

function outline(slide: Record<string, unknown>) {
  return { format: OUTLINE_FORMAT, version: OUTLINE_VERSION, slides: [slide] };
}

describe('reading an outline', () => {
  it('takes JSON as assistants send it, in a code block', () => {
    expect(parseOutline('Here you go:\n```json\n{"a":1}\n```')).toEqual({ outline: { a: 1 } });
    const bad = parseOutline('{"slides": [');
    expect('problem' in bad && bad.problem.text).toMatch(
      /isn't valid JSON.*Send the whole outline again/,
    );
  });

  it('says where every problem is, in words to paste back to the assistant', () => {
    const { slideId, context } = scripted();
    const plan = planOutline(
      outline({
        id: slideId,
        layout: 'title-points',
        points: [{ en: 'x', ar: 'y', icon: 'padlok' }],
      }),
      context,
    );
    expect(plan.problems.map((p) => p.text)).toEqual([
      expect.stringMatching(
        /^Slide 1: "layout" is "title-points", which Haoua doesn't have\..*Use one of: "titleAndBody"/,
      ),
      // Unknown names too, on a slide refused for another reason (Session 3, ADR 0051).
      'Slide 1, point 1: the icon "padlok" isn\'t one Haoua has. Use a name from the guide\'s icon list.',
    ]);
    const second = planOutline(
      outline({
        id: slideId,
        layout: 'titleAndBody',
        illustration: 'placeholder-idea',
        animation: { title: 'spin' },
        points: [{ en: 'x', ar: 'y', icon: 'lok', colour: 'pink' }],
      }),
      context,
    );
    expect(second.problems.map((p) => p.text)).toEqual([
      'Slide 1: the layout "titleAndBody" has no place for an illustration. Use "titlePointsIllustration", "titleIllustrationPoints" or "pictureAndText", or leave "illustration" out.',
      expect.stringContaining('Slide 1: the animation "spin" isn\'t a preset Haoua has.'),
      expect.stringContaining('Slide 1, point 1: "colour" must be one of: "primary"'),
      'Slide 1, point 1: the icon "lok" isn\'t one Haoua has. Did you mean "lock"? Use a name from the guide\'s icon list.',
    ]);
    // Names from other icon sets get ours; every unknown name in one pass, layers too.
    const names = planOutline(
      outline({
        id: slideId,
        layout: 'titlePointsIllustration',
        illustration: 'phishing',
        points: [{ en: 'x', ar: 'y', icon: 'settings' }],
        layers: [
          {
            name: 'More',
            button: { en: 'More', ar: 'المزيد' },
            points: [{ en: 'x', ar: 'y', icon: 'eye-off' }],
          },
        ],
      }),
      { ...context, icons: new Set(['gear', 'eye-slash', 'lock']) },
    );
    expect(names.problems.map((p) => p.text)).toEqual(
      expect.arrayContaining([
        'Slide 1: the illustration "phishing" isn\'t in the library. Did you mean "phishing-email"? Use a name from the guide\'s list of illustrations, or leave it out.',
        'Slide 1, point 1: the icon "settings" isn\'t one Haoua has. Did you mean "gear"? Use a name from the guide\'s icon list.',
        'Slide 1, layer "More", point 1: the icon "eye-off" isn\'t one Haoua has. Did you mean "eye-slash"? Use a name from the guide\'s icon list.',
      ]),
    );
    expect(messagesForAssistant(second)).toMatch(
      // Session 3 (ADR 0051): a fix round changes only what the messages say.
      /^Change only what these messages say\. Keep every other line exactly as it was, including every id, script and title\.\n\nHaoua checked the outline and found these problems\. Fix them/,
    );
  });

  it('counts the points against the layout', () => {
    const { slideId, context } = scripted();
    const point = { en: 'Check the sender.', ar: 'تحقّق من المرسل.' };
    const plan = planOutline(
      outline({ id: slideId, layout: 'titlePointsIllustration', points: Array(7).fill(point) }),
      context,
    );
    expect(plan.problems[0]?.text).toBe(
      'Slide 1: the layout "titlePointsIllustration" has room for 6 points; there are 7. Use fewer points, or put some on a layer (click to reveal).',
    );
  });

  it('needs to know which slide of the script each is; a slide with no "id" is new', () => {
    const { context } = scripted();
    expect(planOutline(outline({ layout: 'titleAndBody' }), context).problems[0]?.text).toMatch(
      /^None of the outline's slides has an "id" from this course, so Haoua can't tell which slide of the script each is\./,
    );
    const same = scripted();
    const known = outline({ id: same.slideId, layout: 'custom' });
    known.slides.push({ id: 'nope', layout: 'titleAndBody' });
    expect(planOutline(known, same.context).problems[0]?.text).toBe(
      'Slide 2: the "id" "nope" isn\'t a slide of this course. Keep each slide\'s "id" from the outline Haoua exported; a new slide has no "id".',
    );
  });

  it('lists text that isn’t in the script for the author, with the closest passage; a wrong source is a note', () => {
    const { slideId, codes, context } = scripted();
    const plan = planOutline(
      outline({
        id: slideId,
        layout: 'titleAndBody',
        points: [
          { en: 'Check who sent it', ar: 'تحقق من المرسل', source: codes[1] },
          { en: 'Hover over links first.', ar: 'مرر المؤشر فوق الروابط أولا.', source: codes[0] },
        ],
      }),
      context,
    );
    expect(plan.problems).toEqual([]);
    expect(plan.misses).toEqual([]);
    expect(plan.changes).toEqual([
      {
        key: 'words:1:point 1:en',
        slide: 1,
        title: 'Words not from the script',
        text: 'Slide 1, point 1 (English): "Check who sent it". The script\'s closest passage is: "Check the sender.".',
        words: plan.slides[0]?.texts[0],
      },
    ]);
    expect(messagesForAssistant(plan)).toMatch(
      /^Change only what these messages say\.[^\n]*\n\nThese are changes beyond the defaults\. The author approves each one in Haoua before it is built\./,
    );
    expect(plan.notes.map((n) => n.text)).toEqual([
      `Slide 1, point 2: "source" says ${codes[0]}, but the text is in ${codes[2]}. Haoua used ${codes[2]}.`,
    ]);
    const second = plan.slides[0]?.texts[1];
    expect(second?.found.en?.exact).toBe('Hover over “links” first.');
    expect(second?.found.ar?.exact).toBe('مرّر المؤشر فوق «الروابط» أولاً.');
  });
});

describe('a layout on a slide from the script import (Session 3, ADR 0049)', () => {
  function imported() {
    const setup = scripted();
    const { course, slideId } = setup;
    // As the import leaves a content slide: its title in a box, and a part put on the slide.
    addTitle(course, slideId, 'Phishing', 'التصيّد');
    const base = course.baseLayerId(slideId);
    course.addObject(slideId, base, {
      type: 'text',
      name: 'Text 2',
      rect: { x: 80, y: 200, width: 600, height: 80 },
      content: {
        en: paragraph('Hover over “links” first.'),
        ar: paragraph('مرّر المؤشر فوق «الروابط» أولاً.'),
      },
    });
    // Added by hand: stays.
    course.addObject(slideId, base, {
      type: 'text',
      name: 'Note',
      rect: { x: 80, y: 600, width: 600, height: 60 },
      content: { en: paragraph('Draft for review'), ar: paragraph('مسودة للمراجعة') },
    });
    const names = () =>
      toCourseJson(setup.doc)
        .slides.find((s) => s.id === slideId)
        ?.base.objects.map((object) => object.name)
        .sort();
    return { ...setup, names };
  }

  it('replaces the import’s title box and boxes of script text, never stacking a second title', () => {
    const { course, slideId, codes, context, names } = imported();
    const value = outline({
      id: slideId,
      layout: 'titleAndBody',
      title: { en: 'Spot a phishing email', ar: 'اكتشف رسالة التصيد', source: codes[0] },
      points: [{ en: 'Check the sender.', ar: 'تحقق من المرسل.', source: codes[1] }],
    });
    applyOutline(course, planOutline(value, context), assets);
    expect(names()).toEqual(['Note', 'Points', 'Title']);
  });

  it('changes the slide’s own title with the title on it, where the two matched (Session 3)', () => {
    const { doc, course, slideId, codes, context } = imported();
    const slideTitle = () => toCourseJson(doc).slides.find((s) => s.id === slideId)?.title;
    // The author named the slide apart from its title box in Arabic: that title stays theirs.
    course.setSlideTitle(slideId, 'ar', 'شريحة التصيد');
    const value = outline({
      id: slideId,
      layout: 'titleAndBody',
      title: { en: 'Spot a phishing email', ar: 'اكتشف رسالة التصيد', source: codes[0] },
      points: [{ en: 'Check the sender.', ar: 'تحقق من المرسل.', source: codes[1] }],
    });
    applyOutline(course, planOutline(value, context), assets);
    expect(slideTitle()).toEqual({ en: 'Spot a phishing email', ar: 'شريحة التصيد' });
    // Built again with another title, the slide's title follows the outline's box this time.
    const again = outline({
      id: slideId,
      layout: 'titleAndBody',
      title: { en: 'Why it matters', ar: 'لماذا يهمّ ذلك', source: codes[3] },
      points: [{ en: 'Check the sender.', ar: 'تحقق من المرسل.', source: codes[1] }],
    });
    applyOutline(course, planOutline(again, context), assets);
    expect(slideTitle()?.en).toBe('Why it matters');
  });

  it('reuses the import’s title box in the layout’s place when the outline keeps the title', () => {
    const { doc, course, slideId, codes, context, names } = imported();
    const value = outline({
      id: slideId,
      layout: 'titleAndBody',
      points: [{ en: 'Check the sender.', ar: 'تحقق من المرسل.', source: codes[1] }],
    });
    applyOutline(course, planOutline(value, context), assets);
    expect(names()).toEqual(['Note', 'Points', 'Title']);
    const title = toCourseJson(doc)
      .slides.find((s) => s.id === slideId)
      ?.base.objects.find((object) => object.name === 'Title');
    expect(title?.geometry.base).toMatchObject({ x: 80, y: 60, width: 1120, height: 90 });
  });
});

describe('points sized by their text (Session 3, ADR 0049)', () => {
  /** As the editor measures, roughly: lines of half-a-size-wide letters, 1.4 sizes high. */
  const measuring: OutlineAssets = {
    ...assets,
    measure: (course, slideId, objectIds, language) => {
      const heights = new Map<string, number>();
      for (const layerId of [course.baseLayerId(slideId), ...course.layerIds(slideId)]) {
        for (const id of objectIds) {
          if (!course.objectIds(slideId, layerId).includes(id)) continue;
          const object = course.object(slideId, layerId, id);
          const size =
            (object.get('style') as { text?: { size?: number } } | undefined)?.text?.size ?? 24;
          const width = readGeometry(object).base.width;
          const text = plainText(readContent(object)[language]);
          const lines = Math.max(1, Math.ceil((text.length * size * 0.5) / width));
          heights.set(id, Math.ceil(lines * size * 1.4) + 8);
        }
      }
      return heights;
    },
  };
  const long = (times: number) => ({
    en: 'Check the sender. Look at the whole address. '.repeat(times).trim(),
    ar: 'تحقّقْ من المُرسِل. انظر إلى العنوان كاملاً. '.repeat(times).trim(),
  });

  it('gives each row its text’s height in each language, rows never over one another', () => {
    const { doc, course, slideId, codes, context } = scripted();
    const value = outline({
      id: slideId,
      layout: 'titleTwoColumns',
      points: [
        { en: 'Check the sender.', ar: 'تحقّقْ من المُرسِل.', source: codes[1], icon: 'envelope' },
        { ...long(1), source: codes[1], icon: 'lock', ar: `${long(1).ar} ${long(1).ar}` },
        {
          en: 'Hover over “links” first.',
          ar: 'مرّر المؤشر فوق «الروابط» أولاً.',
          source: codes[2],
          icon: 'lock',
        },
      ],
    });
    const plan = planOutline(value, context);
    applyOutline(course, plan, measuring);
    const rows = toCourseJson(doc)
      .slides.find((s) => s.id === slideId)
      ?.base.objects.filter((object) => /^Point \d$/.test(object.name));
    for (const language of ['en', 'ar'] as const) {
      const boxes = (rows ?? []).map((row) => resolveGeometry(row.geometry, language));
      for (let i = 1; i < boxes.length; i++) {
        const above = boxes[i - 1] as { y: number; height: number };
        expect(boxes[i]?.y).toBeGreaterThanOrEqual(above.y + above.height);
      }
    }
    // The long Arabic point is taller than its English.
    const second = rows?.[1];
    expect(second && resolveGeometry(second.geometry, 'ar').height).toBeGreaterThan(
      (second && resolveGeometry(second.geometry, 'en').height) ?? 0,
    );
    expect(courseAfterOutline(course, plan, measuring)).toEqual([
      expect.objectContaining({ text: expect.stringMatching(/no result slide/) }),
    ]);
  });

  it('shrinks every point on the slide to one size, the smallest any column needs (Session 3)', () => {
    const { doc, course, slideId, codes, context } = scripted();
    const short = { en: 'Check the sender.', ar: 'تحقّقْ من المُرسِل.', source: codes[1] };
    const value = outline({
      id: slideId,
      layout: 'titleTwoColumns',
      // The first column fits as it is; the second, with icons, has to shrink.
      points: [short, short],
      secondColumn: Array.from({ length: 4 }, () => ({
        ...long(3),
        source: codes[1],
        icon: 'lock',
      })),
    });
    applyOutline(course, planOutline(value, context), measuring);
    const sizes = toCourseJson(doc)
      .slides.find((s) => s.id === slideId)
      ?.base.objects.filter((object) => object.name === 'Points' || /^Point \d$/.test(object.name))
      .map((object) => ('style' in object ? object.style?.text?.size : undefined));
    expect(sizes).toHaveLength(5);
    expect(new Set(sizes).size).toBe(1);
    expect(sizes?.[0]).toBeLessThan(24);
  });

  it('shrinks text that doesn’t fit, then says what still doesn’t, per slide and language', () => {
    const { course, slideId, codes, context } = scripted();
    const value = outline({
      id: slideId,
      layout: 'titleAndBody',
      points: Array.from({ length: 6 }, () => ({ ...long(14), source: codes[1] })),
    });
    const plan = planOutline(value, context);
    const messages = courseAfterOutline(course, plan, measuring).map((message) => message.text);
    expect(messages).toContain(
      "Slide 1: the points don't fit in Arabic, even at the smallest size. Use fewer or shorter points, or move details to reveal layers.",
    );
    applyOutline(course, plan, measuring);
    const box = course
      .objectIds(slideId, course.baseLayerId(slideId))
      .find(
        (id) => course.object(slideId, course.baseLayerId(slideId), id).get('outline') === 'points',
      );
    const size = (
      course.object(slideId, course.baseLayerId(slideId), box as string).get('style') as {
        text: { size: number };
      }
    ).text.size;
    expect(size).toBe(16);
  });
});

describe('words the author asked to change (Session 3, ADR 0049)', () => {
  it('keeps an edit marked "edited", listed for the author, where lenient matching would undo it', () => {
    const { doc, course, slideId, codes, context } = scripted();
    const value = outline({
      id: slideId,
      layout: 'titleAndBody',
      // A space added in the Arabic: matched leniently, the script's words would come back.
      title: {
        en: 'Spot a phishing email',
        ar: 'اكتشفْ  رسالةَ التصيّد',
        source: codes[0],
        edited: true,
      },
    });
    const plan = planOutline(value, context);
    expect(plan.problems).toEqual([]);
    // The English is the script's, word for word; the Arabic is the edit.
    expect(plan.changes).toEqual([
      expect.objectContaining({
        title: 'Words not from the script',
        text: expect.stringMatching(
          /^Slide 1, title \(Arabic\): "اكتشفْ {2}رسالةَ التصيّد"\. The script's closest passage is: "اكتشفْ رسالةَ التصيّد"\.$/,
        ),
      }),
    ]);
    expect(plan.differences).toEqual([]);
    const built = applyOutline(course, plan, assets);
    // Ticked before Build, the change counts as accepted after it (Session 3 on 0.8.3).
    const keys = new Set(plan.changes.map((change) => change.key));
    expect([...approvedBeforeBuild(plan, built, keys, new Set())]).toEqual([
      built.findIndex((item) => item.text.role === 'title'),
    ]);
    expect(approvedBeforeBuild(plan, built, new Set(), new Set()).size).toBe(0);
    const title = toCourseJson(doc)
      .slides.find((s) => s.id === slideId)
      ?.base.objects.find((object) => object.name === 'Title');
    const words = title && 'content' in title ? plainText(title.content.ar) : '';
    expect(words).toBe('اكتشفْ  رسالةَ التصيّد');
  });

  it('lists other text that differs from the script’s exact words, the script’s kept unless chosen', () => {
    const { doc, course, slideId, codes, context } = scripted();
    const value = outline({
      id: slideId,
      layout: 'titleAndBody',
      points: [{ en: 'Check the sender.', ar: 'تحقق من المرسل.', source: codes[1] }],
    });
    const plan = planOutline(value, context);
    expect(plan.changes).toEqual([]);
    expect(
      plan.differences.map(({ where, script, outline }) => ({ where, script, outline })),
    ).toEqual([
      { where: 'Slide 1, point 1 (Arabic)', script: 'تحقّقْ من المُرسِل.', outline: 'تحقق من المرسل.' },
    ]);
    expect(messagesForAssistant(plan)).toContain('mark the text "edited": true');
    const points = () => {
      const box = toCourseJson(doc)
        .slides.find((s) => s.id === slideId)
        ?.base.objects.find((object) => object.name === 'Points');
      return box && 'content' in box ? plainText(box.content.ar) : '';
    };
    applyOutline(course, plan, assets);
    expect(points()).toBe('تحقّقْ من المُرسِل.');
    // Chosen, the outline's words go on instead.
    const again = planOutline(value, context);
    const [difference] = again.differences;
    if (difference) difference.text.useOutline = { [difference.language]: true };
    const built = applyOutline(course, again, assets);
    expect(points()).toBe('تحقق من المرسل.');
    // The author's choice of the outline's words counts as accepting them after Build.
    const chosen = approvedBeforeBuild(again, built, new Set(), new Set([difference?.key ?? '']));
    expect([...chosen].map((index) => built[index]?.text.label)).toEqual(['point 1']);
  });
});

describe('fix rounds that drift (Session 3, ADR 0051)', () => {
  it('checks words against the course’s own script, and says where the outline’s copy changed', () => {
    const { course, doc, slideId, codes, context } = scripted();
    const exported = exportOutline(course, toCourseJson(doc));
    const slide = exported.slides.find((s) => s.id === slideId);
    if (!slide?.script || !slide.slideTitle) throw new Error('no script');
    // The assistant's own wording, written into its copy of the script, and an Arabic title.
    slide.script = slide.script.map((part, i) =>
      i === 1 ? { ...part, en: 'Check who sent it.' } : part,
    );
    slide.slideTitle = { ...slide.slideTitle, ar: 'عنوان آخر' };
    Object.assign(slide, {
      layout: 'titleAndBody',
      points: [{ en: 'Check who sent it.', ar: 'تحقّقْ من المُرسِل.', source: codes[1] }],
    });
    const plan = planOutline(JSON.parse(JSON.stringify(exported)), context);
    expect(plan.problems).toEqual([]);
    // Not in the course's script, whatever the outline's copy says.
    expect(plan.changes.map((change) => change.title)).toEqual(['Words not from the script']);
    expect(plan.warnings.map((warning) => warning.text)).toEqual([
      'The assistant changed the script on slide 1; Haoua ignored it and checked the words against the course\'s own script. Keep each "script" exactly as Haoua exported it.',
      'The assistant changed "slideTitle" on slide 1; Haoua ignored it. Keep each "slideTitle" exactly as Haoua exported it; a slide\'s title on screen is its "title".',
    ]);
    expect(messagesForAssistant(plan)).toContain('Haoua also noticed these:');
  });

  it('doesn’t warn when only the spacing of the script differs (Session 3 on 0.8.6)', () => {
    const { doc, course } = newTestCourse();
    const slideId = course.addSlide({ title: { en: 'Phishing', ar: 'التصيّد' } });
    const narrow = String.fromCodePoint(0x202f);
    const noBreak = String.fromCodePoint(0xa0);
    course.addSegment(slideId, {
      text: {
        en: paragraph(`Check the${noBreak}sender.`),
        ar: paragraph(`تحقّقْ${narrow}من${narrow}المُرسِل.`),
      },
    });
    const [code] = course.segments(slideId).map((segment) => segment.code);
    const context = { course, icons: new Set<string>(), illustrations: new Set<string>() };
    const exported = exportOutline(course, toCourseJson(doc));
    Object.assign(exported.slides.find((s) => s.id === slideId) ?? {}, {
      layout: 'titleAndBody',
      points: [{ en: 'Check the sender.', ar: `تحقّقْ${narrow}من${narrow}المُرسِل.`, source: code }],
    });
    applyOutline(course, planOutline(JSON.parse(JSON.stringify(exported)), context), assets);
    const again = exportOutline(course, toCourseJson(doc));
    // The assistant copies the narrow and no-break spaces as ordinary ones, everywhere.
    const copied = JSON.parse(JSON.stringify(again).replace(/\\u202f|\\u00a0|\u202f|\u00a0/g, ' '));
    expect(JSON.stringify(copied)).not.toContain(narrow);
    const plan = planOutline(copied, context);
    expect(plan.problems).toEqual([]);
    expect(plan.warnings).toEqual([]);
    expect(changedSlides(plan)).toEqual([]);
    // A changed word is still a change.
    const slide = copied.slides.find((s: { id?: string }) => s.id === slideId);
    slide.script[0].ar = 'تحقق من العنوان.';
    expect(planOutline(copied, context).warnings.map((w) => w.text)[0]).toContain(
      'The assistant changed the script on slide 1',
    );
  });

  it('flags a reveal button’s words repeated as a point on its slide', () => {
    const { slideId, codes, context } = scripted();
    const plan = planOutline(
      outline({
        id: slideId,
        layout: 'titleAndBody',
        points: [
          { en: 'Why it matters', ar: 'لماذا يهمّ ذلك', source: codes[3] },
          { en: 'Check the sender.', ar: 'تحقّقْ من المُرسِل.', source: codes[1] },
        ],
        layers: [
          {
            name: 'Why',
            button: { en: 'Why it matters', ar: 'لماذا يهمّ ذلك', source: codes[3] },
            points: [
              {
                en: 'One click can let attackers in.',
                ar: 'نقرة واحدة قد تُدخل المهاجمين.',
                source: codes[4],
              },
            ],
          },
        ],
      }),
      context,
    );
    expect(plan.problems).toEqual([]);
    expect(plan.warnings).toEqual([
      {
        slide: 1,
        text: 'Slide 1: the point "Why it matters" has the same words as the reveal button "Why it matters". A reveal button\'s words shouldn\'t also be a point on its slide: leave the point out, or move what it says onto the layer.',
      },
    ]);
  });
});

describe('building from an outline', () => {
  function built() {
    const setup = scripted();
    const { slideId, codes, context, course } = setup;
    const value = outline({
      id: slideId,
      layout: 'titlePointsIllustration',
      title: { en: 'Spot a phishing email', ar: 'اكتشف رسالة التصيد', source: codes[0] },
      points: [
        { en: 'Check the sender.', ar: 'تحقق من المرسل.', source: codes[1] },
        { en: 'Hover over "links" first.', ar: 'مرر المؤشر فوق "الروابط" أولا.', source: codes[2] },
      ],
      illustration: 'placeholder-idea',
      animation: { title: 'fadeIn', points: 'pointsOneByOne' },
      narration: true,
      layers: [
        {
          name: 'Why it matters',
          button: { en: 'Why it matters', ar: 'لماذا يهم ذلك', source: codes[3] },
          points: [
            {
              en: 'One click can let attackers in.',
              ar: 'نقرة واحدة قد تدخل المهاجمين.',
              source: codes[4],
            },
          ],
        },
      ],
    });
    const plan = planOutline(value, context);
    const items = applyOutline(course, plan, assets);
    return { ...setup, plan, items, value };
  }

  it('lays the slide out with the script’s exact words, mirrored for Arabic', () => {
    const { doc, slideId, codes, items } = built();
    const slide = toCourseJson(doc).slides.find((s) => s.id === slideId);
    const title = slide?.base.objects.find((o) => o.name === 'Title');
    const points = slide?.base.objects.find((o) => o.name === 'Points');
    expect(title && 'content' in title && plainText(title.content.ar)).toBe('اكتشفْ رسالةَ التصيّد');
    expect(points && 'content' in points && plainText(points.content.en)).toBe(
      'Check the sender.\nHover over “links” first.',
    );
    expect(points?.geometry.ar?.x).toBe(1280 - 80 - 680);
    expect(slide?.base.objects.some((o) => o.type === 'illustration')).toBe(true);
    // Narration: the points enter as their segments are heard.
    expect(points?.startsWith).toEqual({ segment: codes[1], offsetMs: 0 });
    expect(points?.animations[0]?.byParagraph?.segments?.en).toEqual([codes[1], codes[2]]);
    expect(items.every((item) => item.objectId)).toBe(true);
  });

  it('builds click to reveal: a button, a layer with its points and a Close button', () => {
    const { doc, course, slideId, codes } = built();
    const slide = toCourseJson(doc).slides.find((s) => s.id === slideId);
    const layer = slide?.layers.find((l) => l.name === 'Why it matters');
    const opener = slide?.base.objects.find((o) => o.type === 'button');
    expect(opener && 'content' in opener && plainText(opener.content.ar)).toBe('لماذا يهمّ ذلك');
    expect(
      slide?.base.triggers.some(
        (t) => t.actions[0]?.type === 'showLayer' && t.actions[0].layerId === layer?.id,
      ),
    ).toBe(true);
    expect(layer?.objects.map((o) => o.name)).toEqual(['Panel', 'Points', 'Close button']);
    // Its segment is heard on the layer.
    expect(course.segments(slideId).find((s) => s.code === codes[4])?.layerId).toBe(layer?.id);
  });

  it('replaces what an earlier outline built, keeps what the author added, in one undo step', () => {
    const { doc, course, slideId, context, value } = built();
    const base = course.baseLayerId(slideId);
    const mine = course.addObject(slideId, base, {
      type: 'text',
      name: 'My note',
      rect: { x: 0, y: 0, width: 10, height: 10 },
    });
    const undo = createUndoManager(doc);
    applyOutline(course, planOutline(value, context), assets);
    const names = course
      .objectIds(slideId, base)
      .map((id) => String(course.object(slideId, base, id).get('name')));
    expect(names.filter((name) => name === 'Title')).toHaveLength(1);
    expect(names).toContain('My note');
    expect(course.layerIds(slideId)).toHaveLength(1);
    undo.undo();
    expect(course.objectIds(slideId, base)).toContain(mine);
  });

  it('puts icons in rows, each at its point’s start, in the icon’s colour role', () => {
    const { doc, course, slideId, codes, context } = scripted();
    applyOutline(
      course,
      planOutline(
        outline({
          id: slideId,
          layout: 'titleAndBody',
          points: [
            {
              en: 'Check the sender.',
              ar: 'تحقق من المرسل.',
              source: codes[1],
              icon: 'envelope',
              colour: 'accent',
            },
            {
              en: 'One click can let attackers in.',
              ar: 'نقرة واحدة قد تدخل المهاجمين.',
              icon: 'lock',
            },
          ],
          animation: { points: 'pointsOneByOne' },
        }),
        context,
      ),
      assets,
    );
    const objects = toCourseJson(doc).slides.find((s) => s.id === slideId)?.base.objects ?? [];
    const icons = objects.filter((o) => o.type === 'icon');
    expect(icons.map((icon) => icon.type === 'icon' && icon.glyph.name)).toEqual([
      'envelope',
      'lock',
    ]);
    expect(icons[0]?.type === 'icon' && icons[0].colour).toBe(DEFAULT_PALETTE.accent);
    expect(
      objects.filter((o) => o.name.startsWith('Point ')).map((o) => o.timeline.startMs),
    ).toEqual([0, 700]);
  });

  it('changes only the words of a custom slide’s boxes', () => {
    const { course, slideId, context } = scripted();
    const base = course.baseLayerId(slideId);
    const box = course.addObject(slideId, base, {
      type: 'text',
      name: 'Mine',
      rect: { x: 5, y: 5, width: 100, height: 50 },
      content: { en: paragraph('old'), ar: paragraph('قديم') },
    });
    applyOutline(
      course,
      planOutline(
        outline({
          id: slideId,
          layout: 'custom',
          points: [{ en: 'Check the sender.', ar: 'تحقق من المرسل.', object: box }],
        }),
        context,
      ),
      assets,
    );
    const content = readContent(course.object(slideId, base, box));
    expect(plainText(content.ar)).toBe('تحقّقْ من المُرسِل.');
    expect(course.objectIds(slideId, base)).toEqual([box]);
  });

  it('emphasises parts while they show, says what is wrong, and exports it', () => {
    const { doc, course, slideId, codes, context } = scripted();
    const value = outline({
      id: slideId,
      layout: 'titlePointsIllustration',
      title: { en: 'Spot a phishing email', ar: 'اكتشف رسالة التصيد', source: codes[0] },
      points: [{ en: 'Check the sender.', ar: 'تحقق من المرسل.', source: codes[1] }],
      illustration: 'placeholder-idea',
      emphasis: [{ part: 'illustration', effect: 'teeter', after: 2.5 }],
    });
    const plan = planOutline(value, context);
    expect(plan.problems).toEqual([]);
    applyOutline(course, plan, assets);
    const slide = toCourseJson(doc).slides.find((s) => s.id === slideId);
    const picture = slide?.base.objects.find((o) => o.type === 'illustration');
    expect(picture?.emphasis).toMatchObject({ effect: 'teeter', atMs: 2500 });
    const exported = exportOutline(course, toCourseJson(doc)).slides.find((s) => s.id === slideId);
    expect(exported?.emphasis).toEqual([{ part: 'illustration', effect: 'teeter', after: 2.5 }]);
    const wrong = planOutline(
      outline({
        ...value.slides[0],
        emphasis: [
          { part: 'subtitle', effect: 'pulse' },
          { part: 'title', effect: 'wobble', after: -1 },
        ],
      }),
      context,
    );
    expect(wrong.problems.map((p) => p.text)).toEqual([
      expect.stringContaining(
        'emphasis 1: "part" must be one of: "title", "points", "illustration"',
      ),
      expect.stringContaining(
        'emphasis 2: "effect" must be one of: "pulse", "grow", "spin", "colourPulse", "teeter"',
      ),
      expect.stringContaining('emphasis 2: "after" is a number of seconds, from 0 to 600'),
    ]);
  });

  it('moves parts along paths when the timeline starts, mirrored in Arabic, and fades the slide in', () => {
    const { doc, course, slideId, codes, context } = scripted();
    const value = outline({
      id: slideId,
      layout: 'titlePointsIllustration',
      title: { en: 'Spot a phishing email', ar: 'اكتشف رسالة التصيد', source: codes[0] },
      points: [{ en: 'Check the sender.', ar: 'تحقق من المرسل.', source: codes[1] }],
      illustration: 'placeholder-idea',
      paths: [{ part: 'illustration', shape: 'arc', toward: 'start', distance: 'long' }],
      transition: 'fade',
    });
    const plan = planOutline(value, context);
    expect(plan.problems).toEqual([]);
    applyOutline(course, plan, assets);
    const slide = toCourseJson(doc).slides.find((s) => s.id === slideId);
    const picture = slide?.base.objects.find((o) => o.type === 'illustration');
    expect(picture?.paths).toMatchObject([{ shape: 'arc', dx: -400, dy: 0, mirror: true }]);
    expect(slide?.base.triggers).toContainEqual(
      expect.objectContaining({
        event: { type: 'timelineStart' },
        actions: [{ type: 'movePath', objectId: picture?.id, pathId: picture?.paths?.[0]?.id }],
      }),
    );
    expect(slide?.transition).toEqual({ effect: 'fade', durationMs: 500 });
    // Built again, the old path and its trigger go: nothing is left pointing at nothing.
    applyOutline(course, planOutline(value, context), assets);
    expect(checkCourse(toCourseJson(doc)).filter((i) => i.code === 'brokenTrigger')).toEqual([]);
    // Exported as named, never in pixels.
    const exported = exportOutline(course, toCourseJson(doc)).slides.find((s) => s.id === slideId);
    expect(exported?.paths).toEqual([
      { part: 'illustration', shape: 'arc', toward: 'start', distance: 'long' },
    ]);
    expect(exported?.transition).toBe('fade');
  });

  it('scrolls a policy in a panel; its confirm button waits for the end, and so does Next', () => {
    const { doc, course, slideId, codes, context } = scripted();
    const value = outline({
      id: slideId,
      layout: 'titleAndBody',
      title: { en: 'Spot a phishing email', ar: 'اكتشف رسالة التصيد', source: codes[0] },
      points: [
        {
          en: 'Check the sender. Look at the whole address.',
          ar: 'تحقق من المرسل. انظر إلى العنوان كاملا.',
          source: codes[1],
        },
        {
          en: 'One click can let attackers in.',
          ar: 'نقرة واحدة قد تدخل المهاجمين.',
          source: codes[4],
        },
      ],
      scrolling: { confirm: { en: 'Why it matters', ar: 'لماذا يهم ذلك', source: codes[3] } },
    });
    const plan = planOutline(value, context);
    expect(plan.problems).toEqual([]);
    applyOutline(course, plan, assets);
    const read = () => toCourseJson(doc).slides.find((s) => s.id === slideId);
    const slide = read();
    const panel = slide?.base.objects.find((o) => o.type === 'panel');
    const text = slide?.base.objects.find((o) => o.name === 'Points');
    const button = slide?.base.objects.find((o) => o.name === 'Confirm button');
    expect(text?.panelId).toBe(panel?.id);
    expect(text && 'content' in text && plainText(text.content.en)).toBe(
      'Check the sender. Look at the whole address.\nOne click can let attackers in.',
    );
    expect(slide?.base.triggers.map((t) => t.event.type)).toContain('panelEnd');
    const next = slide?.base.triggers.find(
      (t) => t.event.type === 'click' && t.event.target.kind === 'player',
    );
    expect(next?.conditions).toHaveLength(1);
    expect(button && 'content' in button && plainText(button.content.ar)).toBe('لماذا يهمّ ذلك');

    // Built again: one panel, one condition on Next, the same variable.
    applyOutline(course, planOutline(value, context), assets);
    const again = read();
    expect(again?.base.objects.filter((o) => o.type === 'panel')).toHaveLength(1);
    const nextAgain = again?.base.triggers.find(
      (t) => t.event.type === 'click' && t.event.target.kind === 'player',
    );
    expect(nextAgain?.conditions).toEqual(next?.conditions);
    expect(
      toCourseJson(doc).variables.filter((v) => v.name.startsWith('Read to the end')),
    ).toHaveLength(1);
    expect(checkCourse(toCourseJson(doc)).filter((i) => i.code === 'brokenTrigger')).toEqual([]);
    const exported = exportOutline(course, toCourseJson(doc)).slides.find((s) => s.id === slideId);
    expect(exported?.scrolling?.confirm?.source).toBe(codes[3]);
    expect(exported?.points).toHaveLength(2);

    // Without scrolling, Next no longer waits.
    const plain = { ...value, slides: [{ ...value.slides[0], scrolling: undefined }] };
    applyOutline(course, planOutline(JSON.parse(JSON.stringify(plain)), context), assets);
    const after = read()?.base.triggers.find(
      (t) => t.event.type === 'click' && t.event.target.kind === 'player',
    );
    expect(after?.conditions).toEqual([]);
  });

  it('says where scrolling can’t go', () => {
    const { slideId, context } = scripted();
    const plan = planOutline(
      outline({ id: slideId, layout: 'titlePointsIllustration', scrolling: {} }),
      context,
    );
    expect(plan.problems.map((p) => p.text)).toContain(
      'Slide 1: "scrolling" works with the layout "titleAndBody".',
    );
  });

  it('puts conditions on Next and opens a layer when a variable changes, by name', () => {
    const { doc, course, slideId, codes, context } = scripted();
    course.addVariable({ name: 'Q1 Score', type: 'number', defaultValue: 0 });
    const value = outline({
      id: slideId,
      layout: 'titleAndBody',
      title: { en: 'Spot a phishing email', ar: 'اكتشف رسالة التصيد', source: codes[0] },
      layers: [
        {
          name: 'Why it matters',
          button: { en: 'Why it matters', ar: 'لماذا يهم ذلك', source: codes[3] },
          points: [
            {
              en: 'One click can let attackers in.',
              ar: 'نقرة واحدة قد تدخل المهاجمين.',
              source: codes[4],
            },
          ],
        },
      ],
      next: {
        match: 'any',
        when: [
          { opened: 'Why it matters' },
          { variable: 'q1 score', operator: 'greaterThan', value: 50 },
        ],
      },
      onVariableChange: [{ variable: 'Q1 Score', show: 'Why it matters' }],
    });
    const plan = planOutline(value, context);
    expect(plan.problems).toEqual([]);
    applyOutline(course, plan, assets);
    const slide = () => toCourseJson(doc).slides.find((s) => s.id === slideId);
    const opener = slide()?.base.objects.find((o) => o.name === 'Why it matters button');
    const next = () =>
      slide()?.base.triggers.find(
        (t) => t.event.type === 'click' && t.event.target.kind === 'player',
      );
    expect(next()?.match).toBe('any');
    expect(next()?.conditions).toEqual([
      { kind: 'state', objectId: opener?.id, is: true, state: 'visited' },
      { variableId: expect.any(String), operator: 'greaterThan', value: 50 },
    ]);
    expect(slide()?.base.triggers.some((t) => t.event.type === 'variableChange')).toBe(true);
    // Exported by name, and read back the same.
    const exported = exportOutline(course, toCourseJson(doc));
    expect(exported.variables).toEqual([{ name: 'Q1 Score', type: 'number' }]);
    const back = exported.slides.find((s) => s.id === slideId);
    expect(back?.next).toEqual({
      match: 'any',
      when: [
        { opened: 'Why it matters' },
        { variable: 'Q1 Score', operator: 'greaterThan', value: 50 },
      ],
    });
    expect(back?.onVariableChange).toEqual([{ variable: 'Q1 Score', show: 'Why it matters' }]);
    // Built without them, Next no longer waits.
    const without = JSON.parse(JSON.stringify(value));
    delete without.slides[0].next;
    delete without.slides[0].onVariableChange;
    applyOutline(course, planOutline(without, context), assets);
    expect(next()?.conditions).toEqual([]);
    expect(slide()?.base.triggers.some((t) => t.event.type === 'variableChange')).toBe(false);
  });

  it('grades a slide by its reveal layers, exports it, and stops when the outline does', () => {
    const { doc, course, slideId, codes, context } = scripted();
    const value = outline({
      id: slideId,
      layout: 'titleAndBody',
      title: { en: 'Spot a phishing email', ar: 'اكتشف رسالة التصيد', source: codes[0] },
      layers: [
        {
          name: 'Why it matters',
          button: { en: 'Why it matters', ar: 'لماذا يهم ذلك', source: codes[3] },
          points: [
            {
              en: 'One click can let attackers in.',
              ar: 'نقرة واحدة قد تدخل المهاجمين.',
              source: codes[4],
            },
          ],
        },
      ],
      graded: { when: [{ opened: 'Why it matters' }] },
    });
    const plan = planOutline(value, context);
    expect(plan.problems).toEqual([]);
    applyOutline(course, plan, assets);
    const slide = () => toCourseJson(doc).slides.find((s) => s.id === slideId);
    const opener = slide()?.base.objects.find((o) => o.name === 'Why it matters button');
    expect(slide()?.question?.type).toBe('graded');
    expect(slide()?.question?.correctWhen).toEqual({
      match: 'all',
      conditions: [{ kind: 'state', objectId: opener?.id, is: true, state: 'visited' }],
    });
    // Exported as a content slide the outline can change again.
    const back = exportOutline(course, toCourseJson(doc)).slides.find((s) => s.id === slideId);
    expect(back?.kind).toBe('content');
    expect(back?.graded).toEqual({ when: [{ opened: 'Why it matters' }] });
    // Built again the same, still graded; without "graded", a plain slide again.
    applyOutline(course, planOutline(value, context), assets);
    expect(slide()?.question?.type).toBe('graded');
    const without = JSON.parse(JSON.stringify(value));
    delete without.slides[0].graded;
    applyOutline(course, planOutline(without, context), assets);
    expect(slide()?.kind).toBe('content');
    expect(slide()?.question).toBeUndefined();
  });

  it('says what is wrong with "graded"', () => {
    const { slideId, context } = scripted();
    const plan = planOutline(
      outline({ id: slideId, layout: 'titleAndBody', graded: { when: [] } }),
      context,
    );
    expect(plan.problems.map((m) => m.text)).toContain(
      'Slide 1: "graded" needs "when", a list of conditions.',
    );
  });

  it('tells the assistant what each quiz slide is, in full, and changes nothing as exported', () => {
    const { doc, course, context } = scripted();
    const question = addQuestionSlide(course, null, 'multipleResponse');
    const result = addResultSlide(course, question);
    const exported = exportOutline(course, toCourseJson(doc));
    expect(exported.slides.find((s) => s.id === question)).toMatchObject({
      kind: 'question',
      question: {
        type: 'multipleResponse',
        prompt: expect.any(Object),
        choices: expect.any(Array),
      },
    });
    expect(exported.slides.find((s) => s.id === result)?.result).toEqual({
      questions: [question],
      reported: true,
      passMark: 80,
      review: true,
    });
    const plan = planOutline(exported, context);
    expect(plan.problems).toEqual([]);
    expect(plan.changes).toEqual([]);
    expect(changedSlides(plan)).toEqual([]);
  });

  it('changes a result’s pass mark, attempts, time limit and Review quiz when asked (Session 3)', () => {
    const { doc, course, context } = scripted();
    const question = addQuestionSlide(course, null, 'multipleChoice');
    const result = addResultSlide(course, question);
    const exported = exportOutline(course, toCourseJson(doc));
    const slide = exported.slides.find((s) => s.id === result);
    if (!slide?.result) throw new Error('no result');
    Object.assign(slide.result, { passMark: 70, attempts: 2, timeLimit: 15, review: false });
    const plan = planOutline(exported, context);
    expect(plan.problems).toEqual([]);
    expect(plan.changes.map((change) => [change.title, change.text])).toEqual([
      ['Pass mark changed', 'Slide 3: from 80% to 70%, for the whole course.'],
      ['Attempts changed', 'Slide 3: from as many as they like to 2.'],
      ['Time limit changed', 'Slide 3: from none to 15 minutes.'],
      ['Review quiz button removed', "Slide 3: learners can't go back through their answers."],
    ]);
    applyOutline(course, plan, assets);
    const json = toCourseJson(doc);
    expect(json.settings.quiz.passMarkPercent).toBe(70);
    expect(json.slides.find((s) => s.id === result)?.result).toMatchObject({
      attempts: 2,
      timeLimit: { minutes: 15, moreTime: true },
    });
    expect(
      json.slides
        .find((s) => s.id === result)
        ?.base.objects.some((object) => object.name === 'Review button'),
    ).toBe(false);
    // Questions scored and the reported result are Haoua's: said, not built.
    const again = exportOutline(course, toCourseJson(doc));
    const kept = again.slides.find((s) => s.id === result);
    if (!kept?.result) throw new Error('no result');
    kept.result.questions = [];
    expect(planOutline(again, context).misses.map((miss) => miss.text)).toEqual([
      'Slide 3: which questions a result scores, and which result goes to the LMS, are set in Haoua. Leave "questions" and "reported" as exported.',
    ]);
  });

  it('says what it won’t build: a "kind" of question with no question, points on a result (Session 3)', () => {
    const { doc, course, slideId, context } = scripted();
    const question = addQuestionSlide(course, null, 'multipleChoice');
    const result = addResultSlide(course, question);
    const exported = exportOutline(course, toCourseJson(doc));
    const content = exported.slides.find((s) => s.id === slideId);
    const results = exported.slides.find((s) => s.id === result);
    if (!content || !results) throw new Error('no slides');
    content.kind = 'question';
    results.points = [{ en: 'Well done', ar: 'أحسنت' }];
    const plan = planOutline(exported, context);
    expect(plan.problems).toEqual([]);
    expect(plan.misses.map((miss) => miss.text)).toEqual([
      'Slide 1: "kind" is "question", but the slide has no question marked, so Haoua made nothing of it. To make it a question, give it "question" with its "type", "prompt" and "choices" from the slide\'s script (see "Marking a question" in the guide). To keep it a content slide, set "kind" back to "content".',
      'Slide 3: it is a result slide, so Haoua doesn\'t build the outline\'s "points" on it. To change the result, use "result": its "passMark", "attempts", "timeLimit" and "review".',
    ]);
    expect(changedSlides(plan)).toEqual([]);
    expect(messagesForAssistant(plan)).toContain(
      '"kind" is "question", but the slide has no question',
    );
  });

  it('adds, removes and reorders slides when asked, and makes a question slide a content slide (Session 3)', () => {
    const { doc, course, slideId, codes, context } = scripted();
    const question = addQuestionSlide(course, null, 'multipleChoice');
    const other = course.addSlide({ title: { en: 'Other', ar: 'أخرى' } });
    const before = toCourseJson(doc).slides.map((slide) => slide.id);
    const exported = exportOutline(course, toCourseJson(doc));
    const byId = (id: string) => exported.slides.find((s) => s.id === id);
    const quiz = byId(question);
    if (!quiz) throw new Error('no question');
    // The question slide becomes a content slide; "Other" goes; a new slide comes first.
    Object.assign(quiz, {
      kind: 'content',
      layout: 'titleAndBody',
      title: { en: 'Why it matters', ar: 'لماذا يهمّ ذلك', source: codes[3] },
    });
    delete quiz.question;
    Object.assign(byId(other) ?? {}, { remove: true });
    const added = {
      layout: 'titleAndBody' as const,
      title: { en: 'One click can let attackers in.', ar: 'نقرة واحدة قد تُدخل المهاجمين.' },
    };
    const value = {
      ...exported,
      slides: [added, quiz, byId(slideId), byId(other)].filter(Boolean),
    };
    const plan = planOutline(value, context);
    expect(plan.problems).toEqual([]);
    // The question slide has no script of its own, so its new title's words are listed too.
    expect(plan.changes.map((change) => change.title)).toEqual([
      'Slide added',
      'Words not from the script',
      'Words not from the script',
      'Made into a content slide',
      'Slide removed',
      'Slides in a new order',
    ]);
    expect(plan.removed).toEqual([other]);
    applyOutline(course, plan, assets);
    const slides = toCourseJson(doc).slides;
    expect(slides).toHaveLength(before.length);
    expect(slides.map((slide) => slide.id).slice(1)).toEqual([question, slideId]);
    // The new slide's words are found in the course's script, wherever they are.
    expect(slides[0]?.title).toEqual(added.title);
    expect(slides[1]?.kind).toBe('content');
    expect(slides[1]?.question).toBeUndefined();
    expect(slides[1]?.layers).toEqual([]);
    expect(
      plan.changes
        .filter((change) => change.title === 'Words not from the script')
        .map((change) => change.slide),
    ).toEqual([2, 2]);
  });

  it('marks the language choice slide, and keeps it as it is (Session 3)', () => {
    const { doc, course, context } = scripted();
    const choose = addLanguageChoiceSlide(course, null);
    const exported = exportOutline(course, toCourseJson(doc));
    expect(exported.slides.find((s) => s.id === choose)?.languageChoice).toBe(true);
    const plan = planOutline(exported, context);
    expect(plan.changes).toEqual([]);
    expect(changedSlides(plan)).toEqual([]);
  });

  it('exports each slide’s title to copy from, and takes a title copied from it (stage AC)', () => {
    const { doc, course, slideId, codes, context } = scripted();
    const exported = exportOutline(course, toCourseJson(doc)).slides.find((s) => s.id === slideId);
    expect(exported?.slideTitle).toEqual({ en: 'Phishing', ar: 'التصيّد' });
    const plan = planOutline(
      outline({
        id: slideId,
        layout: 'titleAndBody',
        title: { en: 'Phishing', ar: 'التصيّد' },
        points: [{ en: 'Check the sender.', ar: 'تحقّق من المرسل.', source: codes[1] }],
      }),
      context,
    );
    expect(plan.problems).toEqual([]);
    expect(plan.misses).toEqual([]);
  });

  it('says, before building, that a slide would be stranded and the course never completed', () => {
    const { doc, course, slideId, codes, context } = scripted();
    course.updateSettings({ player: { restrictedNavigation: true } });
    const after = course.addSlide({ title: { en: 'After', ar: 'بعد' } });
    const value = outline({
      id: slideId,
      layout: 'titleAndBody',
      title: { en: 'Spot a phishing email', ar: 'اكتشف رسالة التصيد', source: codes[0] },
      navigation: { hide: ['next'] },
    });
    const plan = planOutline(value, context);
    expect(plan.problems).toEqual([]);
    const before = JSON.stringify(toCourseJson(doc));
    const messages = courseAfterOutline(course, plan, assets);
    // Checked on a copy: the course itself hasn't changed.
    expect(JSON.stringify(toCourseJson(doc))).toBe(before);
    const index = toCourseJson(doc).slides.findIndex((s) => s.id === after) + 1;
    expect(messages).toContainEqual({
      slide: index,
      text: expect.stringMatching(/no learner could reach it/),
    });
    expect(messages).toContainEqual({ text: expect.stringMatching(/no result slide/) });
    expect(messagesForAssistant({ ...plan, course: messages })).toMatch(
      /no learner could reach it/,
    );
  });

  it('sets a slide’s navigation, exports it, and keeps it when an outline leaves it out', () => {
    const { doc, course, slideId, codes, context } = scripted();
    const value = outline({
      id: slideId,
      layout: 'titleAndBody',
      title: { en: 'Spot a phishing email', ar: 'اكتشف رسالة التصيد', source: codes[0] },
      navigation: { revisit: 'resume', hide: ['previous'], menu: false },
    });
    const plan = planOutline(value, context);
    expect(plan.problems).toEqual([]);
    applyOutline(course, plan, assets);
    const slide = () => toCourseJson(doc).slides.find((s) => s.id === slideId);
    expect(slide()).toMatchObject({
      revisit: 'resume',
      hideButtons: ['previous'],
      hideFromMenu: true,
    });
    const back = exportOutline(course, toCourseJson(doc)).slides.find((s) => s.id === slideId);
    expect(back?.navigation).toEqual({ revisit: 'resume', hide: ['previous'], menu: false });
    const without = JSON.parse(JSON.stringify(value));
    delete without.slides[0].navigation;
    applyOutline(course, planOutline(without, context), assets);
    expect(slide()?.revisit).toBe('resume');
    // Given again without "revisit": the default.
    applyOutline(
      course,
      planOutline(outline({ ...value.slides[0], navigation: {} }), context),
      assets,
    );
    expect(slide()?.revisit).toBeUndefined();
    expect(slide()?.hideFromMenu).toBeUndefined();
  });

  it('puts a video the project has in the picture’s place, by file name, and exports it', () => {
    const { doc, course, slideId, codes, context } = scripted();
    const value = outline({
      id: slideId,
      layout: 'pictureAndText',
      title: { en: 'Spot a phishing email', ar: 'اكتشف رسالة التصيد', source: codes[0] },
      video: 'Welcome.mp4',
    });
    // Not in the project yet: said in words, with what to do.
    expect(planOutline(value, context).problems.map((p) => p.text)).toEqual([
      expect.stringMatching(
        /^Slide 1: the project has no videos yet. Add the video in Haoua Studio/,
      ),
    ]);
    course.registerAsset({
      key: `${'b'.repeat(64)}.mp4`,
      sha256: 'b'.repeat(64),
      ext: 'mp4',
      mime: 'video/mp4',
      bytes: 1000,
      name: 'Welcome.mp4',
      durationMs: 42_000,
    });
    expect(
      planOutline(outline({ ...value.slides[0], video: 'Intro.mp4' }), context).problems[0]?.text,
    ).toBe(
      'Slide 1: the project has no video called "Intro.mp4". Use one of: "Welcome.mp4", or leave it out.',
    );
    expect(
      planOutline(outline({ ...value.slides[0], layout: 'titleAndBody' }), context).problems[0]
        ?.text,
    ).toMatch(/the layout "titleAndBody" has no place for a video/);
    expect(
      planOutline(outline({ ...value.slides[0], illustration: 'placeholder-idea' }), context)
        .problems[0]?.text,
    ).toBe('Slide 1: a slide has room for a "video" or an "illustration", not both.');

    const plan = planOutline(value, context);
    expect(plan.problems).toEqual([]);
    applyOutline(course, plan, assets);
    const slide = toCourseJson(doc).slides.find((s) => s.id === slideId);
    const video = slide?.base.objects.find((object) => object.type === 'video');
    expect(video).toMatchObject({ name: 'Welcome', start: 'timeline', muted: false });
    // The slide is long enough to hold it.
    expect(slide?.durationMs).toBe(42_000);
    const back = exportOutline(course, toCourseJson(doc));
    expect(back.videos).toEqual(['Welcome.mp4']);
    expect(back.slides.find((s) => s.id === slideId)?.video).toBe('Welcome.mp4');
    // Built again, there is still one video.
    applyOutline(course, planOutline(value, context), assets);
    expect(
      toCourseJson(doc)
        .slides.find((s) => s.id === slideId)
        ?.base.objects.filter((object) => object.type === 'video'),
    ).toHaveLength(1);
  });

  it('says what is wrong with "navigation"', () => {
    const { slideId, context } = scripted();
    const plan = planOutline(
      outline({
        id: slideId,
        layout: 'titleAndBody',
        navigation: { revisit: 'always', hide: ['menu'], menu: 'no' } as never,
      }),
      context,
    );
    expect(plan.problems.map((m) => m.text)).toEqual(
      expect.arrayContaining([
        'Slide 1: "revisit" must be "resume" or "reset".',
        'Slide 1: "hide" must be a list of: "previous", "next", "submit".',
        'Slide 1: "menu" must be true or false.',
      ]),
    );
  });

  it('tells the assistant about the music, the seekbar and the last day, read only', () => {
    const { doc, course } = scripted();
    course.setExpiresOn('2027-06-30');
    course.updateSettings({ player: { seekbar: 'free' } });
    const exported = exportOutline(course, toCourseJson(doc));
    expect(exported.course).toMatchObject({ seekbar: 'free', expiresOn: '2027-06-30' });
    expect(exported.course?.music).toBeUndefined();
  });

  it('says which names don’t exist', () => {
    const { slideId, context } = scripted();
    const plan = planOutline(
      outline({
        id: slideId,
        layout: 'titleAndBody',
        next: { when: [{ opened: 'Nowhere' }, { variable: 'Missing', value: true }] },
      }),
      context,
    );
    expect(plan.problems.map((p) => p.text)).toEqual([
      'Slide 1, next condition 1: "Nowhere" isn\'t one of this slide\'s "layers".',
      'Slide 1, next condition 2: the course has no variables yet; leave this out.',
    ]);
  });

  it('says what is wrong with a path', () => {
    const { slideId, context } = scripted();
    const plan = planOutline(
      outline({
        id: slideId,
        layout: 'titleAndBody',
        paths: [{ part: 'illustration', shape: 'zigzag', toward: 'left' }],
        transition: 'dissolve',
      }),
      context,
    );
    expect(plan.problems.map((p) => p.text)).toEqual([
      'Slide 1: "transition" must be "fade" or "none".',
      'Slide 1, path 1: the slide has no "illustration" to move.',
      'Slide 1, path 1: "shape" must be "line" or "arc".',
      'Slide 1, path 1: "toward" must be one of: "start", "end", "top", "bottom".',
    ]);
  });

  it('hides the course background on a slide, and exports it hidden', () => {
    const { doc, course, slideId, context } = scripted();
    const hide = outline({ id: slideId, layout: 'custom', hideBackground: true });
    const plan = planOutline(hide, context);
    expect(changedSlides(plan)).toHaveLength(1);
    applyOutline(course, plan, assets);
    expect(toCourseJson(doc).slides.find((s) => s.id === slideId)?.hideBackground).toBe(true);
    const exported = exportOutline(course, toCourseJson(doc));
    expect(exported.slides.find((s) => s.id === slideId)?.hideBackground).toBe(true);
    // Already hidden: nothing to change.
    expect(changedSlides(planOutline(hide, context))).toHaveLength(0);
    expect(
      planOutline(outline({ id: slideId, layout: 'custom', hideBackground: 'yes' }), context)
        .problems[0]?.text,
    ).toBe('Slide 1: "hideBackground" must be true or false.');
  });
});

describe('export as outline', () => {
  it('writes the course back out with its IDs, script and what the outline built', () => {
    const setup = scripted();
    const { course, doc, slideId, codes, context } = setup;
    const value = outline({
      id: slideId,
      layout: 'titlePointsIllustration',
      title: { en: 'Spot a phishing email', ar: 'اكتشف رسالة التصيد' },
      points: [{ en: 'Check the sender.', ar: 'تحقق من المرسل.', icon: 'envelope' }],
      illustration: 'placeholder-idea',
      layers: [
        {
          name: 'More',
          button: { en: 'Why it matters', ar: 'لماذا يهم ذلك' },
          points: [{ en: 'One click can let attackers in.', ar: 'نقرة واحدة قد تدخل المهاجمين.' }],
        },
      ],
    });
    applyOutline(course, planOutline(value, context), assets);
    const exported = exportOutline(course, toCourseJson(doc));
    const slide = exported.slides.find((s) => s.id === slideId);
    expect(slide?.layout).toBe('titlePointsIllustration');
    expect(slide?.title?.source).toBe(codes[0]);
    expect(slide?.points).toEqual([
      { en: 'Check the sender.', ar: 'تحقّقْ من المُرسِل.', source: codes[1], icon: 'envelope' },
    ]);
    expect(slide?.illustration).toBe('placeholder-idea');
    expect(slide?.layers?.[0]?.points[0]?.source).toBe(codes[4]);
    expect(slide?.script?.[1]).toEqual({ code: codes[1], en: SCRIPT[1][0], ar: SCRIPT[1][1] });
    // It reads back as it was.
    const again = planOutline(JSON.parse(JSON.stringify(exported)), context);
    expect(again.problems).toEqual([]);
    expect(again.misses).toEqual([]);
  });

  it('describes each slide exactly as built, so an outline sent back unchanged changes nothing (Session 3)', () => {
    const { course, doc, slideId, codes, context } = scripted();
    const point = (index: 1 | 2 | 4, icon: string, colour?: string) => ({
      en: SCRIPT[index][0],
      ar: SCRIPT[index][1],
      source: codes[index],
      icon,
      ...(colour ? { colour } : {}),
    });
    const designed = {
      id: slideId,
      layout: 'titleTwoColumns',
      title: { en: SCRIPT[0][0], ar: SCRIPT[0][1], source: codes[0] },
      // The second point's icon is the first's warning colour; the columns sit side by side,
      // their rows at the same heights.
      points: [point(1, 'envelope', 'accent'), point(2, 'lock')],
      secondColumn: [point(4, 'link', 'textAccent'), point(2, 'envelope')],
      animation: { points: 'pointsOneByOne' },
    };
    const measured: OutlineAssets = {
      ...assets,
      glyph: (name) => (['lock', 'envelope', 'link'].includes(name) ? glyph(name) : null),
    };
    applyOutline(course, planOutline(outline(designed), context), measured);
    const exported = exportOutline(course, toCourseJson(doc));
    const slide = exported.slides.find((s) => s.id === slideId);
    const { script: _script, slideTitle: _title, ...described } = slide ?? {};
    expect(described).toEqual({ ...designed, kind: 'content' });

    // Sent back unchanged, nothing is built again.
    const back = planOutline(JSON.parse(JSON.stringify(exported)), context);
    expect(back.problems).toEqual([]);
    expect(outlineChangesCourse(back)).toBe(false);
    // One word changed, the slide is built again from it, and exports as asked.
    const edited = { ...designed };
    edited.secondColumn = [point(4, 'link', 'textAccent')];
    applyOutline(course, planOutline(outline(edited), context), measured);
    const after = exportOutline(course, toCourseJson(doc)).slides.find((s) => s.id === slideId);
    expect(after?.secondColumn).toEqual(edited.secondColumn);
    expect(after?.points).toEqual(designed.points);

    // A slide built before columns and icons were marked reads by where things are.
    for (const layerId of [course.baseLayerId(slideId)]) {
      for (const objectId of course.objectIds(slideId, layerId)) {
        const object = course.object(slideId, layerId, objectId);
        object.delete('outlineColumn');
        object.delete('outlinePoint');
      }
    }
    const older = exportOutline(course, toCourseJson(doc)).slides.find((s) => s.id === slideId);
    expect(older?.points).toEqual(designed.points);
    expect(older?.secondColumn).toEqual(edited.secondColumn);
  });
});

describe('the AI authoring guide', () => {
  const guide = authoringGuide({
    palette: DEFAULT_PALETTE,
    illustrations: [
      {
        id: 'phishing-email',
        title: 'A phishing email',
        use: 'phishing and suspicious emails',
        placeholder: false,
      },
      { id: 'placeholder-idea', title: 'Placeholder: an idea', placeholder: true },
    ],
  });

  it('fits a free plan’s context', () => {
    expect(guide.length).toBeLessThan(GUIDE_BUDGET);
  });

  it('puts confidentiality and the verbatim rule first, and lists what the validator knows', () => {
    expect(guide.indexOf('Keep client material confidential')).toBeLessThan(
      guide.indexOf('## The defaults'),
    );
    // Session 3 (ADR 0048): the defaults first, then what the author may ask for.
    expect(guide.indexOf('## The defaults')).toBeLessThan(guide.indexOf('## When the author asks'));
    expect(guide).toMatch(/1\. \*\*Copy on-screen text from the script, word for word\.\*\*/);
    for (const name of [
      'titlePointsIllustration',
      'pointsOneByOne',
      '`accent` (#B91C1C)',
      'shield-check',
    ]) {
      expect(guide).toContain(name);
    }
    expect(guide).toContain('A prompt to paste');
  });

  it('names each illustration with its use, and none on more than two slides (Session 3)', () => {
    expect(guide).toContain(
      '- `phishing-email`: A phishing email. Use it for phishing and suspicious emails.',
    );
    expect(guide).toContain('prefer a different illustration on every slide');
    expect(guide).toContain("Use one twice only when no other fits that slide's topic");
    expect(guide).toContain("A button's words must not also be a point on the same slide");
    // Placeholders aren't offered to assistants.
    expect(guide).not.toContain('placeholder-idea');
  });

  it('has an example the validator accepts as written', () => {
    const json = /```json\n([\s\S]*?)```/.exec(guide)?.[1] ?? '';
    const example = JSON.parse(json);
    expect(example.format).toBe(OUTLINE_FORMAT);
    expect(example.slides[0].layers[0].points).toHaveLength(1);
  });

  it('says how much each layout holds, and that a point is usually its heading (Session 3)', () => {
    expect(guide).toContain(
      'Its points fit in about 13 lines of 50 characters, counted in the longer language',
    );
    expect(guide).toContain('A point should usually be its heading');
  });

  it('marks a question with the outline’s own fields, in a full example, and no markers', () => {
    const blocks = [...guide.matchAll(/```json\n([\s\S]*?)```/g)].map((match) => match[1] ?? '');
    const example = JSON.parse(blocks[1] ?? '{}');
    expect(example.kind).toBe('question');
    expect(example.question.prompt).toMatchObject({
      en: expect.any(String),
      ar: expect.any(String),
    });
    expect(example.question.choices).toHaveLength(4);
    for (const choice of example.question.choices) expect(choice.source).toMatch(/^S\d\d_\d\d$/);
    expect(guide).toContain('Otherwise leave "right" out, and don\'t ask the author');
    expect(guide).not.toMatch(/\[CORRECT\]|\[Q\]|marked script/);
  });
});

describe('a reveal made from a slide’s script (stage AC)', () => {
  it('makes a button and a layer of each heading over its explanation, the rest on the slide', () => {
    const { doc, course } = newTestCourse();
    const slideId = course.addSlide({ title: { en: 'Best practices', ar: 'أفضل الممارسات' } });
    const lines = (...texts: string[]) => texts.map((text) => paragraph(text)[0]) as RichText;
    course.addSegment(slideId, {
      kind: 'text',
      text: { en: paragraph('Follow these habits.'), ar: paragraph('اتبع هذه العادات.') },
    });
    course.addSegment(slideId, {
      kind: 'point',
      text: {
        en: lines('Lock your screen', 'Press Windows+L when you leave your desk.'),
        ar: lines('اقفل شاشتك', 'اضغط ويندوز+L عند مغادرة مكتبك.'),
      },
    });
    course.addSegment(slideId, {
      kind: 'point',
      text: {
        en: lines('Report odd emails', 'Use the Report button, then delete the email.'),
        ar: lines('أبلغ عن الرسائل الغريبة', 'استخدم زر الإبلاغ، ثم احذف الرسالة.'),
      },
    });
    const made = revealOutline(course, slideId);
    if (!('outline' in made)) throw new Error(made.problem);
    expect(made.reveals).toBe(2);
    const context = { course, icons: new Set<string>(), illustrations: new Set<string>() };
    const plan = planOutline(made.outline, context);
    expect(plan.problems).toEqual([]);
    expect(plan.misses).toEqual([]);
    applyOutline(course, plan, assets);
    const slide = toCourseJson(doc).slides.find((s) => s.id === slideId);
    expect(slide?.layers.map((layer) => layer.name)).toEqual([
      'Lock your screen',
      'Report odd emails',
    ]);
    // Each heading is heard on its layer, and Next waits for both to be opened.
    const heard = course.segments(slideId).map((segment) => segment.layerId);
    expect(heard[1]).toBe(slide?.layers[0]?.id);
    expect(heard[2]).toBe(slide?.layers[1]?.id);
    const next = slide?.base.triggers.find(
      (t) => t.event.type === 'click' && t.event.target.kind === 'player',
    );
    expect(next?.conditions).toHaveLength(2);
  });

  it('says why when there is nothing to reveal or too much', () => {
    const { course } = newTestCourse();
    const slideId = course.addSlide();
    course.addSegment(slideId, {
      kind: 'text',
      text: { en: paragraph('One line.'), ar: paragraph('سطر.') },
    });
    expect(revealOutline(course, slideId)).toEqual({ problem: 'noHeadings' });
  });
});

describe('a table in an outline (Phase 5, 5A6)', () => {
  it('builds a table from the script, cell by cell, and exports it back', () => {
    const { doc, course, slideId, codes, context } = scripted();
    const value = outline({
      id: slideId,
      layout: 'titleAndBody',
      title: { en: 'Spot a phishing email', ar: 'اكتشف رسالة التصيد', source: codes[0] },
      table: {
        rows: [
          [
            { en: 'Why it matters', ar: 'لماذا يهم ذلك', source: codes[3] },
            {
              en: 'Hover over "links" first.',
              ar: 'مرر المؤشر فوق "الروابط" أولا.',
              source: codes[2],
            },
          ],
          [
            { en: 'Check the sender.', ar: 'تحقق من المرسل.', source: codes[1] },
            {
              en: 'One click can let attackers in.',
              ar: 'نقرة واحدة قد تدخل المهاجمين.',
              source: codes[4],
            },
          ],
        ],
      },
    });
    const plan = planOutline(value, context);
    expect(plan.problems).toEqual([]);
    applyOutline(course, plan, assets);
    const slide = toCourseJson(doc).slides.find((s) => s.id === slideId);
    const table = slide?.base.objects.find((o) => o.type === 'table');
    if (table?.type !== 'table') throw new Error('no table');
    expect(table.rows).toHaveLength(2);
    expect(table.columns).toHaveLength(2);
    expect(table.header.row).toBe(true);
    expect(plainText(table.rows[1]?.cells[1]?.content.ar ?? [])).toBe(
      'نقرة واحدة قد تُدخل المهاجمين.',
    );
    expect(plainText(table.rows[0]?.cells[1]?.content.en ?? [])).toBe('Hover over “links” first.');
    const exported = exportOutline(course, toCourseJson(doc)).slides.find((s) => s.id === slideId);
    expect(exported?.table?.rows.map((row) => row.map((cell) => cell.en))).toEqual([
      ['Why it matters', 'Hover over “links” first.'],
      ['Check the sender.', 'One click can let attackers in.'],
    ]);
    expect(exported?.points).toBeUndefined();
  });

  it('says what is wrong with a table: uneven rows, or a table and points together', () => {
    const { slideId, context } = scripted();
    const cell = { en: 'Why it matters', ar: 'لماذا يهم ذلك' };
    const uneven = planOutline(
      outline({ id: slideId, layout: 'titleAndBody', table: { rows: [[cell, cell], [cell]] } }),
      context,
    );
    expect(uneven.problems.map((p) => p.text).join('\n')).toMatch(/same number of cells \(2\)/);
    const both = planOutline(
      outline({
        id: slideId,
        layout: 'titleAndBody',
        points: [cell],
        table: { rows: [[cell]] },
      }),
      context,
    );
    expect(both.problems.map((p) => p.text).join('\n')).toMatch(/a table or points, not both/);
  });
});
