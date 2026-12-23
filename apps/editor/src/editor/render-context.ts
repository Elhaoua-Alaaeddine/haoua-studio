import {
  BUILT_IN_VARIABLES,
  type Course,
  DEFAULT_PLAYER_LABELS,
  type Language,
  languageButtonFonts,
  languageLines,
  type PlayerLabel,
  type Slide,
  textFonts,
  type VariableType,
  type VariableValue,
} from '@haoua/course-format';
import type { RenderContext } from '@haoua/player/render';
import { t } from '../i18n';

const BUILT_INS: Record<
  string,
  { type: VariableType; value: (language: Language) => VariableValue }
> = {
  [BUILT_IN_VARIABLES.language]: { type: 'text', value: (language) => language },
  [BUILT_IN_VARIABLES.score]: { type: 'number', value: () => 0 },
  [BUILT_IN_VARIABLES.progress]: { type: 'number', value: () => 0 },
};

/**
 * What the player's renderers need to draw a slide in the editor: the course's fonts,
 * direction and numerals for `language`, assets from the open project, and variables at
 * their default values, as a learner first sees them. On a question slide, its choices.
 */
export function editorRenderContext(
  course: Course,
  language: Language,
  assetUrl: (key: string) => string,
  slide?: Slide,
): RenderContext {
  const { settings } = course;
  const labels = DEFAULT_PLAYER_LABELS[language];
  return {
    ...(slide?.question
      ? {
          choices: {
            question: slide.question,
            selectedIds: [],
            locked: false,
            select: () => {},
            resultLabels: { correct: labels.answerCorrect, incorrect: labels.answerIncorrect },
            emptyText: (index: number) =>
              t('quiz.emptyChoice', { letter: String.fromCharCode(65 + index) }),
            // Phase 5: the new kinds' words, as learners see them.
            label: (key: PlayerLabel, values: Record<string, string> = {}) =>
              labels[key].replace(/\{(\w+)\}/g, (whole, name: string) => values[name] ?? whole),
          },
        }
      : {}),
    language,
    numerals: settings.numerals,
    textDirection: settings.textDirection[language],
    // As the player draws it: the language's fonts, then the package's other languages'.
    font: textFonts(course, settings.fonts[language]),
    ...(slide
      ? {
          languageButtons: languageButtonFonts(course, slide),
          // A language choice slide's title, a line in each language (ADR 0059).
          languageLines: languageLines(course, slide),
        }
      : {}),
    assetUrl,
    newWindowLabel: labels.opensInNewWindow,
    linksInert: true,
    variable(id) {
      const builtIn = BUILT_INS[id];
      if (builtIn) return { type: builtIn.type, value: builtIn.value(language) };
      const variable = course.variables.find((v) => v.id === id);
      return variable ? { type: variable.type, value: variable.defaultValue } : undefined;
    },
  };
}
