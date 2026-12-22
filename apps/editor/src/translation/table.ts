import { BUILT_IN_VARIABLES, type Course, LANGUAGES } from '@haoua/course-format';
import {
  type Detail,
  type ImportContext,
  type TableLabels,
  type TranslationRow,
  tableLanguages,
} from '@haoua/schema';
import { variableLabel } from '../editor/variables';
import { t } from '../i18n';
import { LANGUAGE_NAMES } from './gaps';

/** Where a row's text is, as the table and the Excel file say it: "Slide 2 · Body". */
export function describeRow(row: TranslationRow): string {
  const slide = (row.slideIndex ?? 0) + 1;
  const object = row.objectName ?? '';
  switch (row.field) {
    case 'courseTitle':
      return t('translations.courseTitle');
    case 'slideTitle':
      return t('translations.slideTitle', { slide });
    case 'altText':
      return t('translations.altText', { slide, object });
    case 'choice':
      return t('translations.choice', {
        slide,
        letter: String.fromCharCode(65 + (row.choiceIndex ?? 0)),
      });
    default:
      if (row.cellId) {
        return t('translations.cell', {
          slide,
          object,
          row: (row.cellRow ?? 0) + 1,
          column: (row.cellColumn ?? 0) + 1,
        });
      }
      return row.layerName
        ? t('translations.textOnLayer', { slide, object, layer: row.layerName })
        : t('translations.text', { slide, object });
  }
}

const LABELS: TableLabels = {
  get sheet() {
    return t('translations.sheet');
  },
  get where() {
    return t('translations.where');
  },
  get language() {
    return Object.fromEntries(
      LANGUAGES.map((language) => [language, t(LANGUAGE_NAMES[language])]),
    ) as TableLabels['language'];
  },
  get key() {
    return t('translations.keyColumn');
  },
  get exported() {
    return t('translations.exportedColumn');
  },
  get links() {
    return t('translations.linksColumn');
  },
  describe: describeRow,
  // Dialects (before 0.8.8) and added languages (ADR 0053): "Emirati (ar-AE)", "Urdu (ur)", a
  // column each after Arabic.
  dialect: (variant) => t('translations.dialectColumn', { name: variant.name, tag: variant.tag }),
};

/**
 * What the table needs from the course: its fonts, its dialects, and variables and company
 * details by ID and by `{Name}`.
 */
export function tableContext(course: Course, details: readonly Detail[] = []): ImportContext {
  const builtIns = Object.values(BUILT_IN_VARIABLES);
  return {
    labels: LABELS,
    fonts: course.settings.fonts,
    variants: tableLanguages(course),
    variableName: (id) => variableLabel(course, id, details),
    variableId: (name) =>
      [...builtIns, ...course.variables.map((v) => v.id), ...details.map((d) => d.id)].find(
        (id) => variableLabel(course, id, details) === name,
      ),
  };
}
