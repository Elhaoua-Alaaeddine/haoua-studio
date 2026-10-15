import type { BoxStyle, Course, CourseObject, Rect, RichText } from '@haoua/course-format';

/** A small course for player tests. For tests only. */

const STYLE: BoxStyle = {
  fill: null,
  stroke: null,
  strokeWidth: 0,
  cornerRadius: 0,
  padding: 8,
  verticalAlign: 'top',
  opacity: 1,
  text: { size: 24, color: '#1F2937' },
};

export function text(value: string): RichText {
  return [{ type: 'paragraph', content: [{ type: 'text', text: value }] }];
}

function common(id: string, rect: Partial<Rect> = {}) {
  return {
    id,
    name: id,
    geometry: { base: { x: 10, y: 20, width: 300, height: 100, rotation: 0, ...rect } },
    altText: { en: '', ar: '' },
    decorative: false,
    tabOrder: null,
    timeline: { startMs: 0, endMs: null },
    animations: [],
    hiddenAtStart: false,
  };
}

export function textObject(id: string, en: string, ar: string): CourseObject {
  return {
    ...common(id),
    type: 'text',
    content: { en: text(en), ar: text(ar) },
    textDirection: {},
    style: STYLE,
  };
}

export function testCourse(
  objects: CourseObject[] = [],
  layerObjects: CourseObject[] = [],
): Course {
  return {
    formatVersion: 1,
    id: 'course000001',
    title: { en: 'Test', ar: 'اختبار' },
    settings: {
      stage: { width: 1280, height: 720 },
      defaultLanguage: 'en',
      textDirection: { en: 'ltr', ar: 'rtl' },
      numerals: 'latn',
      fonts: { en: 'Raleway', ar: 'Tajawal' },
      quiz: { passMarkPercent: 80, allowRetry: true },
      player: {
        restrictedNavigation: false,
        resumePrompt: true,
        showMenu: true,
        showProgress: true,
      },
      labels: { en: {}, ar: {} },
    },
    variables: [{ id: 'attempts0001', name: 'Attempts', type: 'number', defaultValue: 2 }],
    slides: [
      {
        id: 'slide0000001',
        kind: 'content',
        title: { en: 'One', ar: 'واحد' },
        durationMs: 5000,
        base: { id: 'base00000001', name: '', objects, triggers: [] },
        layers: [{ id: 'layer0000001', name: 'Feedback', objects: layerObjects, triggers: [] }],
      },
      {
        id: 'slide0000002',
        kind: 'content',
        title: { en: 'Two', ar: 'اثنان' },
        durationMs: 5000,
        base: { id: 'base00000002', name: '', objects: [], triggers: [] },
        layers: [],
      },
    ],
    assets: [],
  };
}

export { common as objectCommon, STYLE as testStyle };
