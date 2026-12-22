import { BUILT_IN_VARIABLES, type Course, type RichText } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { CourseDoc } from './course-doc';
import { toCourseJson } from './export';
import { addLanguage } from './language-buttons';
import { buildSampleCourse } from './sample';
import {
  applyTranslationImport,
  cellText,
  type ImportContext,
  type ImportPlan,
  LINK_COLOUR,
  planTranslationImport,
  richTextCell,
  type SheetCell,
  type SheetTable,
  type TranslationRow,
  tableLanguages,
  translationRows,
  translationTable,
  VARIABLE_COLOUR,
} from './translation-table';
import { createUndoManager } from './undo';

const LABELS = {
  sheet: 'Translations',
  where: 'Where',
  language: { en: 'English', ar: 'Arabic' },
  key: 'Key',
  exported: 'Exported',
  links: 'Links',
  describe: (row: TranslationRow) => `${row.field} ${row.slideIndex ?? ''}`.trim(),
};

function contextFor(course: Course): ImportContext {
  const name = (id: string) =>
    id === BUILT_IN_VARIABLES.score
      ? 'Score'
      : (course.variables.find((v) => v.id === id)?.name ?? '?');
  return {
    labels: LABELS,
    fonts: course.settings.fonts,
    variableName: name,
    variableId: (wanted) =>
      wanted === 'Score'
        ? BUILT_IN_VARIABLES.score
        : course.variables.find((v) => v.name === wanted)?.id,
  };
}

function sample() {
  const doc = new Y.Doc();
  buildSampleCourse(doc);
  const course = new CourseDoc(doc);
  const json = () => toCourseJson(doc);
  return { doc, course, json };
}

function exported(course: Course): SheetTable {
  return translationTable(translationRows(course), contextFor(course));
}

const ENGLISH = 1;
const ARABIC = 2;

/** The row of the sheet whose key starts with `key`. */
function sheetRow(table: SheetTable, key: string): SheetCell[] {
  const row = table.rows.find((cells) => cellText(cells[3] ?? []).startsWith(key));
  if (!row) throw new Error(`no row ${key}`);
  return row;
}

function plan(course: Course, table: SheetTable): ImportPlan {
  const result = planTranslationImport(course, table, contextFor(course));
  if (typeof result === 'string') throw new Error(result);
  return result;
}

const paragraph = (text: string): RichText => [
  { type: 'paragraph', content: [{ type: 'text', text }] },
];

describe('translationRows', () => {
  it('lists every text a learner sees, in course order, and leaves out empty boxes', () => {
    const { json } = sample();
    const rows = translationRows(json());
    expect(rows[0]).toMatchObject({ key: 'courseTitle', rich: false });
    expect(rows[0]?.value.en).toBe('Phishing basics (sample)');
    const fields = rows.map((row) => row.field);
    expect(fields.filter((f) => f === 'slideTitle')).toHaveLength(5);
    expect(fields.filter((f) => f === 'choice')).toHaveLength(4);
    // The sample's panels are decorative shapes with no text: not listed.
    expect(rows.some((row) => row.rich && row.objectName === 'Panel')).toBe(false);
    const body = rows.find((row) => row.rich && row.objectName === 'Body');
    expect(body?.key).toMatch(/^text:/);
    // Slide by slide.
    const slides = rows.map((row) => row.slideIndex ?? -1);
    expect(slides).toEqual([...slides].sort((a, b) => a - b));
  });
});

describe('cells', () => {
  it('writes formatting as runs, variables as {Name} in purple, lists and lines', () => {
    const rich: RichText = [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Your ' },
          { type: 'text', text: 'score', marks: { bold: true, color: '#c00000', size: 40 } },
          { type: 'text', text: ': ' },
          { type: 'variable', variableId: BUILT_IN_VARIABLES.score, format: 'percent' },
          { type: 'lineBreak' },
          { type: 'text', text: 'Well done' },
        ],
      },
      {
        type: 'bulletList',
        items: [
          [paragraph('One')[0] as never],
          [
            paragraph('Two')[0] as never,
            { type: 'orderedList', items: [[paragraph('Inner')[0] as never]] },
          ],
        ],
      },
    ];
    const cell = richTextCell(
      rich,
      { size: 24, color: '#1E293B' },
      {
        font: 'Raleway',
        variableName: () => 'Score',
      },
    );
    // A single line break inside the paragraph, a blank line before the list.
    expect(cellText(cell)).toBe('Your score: {Score}\nWell done\n\n• One\n• Two\n  1. Inner');
    expect(cell[0]).toEqual({ text: 'Your ', font: 'Raleway', size: 18 });
    expect(cell[1]).toEqual({
      text: 'score',
      bold: true,
      color: '#C00000',
      font: 'Raleway',
      size: 30,
    });
    expect(cell.find((run) => run.text === '{Score}')?.color).toBe(VARIABLE_COLOUR);
  });

  it('exports a sheet with the hidden key and fingerprint columns, Arabic right to left', () => {
    const { json } = sample();
    const table = exported(json());
    expect(table.columns.map((c) => c.header)).toEqual([
      'Where',
      'English',
      'Arabic',
      'Key',
      'Exported',
      'Links',
    ]);
    expect(table.columns[ARABIC]?.rightToLeft).toBe(true);
    expect(table.columns.slice(3).every((c) => c.hidden)).toBe(true);
    const title = sheetRow(table, 'courseTitle');
    expect(cellText(title[ARABIC] ?? [])).toBe('أساسيات التصيّد الاحتيالي (نسخة تجريبية)');
    expect(title[ARABIC]?.[0]?.font).toBe('Tajawal');
    expect(cellText(title[4] ?? [])).toMatch(/^v2 [0-9a-f]{8} [0-9a-f]{8}$/);
  });
});

describe('links (Phase 5)', () => {
  /** The sample with a link in the first text box: an English page and an Arabic one. */
  function linked() {
    const { course, json } = sample();
    const row = translationRows(json()).find((r) => r.rich && r.field === 'text');
    if (!row?.slideId || !row.layerId || !row.objectId) throw new Error('text row');
    const address = { slideId: row.slideId, layerId: row.layerId, objectId: row.objectId };
    const text = (before: string, words: string, href: string): RichText => [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: before },
          { type: 'text', text: words, marks: { link: { href } } },
        ],
      },
    ];
    course.setRichText(address, 'en', text('Read ', 'the policy', 'https://example.com/en'));
    course.setRichText(address, 'ar', text('اقرأ ', 'السياسة', 'https://example.com/ar'));
    return { course, json, key: row.key };
  }

  it('writes linked words in Excel’s link blue, underlined, with the addresses in a hidden column', () => {
    const { json, key } = linked();
    const table = exported(json());
    const cells = sheetRow(table, key);
    const words = cells[ENGLISH]?.find((run) => run.text === 'the policy');
    expect(words).toMatchObject({ color: LINK_COLOUR, underline: true });
    expect(JSON.parse(cellText(cells[5] ?? []))).toEqual({
      en: ['https://example.com/en'],
      ar: ['https://example.com/ar'],
    });
    // Rows without links leave the column empty.
    expect(cellText(sheetRow(table, 'courseTitle')[5] ?? [])).toBe('');
    expect(plan(json(), table).changes).toEqual([]);
  });

  it('keeps the link on words the translator changed, and takes an address changed in the column', () => {
    const { json, key } = linked();
    const table = exported(json());
    const cells = sheetRow(table, key);
    cells[ARABIC] = [
      { text: 'اقرأ ' },
      { text: 'سياسة الشركة', color: LINK_COLOUR, underline: true },
    ];
    cells[5] = [
      { text: JSON.stringify({ en: ['https://example.com/new'], ar: ['https://example.com/ar'] }) },
    ];
    const changes = plan(json(), table).changes;
    const arabic = changes.find((c) => c.language === 'ar');
    expect(arabic?.value).toEqual([
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'اقرأ ' },
          {
            type: 'text',
            text: 'سياسة الشركة',
            marks: { link: { href: 'https://example.com/ar' } },
          },
        ],
      },
    ]);
    const english = changes.find((c) => c.language === 'en');
    expect(english?.value).toMatchObject([
      {
        content: [
          { text: 'Read ' },
          { text: 'the policy', marks: { link: { href: 'https://example.com/new' } } },
        ],
      },
    ]);
  });

  it('makes blue words with no address left plain text, and reads files from before links', () => {
    const { json, key } = linked();
    const table = exported(json());
    const cells = sheetRow(table, key);
    cells[ARABIC] = [
      { text: 'السياسة', color: LINK_COLOUR, underline: true },
      { text: ' و' },
      { text: 'الدليل', color: LINK_COLOUR, underline: true },
    ];
    const value = plan(json(), table).changes.find((c) => c.language === 'ar')?.value as RichText;
    expect(value).toEqual([
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'السياسة', marks: { link: { href: 'https://example.com/ar' } } },
          { type: 'text', text: ' والدليل' },
        ],
      },
    ]);

    // A sheet exported before links has no Links column: the course's addresses stand.
    const old = exported(json());
    const at = old.columns.findIndex((c) => c.header === 'Links');
    old.columns.splice(at, 1);
    for (const row of old.rows) row.splice(at, 1);
    expect(plan(json(), old).changes).toEqual([]);
  });
});

describe('planTranslationImport', () => {
  it('finds nothing to change in the file as exported, even after Excel adds black and fonts', () => {
    const { json } = sample();
    const table = exported(json());
    // Excel gives every run a colour and font when it saves.
    for (const cells of table.rows) {
      for (const run of cells.flat()) {
        run.color ??= '#000000';
        run.font ??= 'Calibri';
      }
    }
    expect(plan(json(), table)).toEqual({
      changes: [],
      conflicts: [],
      dialectCells: [],
      variableMismatches: [],
      gone: [],
    });
  });

  it('brings in changed text with bold, italic, underline and colour; drops font and size', () => {
    const { course, json } = sample();
    const table = exported(json());
    const body = sheetRow(table, 'text:');
    const style = translationRows(json()).find((r) => r.key === cellText(body[3] ?? []));
    if (!style?.rich) throw new Error('rich row');
    body[ARABIC] = [
      { text: 'نص ', font: 'Arial', size: 9, color: style.style.color },
      { text: 'مهم', bold: true, underline: true, color: '#FF0000', size: 30 },
      { text: ' جداً', italic: true, color: '#000000' },
    ];
    const result = plan(json(), table);
    expect(result.changes).toHaveLength(1);
    const [change] = result.changes;
    expect(change).toMatchObject({ language: 'ar', after: 'نص مهم جداً' });
    expect(change?.value).toMatchObject([
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'نص ' },
          { type: 'text', text: 'مهم', marks: { bold: true, underline: true, color: '#FF0000' } },
          { type: 'text', text: ' جداً', marks: { italic: true } },
        ],
      },
    ]);

    // One undo step makes the change and takes it back.
    const undo = createUndoManager(course.doc, { captureTimeoutMs: 0 });
    applyTranslationImport(course, result.changes);
    const after = translationRows(json()).find((r) => r.key === change?.row.key);
    expect(after?.rich && after.value.ar).toEqual(change?.value);
    undo.undo();
    const back = translationRows(json()).find((r) => r.key === change?.row.key);
    expect(back?.value).toEqual(change?.row.value);
  });

  it('imports plain fields as text, one line', () => {
    const { course, json } = sample();
    const table = exported(json());
    sheetRow(table, 'courseTitle')[ENGLISH] = [{ text: 'Phishing\nbasics', bold: true }];
    const choice = sheetRow(table, 'choice:');
    choice[ARABIC] = [{ text: 'احذف الرسالة' }];
    const result = plan(json(), table);
    expect(result.changes.map((c) => [c.row.field, c.language, c.value])).toEqual([
      ['courseTitle', 'en', 'Phishing basics'],
      ['choice', 'ar', 'احذف الرسالة'],
    ]);
    applyTranslationImport(course, result.changes);
    expect(json().title.en).toBe('Phishing basics');
  });

  it('leaves a cell changed in the course since the export, and imports the other language', () => {
    const { course, json } = sample();
    const table = exported(json());
    const choice = sheetRow(table, 'choice:');
    const key = cellText(choice[3] ?? []);
    const [, slideId, choiceId] = key.split(':') as [string, string, string];
    course.setChoiceText(slideId, choiceId, 'en', 'Author’s newer English');
    choice[ENGLISH] = [{ text: 'Translator’s English' }];
    choice[ARABIC] = [{ text: 'عربي جديد' }];
    const result = plan(json(), table);
    expect(result.conflicts.map((c) => c.language)).toEqual(['en']);
    expect(result.changes.map((c) => [c.language, c.value])).toEqual([['ar', 'عربي جديد']]);
  });

  it('refuses a row whose variables differ between the languages, and keeps a variable’s format', () => {
    const { json } = sample();
    const table = exported(json());
    const score = table.rows.find((cells) => cellText(cells[ENGLISH] ?? []).includes('{Score}'));
    if (!score) throw new Error('the sample shows the score');
    score[ARABIC] = [{ text: 'النتيجة: {Scor}' }];
    expect(plan(json(), table).variableMismatches).toHaveLength(1);

    score[ARABIC] = [{ text: 'النتيجة: ' }, { text: '{Score}', color: VARIABLE_COLOUR }];
    const [change] = plan(json(), table).changes;
    expect(change?.value).toEqual([
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'النتيجة: ' },
          { type: 'variable', variableId: BUILT_IN_VARIABLES.score, format: 'percent' },
        ],
      },
    ]);
  });

  it('reads lists back, nested by two spaces, and keeps paragraph alignment and direction', () => {
    const { course, json } = sample();
    const rows = translationRows(json());
    const body = rows.find((row) => row.rich && row.objectName === 'Body');
    if (!body?.rich || !body.layerId || !body.objectId || !body.slideId) throw new Error('body');
    course.setRichText(
      { slideId: body.slideId, layerId: body.layerId, objectId: body.objectId },
      'en',
      [
        {
          type: 'paragraph',
          align: 'center',
          dir: 'ltr',
          content: [{ type: 'text', text: 'Signs:' }],
        },
      ],
    );
    const table = exported(json());
    const cells = sheetRow(table, body.key);
    cells[ENGLISH] = [
      { text: 'Warning signs:\n• Urgency\n  1. Deadlines\n  2. Threats\n• Odd links' },
    ];
    const [change] = plan(json(), table).changes;
    expect(change?.value).toEqual([
      {
        type: 'paragraph',
        align: 'center',
        dir: 'ltr',
        content: [{ type: 'text', text: 'Warning signs:' }],
      },
      {
        type: 'bulletList',
        items: [
          [
            { type: 'paragraph', content: [{ type: 'text', text: 'Urgency' }] },
            {
              type: 'orderedList',
              items: [
                [{ type: 'paragraph', content: [{ type: 'text', text: 'Deadlines' }] }],
                [{ type: 'paragraph', content: [{ type: 'text', text: 'Threats' }] }],
              ],
            },
          ],
          [{ type: 'paragraph', content: [{ type: 'text', text: 'Odd links' }] }],
        ],
      },
    ]);
  });

  it('keeps a heading and its text in one paragraph: Alt+Enter once is a line, twice a paragraph', () => {
    const { course, json } = sample();
    const body = translationRows(json()).find((row) => row.rich && row.objectName === 'Body');
    if (!body?.rich || !body.layerId || !body.objectId || !body.slideId) throw new Error('body');
    const address = { slideId: body.slideId, layerId: body.layerId, objectId: body.objectId };
    course.setRichText(address, 'en', [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Urgency', marks: { bold: true } },
          { type: 'lineBreak' },
          { type: 'text', text: 'Attackers rush you.' },
        ],
      },
      { type: 'paragraph', content: [{ type: 'text', text: 'Stop and check.' }] },
    ]);
    const table = exported(json());
    const cells = sheetRow(table, body.key);
    expect(cellText(cells[ENGLISH] ?? [])).toBe('Urgency\nAttackers rush you.\n\nStop and check.');
    // Unchanged, it comes back as it went out.
    expect(plan(json(), table).changes).toEqual([]);

    // A translator rewrites the text and adds a paragraph after an empty one.
    cells[ENGLISH] = [
      { text: 'Urgency', bold: true },
      { text: '\nAttackers hurry you.\n\nStop and check.\n\n\n\nThen report it.' },
    ];
    const [change] = plan(json(), table).changes;
    expect(change?.value).toEqual([
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Urgency', marks: { bold: true } },
          { type: 'lineBreak' },
          { type: 'text', text: 'Attackers hurry you.' },
        ],
      },
      { type: 'paragraph', content: [{ type: 'text', text: 'Stop and check.' }] },
      { type: 'paragraph', content: [] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Then report it.' }] },
    ]);
  });

  it('reads a file exported before format 2 with the old rule: every line a paragraph', () => {
    const { json } = sample();
    const old = translationTable(translationRows(json()), contextFor(json()), 1);
    // Its fingerprints have no version.
    expect(cellText(sheetRow(old, 'courseTitle')[4] ?? [])).toMatch(/^[0-9a-f]{8} [0-9a-f]{8}$/);
    // As exported, nothing has changed, although format 2 would lay the cells out differently.
    expect(plan(json(), old).changes).toEqual([]);

    const body = translationRows(json()).find((row) => row.rich && row.objectName === 'Body');
    const cells = sheetRow(old, body?.key ?? '');
    cells[ENGLISH] = [{ text: 'First line\nSecond line' }];
    const [change] = plan(json(), old).changes;
    expect(change?.value).toEqual([
      { type: 'paragraph', content: [{ type: 'text', text: 'First line' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Second line' }] },
    ]);
  });

  it('says what formatting changed: formatting only, and text with formatting, both languages', () => {
    const { json } = sample();
    const table = exported(json());
    const rows = translationRows(json());
    const body = rows.find((row) => row.rich && row.objectName === 'Body');
    const why = rows.find(
      (row) => row.rich && row.layerName === 'Why it matters' && row.objectName === 'Text',
    );
    if (!body?.rich || !why?.rich) throw new Error('sample rows');

    // Body: the same words, with only the formatting changed.
    const bodyCells = sheetRow(table, body.key);
    for (const [column, mark] of [
      [ENGLISH, { bold: true }],
      [ARABIC, { italic: true, color: '#C00000' }],
    ] as const) {
      const text = cellText(bodyCells[column] ?? []);
      const cut = text.indexOf(' ');
      bodyCells[column] = [{ text: text.slice(0, cut), ...mark }, { text: text.slice(cut) }];
    }
    // "Why it matters": new words, and underlined.
    const whyCells = sheetRow(table, why.key);
    whyCells[ENGLISH] = [{ text: 'A new sentence.', underline: true }];
    whyCells[ARABIC] = [{ text: 'جملة جديدة.', underline: true }];

    const changes = plan(json(), table).changes;
    const about = (key: string, language: string) =>
      changes.find((c) => c.row.key === key && c.language === language);
    expect(about(body.key, 'en')).toMatchObject({
      textChanged: false,
      formatting: [{ mark: 'bold', change: 'added' }],
    });
    expect(about(body.key, 'ar')).toMatchObject({
      textChanged: false,
      formatting: [
        { mark: 'italic', change: 'added' },
        { mark: 'color', change: 'changed' },
      ],
    });
    for (const language of ['en', 'ar']) {
      expect(about(why.key, language)).toMatchObject({
        textChanged: true,
        formatting: [{ mark: 'underline', change: 'added' }],
      });
    }
  });

  it('says which changed texts lose a font or size set on part of them', () => {
    const { course, json } = sample();
    const body = translationRows(json()).find((row) => row.rich && row.objectName === 'Body');
    if (!body?.rich || !body.layerId || !body.objectId || !body.slideId) throw new Error('body');
    const address = { slideId: body.slideId, layerId: body.layerId, objectId: body.objectId };
    course.setRichText(address, 'en', [
      { type: 'paragraph', content: [{ type: 'text', text: 'Big', marks: { size: 60 } }] },
    ]);
    const table = exported(json());
    sheetRow(table, body.key)[ENGLISH] = [{ text: 'Bigger' }];
    expect(plan(json(), table).changes[0]?.loosesFontOrSize).toBe(true);
  });

  it('lists rows that are gone, ignores repeated rows, and refuses a sheet without keys', () => {
    const { json } = sample();
    const table = exported(json());
    const title = sheetRow(table, 'courseTitle');
    table.rows.push([[], [{ text: 'Old' }], [], [{ text: 'text:gone:gone:gone' }], []]);
    table.rows.push([title[0] ?? [], [{ text: 'Repeated' }], ...title.slice(2)]);
    const result = plan(json(), table);
    expect(result.gone).toEqual(['text:gone:gone:gone']);
    expect(result.changes).toHaveLength(0);

    const withoutKeys = { ...table, columns: table.columns.slice(0, 3) };
    expect(planTranslationImport(json(), withoutKeys, contextFor(json()))).toBe('notExported');
  });

  it('compares with the course when the sheet has no fingerprints', () => {
    const { json } = sample();
    const table = exported(json());
    table.columns = table.columns.slice(0, 4);
    for (const cells of table.rows) cells.pop();
    sheetRow(table, 'courseTitle')[ENGLISH] = [{ text: 'New title' }];
    expect(plan(json(), table).changes.map((c) => c.after)).toEqual(['New title']);
  });
});

describe('dialects in the Excel file (before 0.8.8)', () => {
  /** The sample with an Emirati dialect: its own title on slide 1 and words in one box. */
  function withDialect() {
    const made = sample();
    made.course.addVariant({ parent: 'ar', tag: 'ar-AE', name: 'Emirati', fileWord: 'EMI' });
    const slide = made.json().slides[0];
    if (!slide) throw new Error('no slide');
    made.course.setSlideTitle(slide.id, 'ar-ae', 'هلا والله');
    const box = slide.base.objects.find((object) => object.type === 'text');
    if (!box) throw new Error('no text box');
    const address = { slideId: slide.id, layerId: slide.base.id, objectId: box.id };
    made.course.setRichText(address, 'ar-ae', paragraph('كلام إماراتي'));
    return { ...made, slide, box, address };
  }
  const dialectContext = (course: Course): ImportContext => ({
    ...contextFor(course),
    variants: tableLanguages(course),
  });
  const exportWith = (course: Course) =>
    translationTable(translationRows(course), dialectContext(course));
  const planWith = (course: Course, table: SheetTable) => {
    const result = planTranslationImport(course, table, dialectContext(course));
    if (typeof result === 'string') throw new Error(result);
    return result;
  };
  const at = (table: SheetTable, header: string) =>
    table.columns.findIndex((column) => column.header === header);
  const rowOf = (table: SheetTable, key: string) => {
    const found = table.rows.find((cells) => cellText(cells[at(table, 'Key')] ?? []) === key);
    if (!found) throw new Error(`no row ${key}`);
    return found;
  };

  it('gives each dialect a column after Arabic, right to left, with only its own words', () => {
    const { json, slide, box } = withDialect();
    const table = exportWith(json());
    expect(table.columns.map((column) => column.header)).toEqual([
      'Where',
      'English',
      'Arabic',
      'Emirati (ar-AE)',
      'Key',
      'Exported',
      'Links',
    ]);
    expect(table.columns[3]).toMatchObject({ rightToLeft: true, width: 60 });
    const emirati = at(table, 'Emirati (ar-AE)');
    expect(cellText(rowOf(table, `slideTitle:${slide.id}`)[emirati] ?? [])).toBe('هلا والله');
    expect(
      cellText(rowOf(table, `text:${slide.id}:${slide.base.id}:${box.id}`)[emirati] ?? []),
    ).toBe('كلام إماراتي');
    // Where it has none, the cell is empty: it follows Arabic.
    expect(rowOf(table, 'courseTitle')[emirati]).toEqual([]);
    // Its fingerprint is named, after the two languages'.
    const exported = cellText(rowOf(table, 'courseTitle')[at(table, 'Exported')] ?? []);
    expect(exported).toMatch(/^v2 [0-9a-f]{8} [0-9a-f]{8} ar-ae=[0-9a-f]{8}$/);
    // The file as exported changes nothing.
    expect(planWith(json(), table).changes).toEqual([]);
  });

  it('a course without dialects exports exactly as before', () => {
    const { json } = sample();
    expect(exportWith(json())).toEqual(exported(json()));
  });

  it('imports a dialect’s own words; an emptied cell, or Arabic’s words, follow Arabic again', () => {
    const { course, json, slide, box } = withDialect();
    const table = exportWith(json());
    const emirati = at(table, 'Emirati (ar-AE)');
    const courseTitle = rowOf(table, 'courseTitle');
    courseTitle[emirati] = [{ text: 'دورة إماراتية' }];
    // Emptied: slide 1's title follows Arabic again.
    rowOf(table, `slideTitle:${slide.id}`)[emirati] = [];
    // The box: bold words of its own.
    rowOf(table, `text:${slide.id}:${slide.base.id}:${box.id}`)[emirati] = [
      { text: 'كلام ', bold: true },
      { text: 'جديد' },
    ];
    // Slide 2's title: Arabic's words copied in, so it still follows Arabic.
    const second = json().slides[1];
    if (!second) throw new Error('no second slide');
    rowOf(table, `slideTitle:${second.id}`)[emirati] = [{ text: second.title.ar }];

    const result = planWith(json(), table);
    expect(result.changes.map((change) => [change.row.key, change.language])).toEqual([
      ['courseTitle', 'ar-ae'],
      [`slideTitle:${slide.id}`, 'ar-ae'],
      [`text:${slide.id}:${slide.base.id}:${box.id}`, 'ar-ae'],
    ]);
    expect(result.changes.every((change) => change.parent === 'ar')).toBe(true);
    applyTranslationImport(course, result.changes);
    const after = json();
    const own = (values: object) => (values as Record<string, unknown>)['ar-ae'];
    expect(own(after.title)).toBe('دورة إماراتية');
    expect(own(after.slides[0]?.title ?? {})).toBeUndefined();
    expect(own(after.slides[1]?.title ?? {})).toBeUndefined();
    const content = after.slides[0]?.base.objects.find((object) => object.id === box.id);
    expect(content && 'content' in content && own(content.content)).toEqual([
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'كلام ', marks: { bold: true } },
          { type: 'text', text: 'جديد' },
        ],
      },
    ]);
    // English and Arabic are as they were.
    expect(after.title.ar).toBe(json().title.ar);
  });

  it('leaves a dialect’s words changed in the course since the export, and a table cell’s', () => {
    const { course, json, slide } = withDialect();
    // A table whose cell has words: in a dialect it takes Arabic's (ADR 0053).
    const tableId = course.addObject(slide.id, slide.base.id, {
      type: 'table',
      name: 'Contacts',
      rect: { x: 100, y: 400, width: 600, height: 200 },
      rows: 1,
      columns: 1,
    });
    const address = { slideId: slide.id, layerId: slide.base.id, objectId: tableId };
    const cellOf = () => {
      const object = json().slides[0]?.base.objects.find((o) => o.id === tableId);
      return object?.type === 'table' ? (object.rows[0]?.cells[0]?.id ?? '') : '';
    };
    course.setCellText(address, cellOf(), 'en', paragraph('Helpdesk'));
    course.setCellText(address, cellOf(), 'ar', paragraph('الدعم'));
    const table = exportWith(json());
    const emirati = at(table, 'Emirati (ar-AE)');
    const cellKey = `cell:${slide.id}:${slide.base.id}:${tableId}:${cellOf()}`;
    expect(rowOf(table, cellKey)[emirati]).toEqual([]);
    rowOf(table, cellKey)[emirati] = [{ text: 'الدعم الفني' }];
    // Changed in the file, and in the course since the export.
    rowOf(table, `slideTitle:${slide.id}`)[emirati] = [{ text: 'من الملف' }];
    course.setSlideTitle(slide.id, 'ar-ae', 'من الدورة');
    const result = planWith(json(), table);
    expect(result.changes).toEqual([]);
    expect(result.conflicts.map((c) => [c.row.key, c.language])).toEqual([
      [`slideTitle:${slide.id}`, 'ar-ae'],
    ]);
    expect(result.dialectCells.map((c) => [c.row.key, c.language])).toEqual([[cellKey, 'ar-ae']]);
  });

  it('reads a file without the dialect’s column, as from before dialects, as before', () => {
    const { json } = withDialect();
    const before = exported(json());
    const emirati = 'Emirati (ar-AE)';
    expect(before.columns.some((column) => column.header === emirati)).toBe(false);
    rowOf(before, 'courseTitle')[ARABIC] = [{ text: 'عنوان جديد' }];
    const result = planWith(json(), before);
    expect(result.changes.map((change) => [change.row.key, change.language])).toEqual([
      ['courseTitle', 'ar'],
    ]);
  });

  it('finds the column by the dialect’s name or code too, in a sheet made by hand', () => {
    const { json } = withDialect();
    const table = exportWith(json());
    const emirati = at(table, 'Emirati (ar-AE)');
    const renamed = table.columns[emirati];
    if (renamed) renamed.header = 'ar-AE';
    rowOf(table, 'courseTitle')[emirati] = [{ text: 'دورة إماراتية' }];
    expect(planWith(json(), table).changes.map((change) => change.language)).toEqual(['ar-ae']);
  });
});

describe('added languages in the Excel file (ADR 0053)', () => {
  /** The sample with Urdu: its own title on slide 1, and a table with a cell in each language. */
  function withUrdu() {
    const made = sample();
    addLanguage(made.course, {
      tag: 'ur',
      name: 'Urdu',
      direction: 'rtl',
      digits: 'arabext',
      fileWord: 'URD',
      labels: 'en',
    });
    const slide = made.json().slides[0];
    if (!slide) throw new Error('no slide');
    made.course.setSlideTitle(slide.id, 'ur', 'پاس ورڈ');
    const tableId = made.course.addObject(slide.id, slide.base.id, {
      type: 'table',
      name: 'Contacts',
      rect: { x: 100, y: 400, width: 600, height: 200 },
      rows: 1,
      columns: 1,
    });
    const address = { slideId: slide.id, layerId: slide.base.id, objectId: tableId };
    const object = made.json().slides[0]?.base.objects.find((o) => o.id === tableId);
    const cellId = object?.type === 'table' ? (object.rows[0]?.cells[0]?.id ?? '') : '';
    made.course.setCellText(address, cellId, 'en', paragraph('Helpdesk'));
    made.course.setCellText(address, cellId, 'ar', paragraph('الدعم'));
    const cellKey = `cell:${slide.id}:${slide.base.id}:${tableId}:${cellId}`;
    return { ...made, slide, address, cellId, cellKey };
  }
  const context = (course: Course): ImportContext => ({
    ...contextFor(course),
    variants: tableLanguages(course),
  });
  const exportWith = (course: Course) => translationTable(translationRows(course), context(course));
  const planWith = (course: Course, table: SheetTable) => {
    const result = planTranslationImport(course, table, context(course));
    if (typeof result === 'string') throw new Error(result);
    return result;
  };
  const at = (table: SheetTable, header: string) =>
    table.columns.findIndex((column) => column.header === header);
  const rowOf = (table: SheetTable, key: string) => {
    const found = table.rows.find((cells) => cellText(cells[at(table, 'Key')] ?? []) === key);
    if (!found) throw new Error(`no row ${key}`);
    return found;
  };

  it('gives an added language a column after Arabic, in its direction, with only its words', () => {
    const { json, slide, cellKey } = withUrdu();
    const table = exportWith(json());
    expect(table.columns.map((column) => column.header).slice(0, 5)).toEqual([
      'Where',
      'English',
      'Arabic',
      'Urdu (ur)',
      'Key',
    ]);
    expect(table.columns[3]).toMatchObject({ rightToLeft: true });
    const urdu = at(table, 'Urdu (ur)');
    expect(cellText(rowOf(table, `slideTitle:${slide.id}`)[urdu] ?? [])).toBe('پاس ورڈ');
    // None of its own: empty, never Arabic's words.
    expect(rowOf(table, 'courseTitle')[urdu]).toEqual([]);
    expect(rowOf(table, cellKey)[urdu]).toEqual([]);
    expect(planWith(json(), table).changes).toEqual([]);
  });

  it('imports an added language’s words, table cells too; an emptied cell takes them away', () => {
    const { course, json, slide, cellKey, address, cellId } = withUrdu();
    const table = exportWith(json());
    const urdu = at(table, 'Urdu (ur)');
    rowOf(table, cellKey)[urdu] = [{ text: 'ہیلپ ڈیسک' }];
    rowOf(table, 'courseTitle')[urdu] = [{ text: 'پاس ورڈ کی بنیادی باتیں' }];
    // Arabic's words typed in Urdu's column are Urdu's own: they don't "follow" anything.
    rowOf(table, `slideTitle:${slide.id}`)[urdu] = [];
    const result = planWith(json(), table);
    expect(result.dialectCells).toEqual([]);
    expect(result.changes.map((change) => [change.row.key, change.language])).toEqual([
      ['courseTitle', 'ur'],
      [`slideTitle:${slide.id}`, 'ur'],
      [cellKey, 'ur'],
    ]);
    applyTranslationImport(course, result.changes);
    const after = json();
    expect((after.title as unknown as Record<string, string>).ur).toBe('پاس ورڈ کی بنیادی باتیں');
    const slideTitle = (after.slides[0]?.title ?? {}) as unknown as Record<
      string,
      string | undefined
    >;
    expect(slideTitle.ur ?? '').toBe('');
    const table2 = after.slides[0]?.base.objects.find((o) => o.id === address.objectId);
    const cell = table2?.type === 'table' ? table2.rows[0]?.cells[0] : undefined;
    expect(cell?.id).toBe(cellId);
    expect(
      JSON.stringify((cell?.content as unknown as Record<string, RichText> | undefined)?.ur),
    ).toContain('ہیلپ ڈیسک');
  });
});
