import {
  BUILT_IN_VARIABLES,
  type Course,
  choiceSlideFont,
  DEFAULT_PLAYER_LABELS,
  isLanguageChoiceSlide,
  type Language,
  languageButtonFonts,
  type PlayerLabel,
  type Slide,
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
    // As the player draws it: a language choice slide names each language in its own font.
    font:
      slide && isLanguageChoiceSlide(slide)
        ? choiceSlideFont(course, settings.fonts[language])
        : settings.fonts[language],
    ...(slide ? { languageButtons: languageButtonFonts(course, slide) } : {}),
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
