import type { CourseObject, Slide } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { objectCommon, testCourse, testStyle, text, textObject } from '../test-course';
import type { RenderContext } from './objects';
import { renderObject } from './objects';
import { updateVariables } from './rich-text';
import { renderSlide, setLayerVisible, setModalLayer } from './slide';

function context(language: 'en' | 'ar' = 'en', values: Record<string, number> = {}): RenderContext {
  return {
    language,
    numerals: 'latn',
    textDirection: language === 'ar' ? 'rtl' : 'ltr',
    font: language === 'ar' ? 'Tajawal' : 'Raleway',
    assetUrl: (key) => `assets/${key}`,
    variable: (id) => (id in values ? { type: 'number', value: values[id] ?? 0 } : undefined),
  };
}

describe('renderObject', () => {
  it('places the object with its geometry for the current language', () => {
    const object: CourseObject = {
      ...textObject('body', 'Phishing', 'التصيّد'),
      geometry: { base: { x: 80, y: 170, width: 720, height: 220, rotation: 0 }, ar: { x: 480 } },
    };
    const en = renderObject(object, context('en'));
    const ar = renderObject(object, context('ar'));
    expect([en.style.left, en.style.top, en.style.width]).toEqual(['80px', '170px', '720px']);
    expect(ar.style.left).toBe('480px');
    expect(ar.textContent).toBe('التصيّد');
  });

  it('sets the text direction from the course, unless the box overrides it', () => {
    const plain = textObject('body', 'Hi', 'مرحبا');
    expect(
      renderObject(plain, context('ar')).querySelector('.haoua-text-content')?.getAttribute('dir'),
    ).toBe('rtl');
    const code = { ...plain, textDirection: { ar: 'ltr' as const } } as CourseObject;
    const content = renderObject(code, context('ar')).querySelector('.haoua-text-content');
    expect(content?.getAttribute('dir')).toBe('ltr');
    expect(content?.getAttribute('lang')).toBe('ar');
  });

  it('uses the language variant of an image, with alt text in that language', () => {
    const image: CourseObject = {
      ...objectCommon('shot'),
      type: 'image',
      media: { base: 'shared.png', ar: 'arabic.png' },
      fit: 'contain',
      crop: null,
      altText: { en: 'Screenshot', ar: 'لقطة شاشة' },
    };
    const img = renderObject(image, context('ar')).querySelector('img');
    expect(img?.getAttribute('src')).toBe('assets/arabic.png');
    expect(img?.getAttribute('alt')).toBe('لقطة شاشة');
    expect(renderObject(image, context('en')).querySelector('img')?.getAttribute('src')).toBe(
      'assets/shared.png',
    );
  });

  it('hides decorative objects from screen readers', () => {
    const panel: CourseObject = {
      ...objectCommon('panel'),
      type: 'shape',
      shape: 'rectangle',
      decorative: true,
      content: { en: [], ar: [] },
      textDirection: {},
      style: testStyle,
    };
    expect(renderObject(panel, context()).getAttribute('aria-hidden')).toBe('true');
  });

  it('renders buttons and hotspots as real buttons with accessible names', () => {
    const hotspot: CourseObject = {
      ...objectCommon('sender'),
      type: 'hotspot',
      shape: 'rectangle',
      altText: { en: 'Sender address', ar: 'عنوان المرسل' },
    };
    const element = renderObject(hotspot, context('ar'));
    expect(element.tagName).toBe('BUTTON');
    expect(element.getAttribute('aria-label')).toBe('عنوان المرسل');
    const button: CourseObject = {
      ...objectCommon('next'),
      type: 'button',
      content: { en: text('Continue'), ar: text('متابعة') },
      textDirection: {},
      style: testStyle,
    };
    expect(renderObject(button, context('en')).tagName).toBe('BUTTON');
  });
});

describe('variables in text', () => {
  it('render inside <bdi> and refresh when the value changes', () => {
    const score: CourseObject = {
      ...textObject('score', '', ''),
      content: {
        en: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'Your score: ' },
              { type: 'variable', variableId: 'builtin.score', format: 'percent' },
            ],
          },
        ],
        ar: [],
      },
    } as CourseObject;
    const element = renderObject(score, context('en', { 'builtin.score': 0 }));
    const isolate = element.querySelector('bdi');
    expect(isolate?.textContent).toBe('0%');
    updateVariables(element, context('en', { 'builtin.score': 80 }));
    expect(element.textContent).toBe('Your score: 80%');
  });
});

describe('renderSlide', () => {
  const course = testCourse(
    [
      { ...textObject('first', 'First', 'أول'), tabOrder: 2 } as CourseObject,
      { ...textObject('second', 'Second', 'ثان'), tabOrder: 1 } as CourseObject,
      textObject('third', 'Third', 'ثالث'),
    ],
    [textObject('feedback', 'Well done', 'أحسنت')],
  );
  const slide = course.slides[0] as Slide;

  it('starts with only the base layer visible', () => {
    const view = renderSlide(slide, context());
    expect(view.layers.get('base00000001')?.hidden).toBe(false);
    expect(view.layers.get('layer0000001')?.hidden).toBe(true);
    setLayerVisible(view, 'layer0000001', true);
    expect(view.layers.get('layer0000001')?.hidden).toBe(false);
  });

  it('orders the DOM by tab order but keeps z-order for drawing', () => {
    const view = renderSlide(slide, context());
    const base = view.layers.get('base00000001');
    const ids = [...(base?.children ?? [])].map((child) => (child as HTMLElement).dataset.objectId);
    expect(ids).toEqual(['second', 'first', 'third']);
    expect(view.objects.get('first')?.style.zIndex).toBe('0');
    expect(view.objects.get('third')?.style.zIndex).toBe('2');
  });

  it('makes each layer its own stacking context, above the layers before it', () => {
    // An object's z-index then only competes inside its layer: the base layer's top object
    // (z-index 2) can never cover a layer's bottom object (z-index 0).
    const view = renderSlide(slide, context());
    expect(view.layers.get('base00000001')?.style.zIndex).toBe('0');
    expect(view.layers.get('layer0000001')?.style.zIndex).toBe('1');
    expect(view.objects.get('feedback')?.style.zIndex).toBe('0');
  });

  it('turns a feedback layer into a modal dialog and the rest of the slide inert', () => {
    const view = renderSlide(slide, context());
    setLayerVisible(view, 'layer0000001', true);
    const layer = setModalLayer(view, 'layer0000001');
    const base = view.layers.get('base00000001');
    expect(layer?.getAttribute('role')).toBe('dialog');
    expect(layer?.getAttribute('aria-modal')).toBe('true');
    expect(layer?.hasAttribute('inert')).toBe(false);
    expect(base?.hasAttribute('inert')).toBe(true);
    const label = layer?.getAttribute('aria-labelledby') ?? '';
    expect(layer?.querySelector(`#${label}`)?.textContent).toBe('Well done');

    setModalLayer(view, null);
    expect(base?.hasAttribute('inert')).toBe(false);
    expect(layer?.hasAttribute('role')).toBe(false);
  });
});

describe('email addresses and links in text', () => {
  const tokens = (value: string) => {
    const element = renderObject(textObject('t', value, value), context('ar'));
    return [...element.querySelectorAll('.haoua-token')].map((token) => ({
      text: token.textContent,
      dir: token.getAttribute('dir'),
    }));
  };

  it('keeps an address as one left-to-right unit, leaving the full stop outside', () => {
    expect(tokens('مثل it-support@examp1e-mail.com.')).toEqual([
      { text: 'it-support@examp1e-mail.com', dir: 'ltr' },
    ]);
  });

  it('does the same for web links', () => {
    expect(tokens('Go to https://examp1e-mail.com/reset, then www.example.org.')).toEqual([
      { text: 'https://examp1e-mail.com/reset', dir: 'ltr' },
      { text: 'www.example.org', dir: 'ltr' },
    ]);
  });

  it('leaves ordinary text alone', () => {
    const element = renderObject(textObject('t', 'Act within 24 hours.', ''), context('en'));
    expect(element.querySelector('.haoua-token')).toBeNull();
    expect(element.textContent).toBe('Act within 24 hours.');
  });
});

describe('links in text (Phase 5)', () => {
  const linked = (href: string): CourseObject =>
    ({
      ...textObject('body', 'x', 'y'),
      content: {
        en: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'Read ' },
              { type: 'text', text: 'the ', marks: { link: { href } } },
              { type: 'text', text: 'policy', marks: { bold: true, link: { href } } },
            ],
          },
        ],
        ar: [],
      },
    }) as CourseObject;
  const withLabel = (extra: Partial<RenderContext> = {}): RenderContext => ({
    ...context('en'),
    newWindowLabel: '(opens in a new window)',
    ...extra,
  });

  it('opens in a new window, one link for neighbouring runs, and says so to screen readers', () => {
    const element = renderObject(linked('https://example.com/policy'), withLabel());
    const links = element.querySelectorAll('a');
    expect(links).toHaveLength(1);
    const link = links[0];
    expect(link?.getAttribute('href')).toBe('https://example.com/policy');
    expect(link?.target).toBe('_blank');
    expect(link?.rel).toBe('noopener noreferrer');
    expect(link?.textContent).toBe('the policy (opens in a new window)');
    expect(link?.querySelector('.haoua-visually-hidden')?.textContent).toBe(
      ' (opens in a new window)',
    );
  });

  it('shows links as plain text in a button, in text the learner clicks, and for unsafe addresses', () => {
    const button = { ...linked('https://example.com'), type: 'button' } as CourseObject;
    expect(renderObject(button, withLabel()).querySelector('a')).toBeNull();
    const clicked = withLabel({ clickable: new Set(['body']) });
    expect(renderObject(linked('https://example.com'), clicked).querySelector('a')).toBeNull();
    const unsafe = renderObject(linked('javascript:alert(1)'), withLabel());
    expect(unsafe.querySelector('a')).toBeNull();
    expect(unsafe.textContent).toBe('Read the policy');
  });

  it('draws links on the editor’s stage without an address to follow', () => {
    const element = renderObject(linked('https://example.com'), withLabel({ linksInert: true }));
    const link = element.querySelector('a');
    expect(link?.hasAttribute('href')).toBe(false);
    expect(link?.className).toBe('haoua-link');
  });
});

describe('tables (Phase 5)', () => {
  const cell = (id: string, en: string, ar: string) => ({
    id,
    content: { en: text(en), ar: text(ar) },
  });
  const table = {
    ...textObject('table1', '', ''),
    type: 'table',
    columns: [
      { id: 'c1', width: 1 },
      { id: 'c2', width: 3 },
    ],
    rows: [
      { id: 'r1', cells: [cell('r1:c1', 'Who', 'من'), cell('r1:c2', 'Phone', 'الهاتف')] },
      { id: 'r2', cells: [cell('r2:c1', 'IT', 'الدعم'), cell('r2:c2', '1234', '١٢٣٤')] },
    ],
    header: { row: true, column: true },
    headerFill: '#EEEEEE',
  } as unknown as CourseObject;

  it('is a real table, its header row and column marked, columns sized by their shares', () => {
    const element = renderObject(table, context('en'));
    const grid = element.querySelector('table');
    expect(grid?.dir).toBe('ltr');
    const headers = [...element.querySelectorAll('th')].map((th) => [
      th.textContent,
      th.getAttribute('scope'),
    ]);
    expect(headers).toEqual([
      ['Who', 'col'],
      ['Phone', 'col'],
      ['IT', 'row'],
    ]);
    expect(element.querySelector('td')?.textContent).toBe('1234');
    const widths = [...element.querySelectorAll('col')].map((col) => col.style.width);
    expect(widths).toEqual(['25%', '75%']);
  });

  it('runs right to left in Arabic, with the Arabic text', () => {
    const element = renderObject(table, context('ar'));
    expect(element.querySelector('table')?.dir).toBe('rtl');
    expect(element.querySelector('th')?.textContent).toBe('من');
  });
});
