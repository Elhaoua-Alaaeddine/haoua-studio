import type {
  Action,
  ComparisonOperator,
  Condition,
  Course,
  Language,
  Slide,
  Trigger,
  TriggerEvent,
  VariableValue,
} from '@haoua/course-format';
import { variableLabel } from '../editor/variables';
import { t } from '../i18n';
import { languageNameOf } from '../translation/gaps';

/** Names for what triggers point at, on one slide, in the language being edited. */
export interface TriggerNames {
  object(id: string): string;
  layer(id: string): string;
  slide(id: string): string;
  variable(id: string): string;
  /** A cue point of the layer's timeline (stage L). */
  cuePoint(id: string): string;
  /** One of an object's motion paths (stage R). */
  path(objectId: string, pathId: string): string;
  /** True when describing a layer's triggers rather than the base layer's. */
  onLayer: boolean;
  language: Language;
  /** Dialects' and added languages' names, by id (ADR 0053). */
  languageNames?: Readonly<Record<string, string>>;
}

/** Name lookups for a slide's triggers; anything deleted reads as such, never as an ID. */
export function namesFor(
  course: Course,
  slide: Slide,
  layerId: string,
  language: Language,
): TriggerNames {
  const objects = [slide.base, ...slide.layers].flatMap((layer) => layer.objects);
  return {
    object: (id) => objects.find((o) => o.id === id)?.name ?? t('triggers.deletedObject'),
    layer: (id) => slide.layers.find((l) => l.id === id)?.name || t('triggers.deletedLayer'),
    slide: (id) => {
      const target = course.slides.find((s) => s.id === id);
      if (!target) return t('triggers.deletedSlide');
      const index = course.slides.indexOf(target) + 1;
      const title = target.title[language] || target.title.en || target.title.ar;
      return title
        ? t('triggers.slideNamed', { number: index, title })
        : t('triggers.slideNumber', { number: index });
    },
    variable: (id) => variableLabel(course, id),
    cuePoint: (id) => {
      const layer = [slide.base, ...slide.layers].find((l) => l.id === layerId);
      return layer?.cuePoints?.find((cue) => cue.id === id)?.name ?? t('triggers.deletedCuePoint');
    },
    path: (objectId, pathId) =>
      objects.find((o) => o.id === objectId)?.paths?.find((p) => p.id === pathId)?.name ||
      t('triggers.deletedPath'),
    onLayer: layerId !== slide.base.id,
    language,
  };
}

/** The lasting states, as trigger sentences name them (stage Q). */
export const STATE_NAMES = {
  normal: 'states.normal',
  selected: 'states.selected',
  visited: 'states.visited',
  disabled: 'states.disabled',
} as const;

const BUTTONS = {
  next: 'triggers.buttonNext',
  previous: 'triggers.buttonPrevious',
  submit: 'triggers.buttonSubmit',
} as const;

export function describeEvent(event: TriggerEvent, names: TriggerNames): string {
  switch (event.type) {
    case 'timelineStart':
      return t(names.onLayer ? 'triggers.whenLayerOpens' : 'triggers.whenSlideStarts');
    case 'timelineEnd':
      return t('triggers.whenTimelineEnds');
    case 'cuePoint':
      return t('triggers.whenCuePoint', { cue: names.cuePoint(event.cuePointId) });
    case 'panelEnd':
      return t('triggers.whenPanelEnd', { object: names.object(event.objectId) });
    case 'mediaEnd':
      return t('triggers.whenVideoEnds', { object: names.object(event.objectId) });
    case 'variableChange':
      return t('triggers.whenVariable', { variable: names.variable(event.variableId) });
    case 'stateChange':
      return t('triggers.whenState', {
        object: names.object(event.objectId),
        state: t(STATE_NAMES[event.state]),
      });
    case 'click':
      return t('triggers.whenClicks', {
        target:
          event.target.kind === 'object'
            ? names.object(event.target.objectId)
            : t(BUTTONS[event.target.button]),
      });
  }
}

export function describeValue(value: VariableValue): string {
  if (typeof value === 'boolean') return t(value ? 'triggers.true' : 'triggers.false');
  if (typeof value === 'string') return t('triggers.quoted', { text: value });
  return String(value);
}

export function describeAction(action: Action, names: TriggerNames): string {
  switch (action.type) {
    case 'jumpToSlide':
      return action.target.kind === 'next'
        ? t('triggers.goNext')
        : action.target.kind === 'previous'
          ? t('triggers.goPrevious')
          : t('triggers.goTo', { slide: names.slide(action.target.slideId) });
    case 'setVariable': {
      const variable = names.variable(action.variableId);
      const op = action.operation;
      switch (op.kind) {
        case 'set':
          return t('triggers.setTo', { variable, value: describeValue(op.value) });
        case 'add':
          return t('triggers.add', { variable, amount: op.amount });
        case 'subtract':
          return t('triggers.subtract', { variable, amount: op.amount });
        case 'toggle':
          return t('triggers.toggle', { variable });
      }
      break;
    }
    case 'showObject':
      return t('triggers.show', { object: names.object(action.objectId) });
    case 'hideObject':
      return t('triggers.hide', { object: names.object(action.objectId) });
    case 'movePath':
      return t('triggers.movePath', {
        object: names.object(action.objectId),
        path: names.path(action.objectId, action.pathId),
      });
    case 'emphasise':
      return t('triggers.emphasise', { object: names.object(action.objectId) });
    case 'playMedia':
      return t('triggers.playMedia', { object: names.object(action.objectId) });
    case 'stopMedia':
      return t('triggers.stopMedia', { object: names.object(action.objectId) });
    case 'changeState':
      return t('triggers.changeState', {
        object: names.object(action.objectId),
        state: t(STATE_NAMES[action.state]),
      });
    case 'showLayer':
      return t('triggers.showLayer', { layer: names.layer(action.layerId) });
    case 'hideLayer':
      return t('triggers.hideLayer', { layer: names.layer(action.layerId) });
    case 'submitAnswer':
      return t('triggers.submitAnswer');
    case 'submitResults':
      return t('triggers.submitResults');
    case 'retryQuiz':
      return t('triggers.retryQuiz');
    case 'reviewQuiz':
      return t('triggers.reviewQuiz');
    case 'openUrl':
      return t('triggers.openUrl', {
        url: action.url[names.language] || action.url.en || action.url.ar || t('triggers.noUrl'),
      });
    case 'changeLanguage':
      return t('triggers.changeLanguage', {
        language: languageNameOf(action.language, names.languageNames),
      });
  }
}

const OPERATORS: Record<ComparisonOperator, Parameters<typeof t>[0]> = {
  equals: 'triggers.equals',
  notEquals: 'triggers.notEquals',
  greaterThan: 'triggers.greaterThan',
  greaterOrEqual: 'triggers.greaterOrEqual',
  lessThan: 'triggers.lessThan',
  lessOrEqual: 'triggers.lessOrEqual',
};

export function describeCondition(condition: Condition, names: TriggerNames): string {
  // Stage T: "Button 2 is Visited".
  if (condition.kind === 'state') {
    return t(condition.is ? 'triggers.stateIs' : 'triggers.stateIsNot', {
      object: names.object(condition.objectId),
      state: t(STATE_NAMES[condition.state]),
    });
  }
  return t(OPERATORS[condition.operator], {
    variable: names.variable(condition.variableId),
    value: describeValue(condition.value),
  });
}

/** "When the learner clicks Why it matters, show the layer Why it matters." */
export function describeTrigger(trigger: Trigger, names: TriggerNames): string {
  const actions = trigger.actions.map((action) => describeAction(action, names));
  const sentence = t('triggers.sentence', {
    event: describeEvent(trigger.event, names),
    actions: actions.length ? actions.join(t('triggers.then')) : t('triggers.nothing'),
  });
  if (trigger.conditions.length === 0) return `${sentence}${t('triggers.end')}`;
  const conditions = trigger.conditions.map((c) => describeCondition(c, names));
  // "…and…" when all of them must hold, "…or…" when any one is enough (stage T).
  const joined = conditions.join(t(trigger.match === 'any' ? 'triggers.or' : 'triggers.and'));
  return `${sentence}${t('triggers.onlyIf', { conditions: joined })}${t('triggers.end')}`;
}
