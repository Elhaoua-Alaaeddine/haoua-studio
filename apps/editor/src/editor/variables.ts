import { BUILT_IN_VARIABLES, type Course } from '@haoua/course-format';
import type { Detail } from '@haoua/schema';
import { t } from '../i18n';

/** How a variable or company detail is named in the editor: the author's name, or the built-in's. */
export function variableLabel(
  course: Course,
  variableId: string,
  details: readonly Detail[] = [],
): string {
  switch (variableId) {
    case BUILT_IN_VARIABLES.score:
      return t('variables.score');
    case BUILT_IN_VARIABLES.language:
      return t('variables.language');
    case BUILT_IN_VARIABLES.progress:
      return t('variables.progress');
    default:
      return (
        course.variables.find((v) => v.id === variableId)?.name ??
        details.find((detail) => detail.id === variableId)?.name ??
        t('variables.missing')
      );
  }
}
