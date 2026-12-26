import type { RichText } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import type * as Y from 'yjs';
import { checkCourse } from './check';
import { convertPlaceholders, resolveRich } from './details';
import { toCourseJson } from './export';
import { MIGRATION_ORIGIN } from './origins';
import { readRichText } from './rich-text';
import { newTestCourse } from './test-utils';
import { createUndoManager } from './undo';

const para = (text: string): RichText => [{ type: 'paragraph', content: [{ type: 'text', text }] }];

function courseWithDetails() {
  const { doc, course } = newTestCourse();
  const client = course.addDetail('ClientName', { en: 'Contoso', ar: 'كونتوسو' });
  const email = course.addDetail('ITSupportEmail', { en: 'it@contoso.com', ar: 'it@contoso.com' });
  const slideId = course.addSlide({
    title: { en: '{ClientName} at a glance', ar: 'لمحة عن {ClientName}' },
  });
  const layerId = course.baseLayerId(slideId);
  return { doc, course, client, email, slideId, layerId };
}

describe('company details', () => {
  it('are named like placeholders, unique in the course, and edited per language', () => {
    const { course, client } = courseWithDetails();
    expect(() => course.addDetail('ClientName')).toThrow(/already used/);
    expect(() => course.addDetail('Client Name')).toThrow(/Start the name with a letter/);
    course.addVariable({ name: 'Score2', type: 'number' });
    expect(() => course.addDetail('Score2')).toThrow(/already used/);
    course.renameDetail(client, 'Client');
    course.setDetailValue(client, 'ar', 'شركة كونتوسو');
    expect(course.details().find((d) => d.id === client)).toMatchObject({
      name: 'Client',
      value: { en: 'Contoso', ar: 'شركة كونتوسو' },
    });
  });

  it('are written out on export: references, typed placeholders and plain fields', () => {
    const { doc, course, client, slideId, layerId } = courseWithDetails();
    course.setCourseTitle('en', '{ClientName} Phishing basics');
    course.addObject(slideId, layerId, {
      type: 'text',
      name: 'Body',
      rect: { x: 0, y: 0, width: 100, height: 40 },
      content: {
        en: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'Welcome to ' },
              { type: 'variable', variableId: client },
            ],
          },
        ],
        ar: para('اكتب إلى {ITSupportEmail}'),
      },
    });
    const json = toCourseJson(doc);
    expect(json.title.en).toBe('Contoso Phishing basics');
    expect(json.slides[0]?.title).toEqual({ en: 'Contoso at a glance', ar: 'لمحة عن كونتوسو' });
    const body = json.slides[0]?.base.objects.find((o) => o.name === 'Body');
    expect(body && 'content' in body ? body.content.en : null).toEqual([
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Welcome to ' },
          { type: 'text', text: 'Contoso' },
        ],
      },
    ]);
    // An email in Arabic text stays one left-to-right unit.
    expect(body && 'content' in body ? body.content.ar : null).toEqual(
      para('اكتب إلى \u2066it@contoso.com\u2069'),
    );
    // Details aren't variables: the player never sees them.
    expect(json.variables).toEqual([]);
  });

  it('leave an empty value as its placeholder, so publishing waits for it', () => {
    const { doc, course, client } = courseWithDetails();
    course.setDetailValue(client, 'ar', '');
    const json = toCourseJson(doc);
    expect(json.slides[0]?.title.ar).toBe('لمحة عن {ClientName}');
    expect(checkCourse(json).filter((issue) => issue.code === 'placeholderText')).toEqual([
      expect.objectContaining({ field: 'slideTitle', language: 'ar', detail: '{ClientName}' }),
    ]);
  });

  it('turn typed placeholders in rich text into references, keeping the formatting around them', () => {
    const { doc, course, client, email, slideId, layerId } = courseWithDetails();
    const box = course.addObject(slideId, layerId, {
      type: 'text',
      name: 'Body',
      rect: { x: 0, y: 0, width: 100, height: 40 },
      content: {
        en: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'Hi {ClientName}, write to ', marks: { bold: true } },
              { type: 'text', text: '{ITSupportEmail} or {Unknown}.' },
            ],
          },
        ],
      },
    });
    const segment = course.addSegment(slideId, { text: { en: para('{ClientName} staff') } });
    expect(convertPlaceholders(doc, MIGRATION_ORIGIN)).toBe(3);
    const content = course
      .objectAt({ slideId, layerId, objectId: box })
      .get('content') as Y.Map<Y.XmlFragment>;
    expect(readRichText(content.get('en'))).toEqual([
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Hi ', marks: { bold: true } },
          { type: 'variable', variableId: client },
          { type: 'text', text: ', write to ', marks: { bold: true } },
          { type: 'variable', variableId: email },
          { type: 'text', text: ' or {Unknown}.' },
        ],
      },
    ]);
    expect(course.segments(slideId).find((s) => s.id === segment)?.text.en).toEqual([
      {
        type: 'paragraph',
        content: [
          { type: 'variable', variableId: client },
          { type: 'text', text: ' staff' },
        ],
      },
    ]);
    // Nothing is left to convert.
    expect(convertPlaceholders(doc, MIGRATION_ORIGIN)).toBe(0);
  });

  it('are undone like any edit', () => {
    const { doc, course } = newTestCourse();
    const undo = createUndoManager(doc, { captureTimeoutMs: 0 });
    course.addDetail('PolicyName', { en: 'Acceptable use' });
    undo.undo();
    expect(course.details()).toEqual([]);
  });
});

describe('links to company details (Phase 5)', () => {
  it('writes a link’s {Name} out per language, as any detail', () => {
    const details = [
      {
        id: 'd1',
        name: 'PolicyURL',
        value: { en: 'https://client.example/policy', ar: 'https://client.example/ar/policy' },
      },
    ];
    const rich: RichText = [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'policy', marks: { link: { href: '{PolicyURL}' } } }],
      },
    ];
    const href = (language: 'en' | 'ar') => {
      const [block] = resolveRich(rich, details, language);
      const run = block?.type === 'paragraph' ? block.content[0] : undefined;
      return run?.type === 'text' ? run.marks?.link?.href : undefined;
    };
    expect(href('en')).toBe('https://client.example/policy');
    expect(href('ar')).toBe('https://client.example/ar/policy');
  });
});
