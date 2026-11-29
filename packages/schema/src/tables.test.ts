import type { RichText, TableObject } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { checkCourse } from './check';
import { toCourseJson } from './export';
import { findInCourse, replaceMatches } from './find';
import { newTestCourse } from './test-utils';
import { applyTranslationImport, translationRows } from './translation-table';

// Tables (Phase 5, stage 5A6, ADR 0041): structure shared, cell text per language.

const words = (text: string): RichText => [
  { type: 'paragraph', content: [{ type: 'text', text }] },
];

function withTable() {
  const { doc, course } = newTestCourse();
  const slideId = course.addSlide();
  const layerId = course.baseLayerId(slideId);
  const objectId = course.addObject(slideId, layerId, {
    type: 'table',
    name: 'Contacts',
    rect: { x: 100, y: 100, width: 600, height: 200 },
    rows: 2,
    columns: 2,
  });
  const address = { slideId, layerId, objectId };
  const table = () =>
    toCourseJson(doc, { resolveDetails: false })
      .slides.find((s) => s.id === slideId)
      ?.base.objects.find((o) => o.id === objectId) as TableObject;
  return { doc, course, address, table };
}

describe('tables', () => {
  it('have rows of cells, a header row, and columns with their shares of the width', () => {
    const { table } = withTable();
    const json = table();
    expect(json.type).toBe('table');
    expect(json.rows).toHaveLength(2);
    expect(json.rows[0]?.cells).toHaveLength(2);
    expect(json.columns.map((c) => c.width)).toEqual([1, 1]);
    expect(json.header).toEqual({ row: true, column: false });
  });

  it('keep cell text in each language, and keep it when rows and columns change', () => {
    const { course, address, table } = withTable();
    const first = table().rows[0]?.cells[0]?.id ?? '';
    course.setCellText(address, first, 'en', words('Who to call'));
    course.setCellText(address, first, 'ar', words('بمن تتصل'));
    course.resizeTable(address, 3, 3);
    expect(table().rows).toHaveLength(3);
    expect(table().columns).toHaveLength(3);
    expect(table().rows[0]?.cells[0]?.content.ar).toEqual(words('بمن تتصل'));
    course.resizeTable(address, 1, 1);
    expect(table().rows[0]?.cells).toHaveLength(1);
    expect(table().rows[0]?.cells[0]?.content.en).toEqual(words('Who to call'));
  });

  it('give each cell a row of the translation table, and import back into the cell', () => {
    const { course, address, table, doc } = withTable();
    const cell = table().rows[1]?.cells[1]?.id ?? '';
    course.setCellText(address, cell, 'en', words('IT support'));
    const row = translationRows(toCourseJson(doc)).find((r) => r.cellId === cell);
    expect(row).toMatchObject({ field: 'text', cellRow: 1, cellColumn: 1 });
    if (!row) throw new Error('row');
    applyTranslationImport(course, [
      {
        row,
        language: 'ar',
        before: '',
        after: 'الدعم التقني',
        value: words('الدعم التقني'),
        loosesFontOrSize: false,
        textChanged: true,
        formatting: [],
      },
    ]);
    expect(table().rows[1]?.cells[1]?.content.ar).toEqual(words('الدعم التقني'));
  });

  it('are found and replaced in, and their missing Arabic blocks publishing', () => {
    const { course, address, table, doc } = withTable();
    const cell = table().rows[1]?.cells[0]?.id ?? '';
    course.setCellText(address, cell, 'en', words('Call the helpdesk'));
    const issues = checkCourse(toCourseJson(doc));
    expect(
      issues.find((i) => i.code === 'missingInOneLanguage' && i.cellId === cell),
    ).toMatchObject({ severity: 'error', language: 'ar' });
    const current = toCourseJson(doc, { resolveDetails: false });
    const matches = findInCourse(current, 'helpdesk', { languages: ['en'] });
    expect(matches).toHaveLength(1);
    expect(matches[0]?.cellId).toBe(cell);
    replaceMatches(course, current, matches, 'service desk');
    expect(table().rows[1]?.cells[0]?.content.en).toEqual(words('Call the service desk'));
  });
});
