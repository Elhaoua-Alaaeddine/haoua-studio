import {
  type Action,
  BUILT_IN_VARIABLES,
  type ComparisonOperator,
  type Condition,
  type Course,
  type CourseObject,
  flowSlides,
  LANGUAGES,
  type LastingState,
  type Slide,
  type Trigger,
  type TriggerEvent,
  type VariableType,
  type VariableValue,
} from '@haoua/course-format';
import { PlusIcon, XIcon } from 'lucide-react';
import { useId } from 'react';
import { Button } from '../components/ui/button';
import { TextField } from '../components/ui/fields';
import { NativeSelect } from '../components/ui/native-select';
import { variableLabel } from '../editor/variables';
import { t } from '../i18n';
import { LANGUAGE_NAMES } from '../translation/gaps';
import { STATE_NAMES } from './describe';

type ActionType = Action['type'];

const ACTION_TYPES: Array<[ActionType, Parameters<typeof t>[0]]> = [
  ['jumpToSlide', 'triggerEditor.jumpToSlide'],
  ['showLayer', 'triggerEditor.showLayer'],
  ['hideLayer', 'triggerEditor.hideLayer'],
  ['showObject', 'triggerEditor.showObject'],
  ['hideObject', 'triggerEditor.hideObject'],
  ['changeState', 'triggerEditor.changeState'],
  ['movePath', 'triggerEditor.movePath'],
  ['emphasise', 'triggerEditor.emphasise'],
  ['playMedia', 'triggerEditor.playMedia'],
  ['stopMedia', 'triggerEditor.stopMedia'],
  ['setVariable', 'triggerEditor.setVariable'],
  ['submitAnswer', 'triggerEditor.submitAnswer'],
  ['submitResults', 'triggerEditor.submitResults'],
  ['retryQuiz', 'triggerEditor.retryQuiz'],
  ['reviewQuiz', 'triggerEditor.reviewQuiz'],
  ['openUrl', 'triggerEditor.openUrl'],
  ['changeLanguage', 'triggerEditor.changeLanguage'],
];

const OPERATORS: Array<[ComparisonOperator, Parameters<typeof t>[0]]> = [
  ['equals', 'triggerEditor.opEquals'],
  ['notEquals', 'triggerEditor.opNotEquals'],
  ['greaterThan', 'triggerEditor.opGreaterThan'],
  ['greaterOrEqual', 'triggerEditor.opGreaterOrEqual'],
  ['lessThan', 'triggerEditor.opLessThan'],
  ['lessOrEqual', 'triggerEditor.opLessOrEqual'],
];

interface TriggerEditorProps {
  course: Course;
  slide: Slide;
  /** The layer the trigger belongs to. */
  layerId: string;
  trigger: Trigger;
  onChange(patch: Partial<Pick<Trigger, 'event' | 'actions' | 'conditions' | 'match'>>): void;
}

/** Variables a trigger can read: the course's own and the player's built-ins. */
function readable(course: Course): Array<{ id: string; type: VariableType }> {
  return [
    ...course.variables.map((v) => ({ id: v.id, type: v.type })),
    { id: BUILT_IN_VARIABLES.score, type: 'number' as const },
    { id: BUILT_IN_VARIABLES.progress, type: 'number' as const },
    { id: BUILT_IN_VARIABLES.language, type: 'text' as const },
  ];
}

function defaultValue(type: VariableType): VariableValue {
  return type === 'boolean' ? true : type === 'number' ? 0 : '';
}

/**
 * Builds a trigger from dropdowns: when it fires, what it does (one or more actions, in
 * order) and, optionally, only if all or any of some conditions hold: variables, or objects'
 * states (stage T). No IDs are ever typed.
 */
export function TriggerEditor({ course, slide, layerId, trigger, onChange }: TriggerEditorProps) {
  const whenId = useId();
  const objects = [slide.base, ...slide.layers].flatMap((layer) =>
    layer.objects.map((object) => ({ object, layer })),
  );
  const ownVariables = course.variables;
  const onLayer = layerId !== slide.base.id;
  // Cue points of this trigger's own timeline: the slide's, or the layer's (stage L).
  const cues = [slide.base, ...slide.layers].find((layer) => layer.id === layerId)?.cuePoints ?? [];

  const eventValue =
    trigger.event.type === 'click'
      ? trigger.event.target.kind === 'object'
        ? `object:${trigger.event.target.objectId}`
        : `player:${trigger.event.target.button}`
      : trigger.event.type === 'cuePoint'
        ? `cue:${trigger.event.cuePointId}`
        : trigger.event.type === 'stateChange'
          ? `state:${trigger.event.objectId}`
          : trigger.event.type === 'panelEnd'
            ? `end:${trigger.event.objectId}`
            : trigger.event.type === 'mediaEnd'
              ? `ended:${trigger.event.objectId}`
              : trigger.event.type === 'variableChange'
                ? `var:${trigger.event.variableId}`
                : trigger.event.type;

  const setEvent = (value: string) => {
    let event: TriggerEvent;
    if (value === 'timelineStart' || value === 'timelineEnd') event = { type: value };
    else if (value.startsWith('cue:')) event = { type: 'cuePoint', cuePointId: value.slice(4) };
    else if (value.startsWith('end:')) event = { type: 'panelEnd', objectId: value.slice(4) };
    else if (value.startsWith('ended:')) event = { type: 'mediaEnd', objectId: value.slice(6) };
    else if (value.startsWith('var:'))
      event = { type: 'variableChange', variableId: value.slice(4) };
    else if (value.startsWith('state:')) {
      const state = trigger.event.type === 'stateChange' ? trigger.event.state : 'visited';
      event = { type: 'stateChange', objectId: value.slice(6), state };
    } else if (value.startsWith('player:'))
      event = {
        type: 'click',
        target: { kind: 'player', button: value.slice(7) as 'next' | 'previous' | 'submit' },
      };
    else event = { type: 'click', target: { kind: 'object', objectId: value.slice(7) } };
    onChange({ event });
  };

  const setAction = (index: number, action: Action) =>
    onChange({ actions: trigger.actions.map((a, i) => (i === index ? action : a)) });

  const newAction = (type: ActionType): Action => {
    switch (type) {
      case 'jumpToSlide':
        return { type, target: { kind: 'next' } };
      case 'showLayer':
      case 'hideLayer':
        return { type, layerId: slide.layers[0]?.id ?? '' };
      case 'showObject':
      case 'hideObject':
        return { type, objectId: objects[0]?.object.id ?? '' };
      case 'playMedia':
      case 'stopMedia':
        return {
          type,
          objectId: objects.find(({ object }) => object.type === 'video')?.object.id ?? '',
        };
      case 'emphasise':
        return { type, objectId: objects.find(({ object }) => object.emphasis)?.object.id ?? '' };
      case 'changeState':
        return { type, objectId: objects[0]?.object.id ?? '', state: 'disabled' };
      case 'movePath': {
        // The first object that has a path, and its first path.
        const mover = objects.find(({ object }) => object.paths?.length);
        return {
          type,
          objectId: mover?.object.id ?? '',
          pathId: mover?.object.paths?.[0]?.id ?? '',
        };
      }
      case 'setVariable': {
        const variable = ownVariables[0];
        return {
          type,
          variableId: variable?.id ?? '',
          operation: { kind: 'set', value: defaultValue(variable?.type ?? 'boolean') },
        };
      }
      case 'openUrl':
        return { type, url: { en: '', ar: '' } };
      case 'changeLanguage':
        return { type, language: 'ar' };
      default:
        return { type } as Action;
    }
  };

  return (
    <div className="grid gap-3 rounded-md border bg-muted/30 p-2 text-sm">
      <div className="grid gap-1">
        <label htmlFor={whenId} className="font-medium text-xs">
          {t('triggerEditor.when')}
        </label>
        <NativeSelect
          className="w-full min-w-0"
          id={whenId}
          value={eventValue}
          onChange={(e) => setEvent(e.target.value)}
        >
          <option value="timelineStart">
            {t(onLayer ? 'triggerEditor.layerOpens' : 'triggerEditor.slideStarts')}
          </option>
          <option value="timelineEnd">{t('triggerEditor.timelineEnds')}</option>
          {cues.length > 0 && (
            <optgroup label={t('triggerEditor.cuePoints')}>
              {cues.map((cue) => (
                <option key={cue.id} value={`cue:${cue.id}`}>
                  {t('triggerEditor.reachesCue', { name: cue.name })}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label={t('triggerEditor.learnerClicks')}>
            {objects.map(({ object }) => (
              <option key={object.id} value={`object:${object.id}`}>
                {object.name}
              </option>
            ))}
          </optgroup>
          <optgroup label={t('triggerEditor.learnerClicksPlayer')}>
            <option value="player:next">{t('triggers.buttonNext')}</option>
            <option value="player:previous">{t('triggers.buttonPrevious')}</option>
            <option value="player:submit">{t('triggers.buttonSubmit')}</option>
          </optgroup>
          <optgroup label={t('triggerEditor.stateChanges')}>
            {objects.map(({ object }) => (
              <option key={object.id} value={`state:${object.id}`}>
                {object.name}
              </option>
            ))}
          </optgroup>
          {ownVariables.length > 0 && (
            <optgroup label={t('triggerEditor.variableChanges')}>
              {ownVariables.map((variable) => (
                <option key={variable.id} value={`var:${variable.id}`}>
                  {variableLabel(course, variable.id)}
                </option>
              ))}
            </optgroup>
          )}
          {objects.some(({ object }) => object.type === 'video') && (
            <optgroup label={t('triggerEditor.videoEnds')}>
              {objects
                .filter(({ object }) => object.type === 'video')
                .map(({ object }) => (
                  <option key={object.id} value={`ended:${object.id}`}>
                    {object.name}
                  </option>
                ))}
            </optgroup>
          )}
          {objects.some(({ object }) => object.type === 'panel') && (
            <optgroup label={t('triggerEditor.panelEnds')}>
              {objects
                .filter(({ object }) => object.type === 'panel')
                .map(({ object }) => (
                  <option key={object.id} value={`end:${object.id}`}>
                    {object.name}
                  </option>
                ))}
            </optgroup>
          )}
        </NativeSelect>
        {trigger.event.type === 'stateChange' && (
          <StateSelect
            label={t('triggerEditor.toState')}
            value={trigger.event.state}
            onChange={(state) =>
              trigger.event.type === 'stateChange' &&
              onChange({ event: { ...trigger.event, state } })
            }
          />
        )}
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-1 font-medium text-xs">{t('triggerEditor.do')}</legend>
        {trigger.actions.map((action, index) => (
          <ActionRow
            // biome-ignore lint/suspicious/noArrayIndexKey: actions have no IDs; order is identity
            key={index}
            index={index}
            action={action}
            slide={slide}
            course={course}
            objects={objects.map(({ object }) => object)}
            onType={(type) => setAction(index, newAction(type))}
            onChange={(next) => setAction(index, next)}
            onRemove={() => onChange({ actions: trigger.actions.filter((_, i) => i !== index) })}
          />
        ))}
        <Button
          size="sm"
          variant="ghost"
          className="justify-self-start"
          onClick={() => onChange({ actions: [...trigger.actions, newAction('jumpToSlide')] })}
        >
          <PlusIcon aria-hidden="true" />
          {t('triggerEditor.addAction')}
        </Button>
      </fieldset>

      <ConditionsEditor
        course={course}
        slide={slide}
        legend={t('triggerEditor.onlyIf')}
        conditions={trigger.conditions}
        match={trigger.match ?? 'all'}
        onChange={onChange}
        newCondition={() => ({
          variableId: BUILT_IN_VARIABLES.score,
          operator: 'greaterOrEqual',
          value: 80,
        })}
      />
    </div>
  );
}

/**
 * Conditions as sentences (stage T): all or any of them, each a variable or an object's
 * state. A trigger's "only if", and a graded slide's right answer (stage V).
 */
export function ConditionsEditor({
  course,
  slide,
  legend,
  conditions,
  match,
  onChange,
  newCondition,
}: {
  course: Course;
  slide: Slide;
  legend: string;
  conditions: Condition[];
  match: 'all' | 'any';
  onChange(patch: { conditions?: Condition[]; match?: 'all' | 'any' }): void;
  newCondition(): Condition;
}) {
  const objects = [slide.base, ...slide.layers].flatMap((layer) => layer.objects);
  const variables = readable(course);
  const setCondition = (index: number, condition: Condition) =>
    onChange({ conditions: conditions.map((c, i) => (i === index ? condition : c)) });
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 font-medium text-xs">{legend}</legend>
      {conditions.length > 1 && (
        <NativeSelect
          className="w-full min-w-0"
          aria-label={t('triggerEditor.match')}
          value={match}
          onChange={(e) => onChange({ match: e.target.value as 'all' | 'any' })}
        >
          <option value="all">{t('triggerEditor.matchAll')}</option>
          <option value="any">{t('triggerEditor.matchAny')}</option>
        </NativeSelect>
      )}
      {conditions.map((condition, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: conditions have no IDs
        <div key={index} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-1">
          <ConditionRow
            course={course}
            number={index + 1}
            condition={condition}
            variables={variables}
            objects={objects}
            onChange={(next) => setCondition(index, next)}
          />
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t('triggerEditor.removeCondition', { number: index + 1 })}
            onClick={() => onChange({ conditions: conditions.filter((_, i) => i !== index) })}
          >
            <XIcon aria-hidden="true" />
          </Button>
        </div>
      ))}
      <Button
        size="sm"
        variant="ghost"
        className="justify-self-start"
        onClick={() => onChange({ conditions: [...conditions, newCondition()] })}
      >
        <PlusIcon aria-hidden="true" />
        {t('triggerEditor.addCondition')}
      </Button>
    </fieldset>
  );
}

interface ActionRowProps {
  index: number;
  action: Action;
  slide: Slide;
  course: Course;
  objects: Array<Pick<CourseObject, 'id' | 'name' | 'paths' | 'type' | 'emphasis'>>;
  onType(type: ActionType): void;
  onChange(action: Action): void;
  onRemove(): void;
}

function ActionRow({
  index,
  action,
  slide,
  course,
  objects,
  onType,
  onChange,
  onRemove,
}: ActionRowProps) {
  const number = index + 1;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-1">
      <div className="grid gap-1">
        <NativeSelect
          className="w-full min-w-0"
          aria-label={t('triggerEditor.actionType', { number })}
          value={action.type}
          onChange={(e) => onType(e.target.value as ActionType)}
        >
          {ACTION_TYPES.map(([type, label]) => (
            <option key={type} value={type}>
              {t(label)}
            </option>
          ))}
        </NativeSelect>
        <ActionDetails
          number={number}
          action={action}
          slide={slide}
          course={course}
          objects={objects}
          onChange={onChange}
        />
      </div>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={t('triggerEditor.removeAction', { number })}
        onClick={onRemove}
      >
        <XIcon aria-hidden="true" />
      </Button>
    </div>
  );
}

/**
 * One condition, as dropdowns: what it tests (a variable, or an object's state, stage T), how,
 * and against what. Switching between a variable and an object starts the condition afresh.
 */
function ConditionRow({
  course,
  number,
  condition,
  variables,
  objects,
  onChange,
}: {
  course: Course;
  number: number;
  condition: Condition;
  variables: Array<{ id: string; type: VariableType }>;
  objects: Array<Pick<CourseObject, 'id' | 'name'>>;
  onChange(condition: Condition): void;
}) {
  const subject =
    condition.kind === 'state'
      ? `object:${condition.objectId}`
      : `variable:${condition.variableId}`;
  const pick = (value: string) => {
    if (value.startsWith('object:')) {
      const objectId = value.slice(7);
      onChange(
        condition.kind === 'state'
          ? { ...condition, objectId }
          : { kind: 'state', objectId, is: true, state: 'visited' },
      );
      return;
    }
    const variableId = value.slice(9);
    const type = variables.find((v) => v.id === variableId)?.type ?? 'text';
    onChange({ variableId, operator: 'equals', value: defaultValue(type) });
  };
  return (
    <div className="grid gap-1">
      <NativeSelect
        className="w-full min-w-0"
        aria-label={t('triggerEditor.conditionVariable', { number })}
        value={subject}
        onChange={(e) => pick(e.target.value)}
      >
        <optgroup label={t('triggerEditor.conditionVariables')}>
          {variables.map((v) => (
            <option key={v.id} value={`variable:${v.id}`}>
              {variableLabel(course, v.id)}
            </option>
          ))}
        </optgroup>
        {objects.length > 0 && (
          <optgroup label={t('triggerEditor.conditionStates')}>
            {objects.map((object) => (
              <option key={object.id} value={`object:${object.id}`}>
                {object.name}
              </option>
            ))}
          </optgroup>
        )}
      </NativeSelect>
      {condition.kind === 'state' ? (
        <div className="flex gap-1">
          <NativeSelect
            className="w-full min-w-0"
            aria-label={t('triggerEditor.conditionOperator', { number })}
            value={condition.is ? 'is' : 'isNot'}
            onChange={(e) => onChange({ ...condition, is: e.target.value === 'is' })}
          >
            <option value="is">{t('triggerEditor.is')}</option>
            <option value="isNot">{t('triggerEditor.isNot')}</option>
          </NativeSelect>
          <StateSelect
            label={t('triggerEditor.conditionValue', { number })}
            value={condition.state}
            onChange={(state) => onChange({ ...condition, state })}
          />
        </div>
      ) : (
        <VariableTest
          number={number}
          condition={condition}
          variables={variables}
          onChange={onChange}
        />
      )}
    </div>
  );
}

/** How a variable is compared, and with what. */
function VariableTest({
  number,
  condition,
  variables,
  onChange,
}: {
  number: number;
  condition: Exclude<Condition, { kind: 'state' }>;
  variables: Array<{ id: string; type: VariableType }>;
  onChange(condition: Condition): void;
}) {
  const type = variables.find((v) => v.id === condition.variableId)?.type ?? 'text';
  return (
    <div className="flex gap-1">
      <NativeSelect
        className="w-full min-w-0"
        aria-label={t('triggerEditor.conditionOperator', { number })}
        value={condition.operator}
        onChange={(e) => onChange({ ...condition, operator: e.target.value as ComparisonOperator })}
      >
        {OPERATORS.filter(([op]) => type === 'number' || op === 'equals' || op === 'notEquals').map(
          ([op, label]) => (
            <option key={op} value={op}>
              {t(label)}
            </option>
          ),
        )}
      </NativeSelect>
      <ValueInput
        label={t('triggerEditor.conditionValue', { number })}
        type={type}
        value={condition.value}
        onChange={(value) => onChange({ ...condition, value })}
      />
    </div>
  );
}

/** Normal, selected, visited or disabled (stage Q). */
function StateSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: LastingState;
  onChange(state: LastingState): void;
}) {
  return (
    <NativeSelect
      className="w-full min-w-0"
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value as LastingState)}
    >
      {(Object.keys(STATE_NAMES) as LastingState[]).map((state) => (
        <option key={state} value={state}>
          {t(STATE_NAMES[state])}
        </option>
      ))}
    </NativeSelect>
  );
}

function ActionDetails({
  number,
  action,
  slide,
  course,
  objects,
  onChange,
}: Omit<ActionRowProps, 'index' | 'onType' | 'onRemove'> & { number: number }) {
  switch (action.type) {
    case 'jumpToSlide': {
      const value =
        action.target.kind === 'slide' ? `slide:${action.target.slideId}` : action.target.kind;
      return (
        <NativeSelect
          className="w-full min-w-0"
          aria-label={t('triggerEditor.whichSlide', { number })}
          value={value}
          onChange={(e) => {
            const v = e.target.value;
            onChange({
              type: 'jumpToSlide',
              target:
                v === 'next' || v === 'previous'
                  ? { kind: v }
                  : { kind: 'slide', slideId: v.slice(6) },
            });
          }}
        >
          <option value="next">{t('triggerEditor.nextSlide')}</option>
          <option value="previous">{t('triggerEditor.previousSlide')}</option>
          {flowSlides(course).map((s, i) => (
            <option key={s.id} value={`slide:${s.id}`}>
              {t('triggers.slideNamed', {
                number: i + 1,
                title: s.title.en || s.title.ar || t('slides.untitled'),
              })}
            </option>
          ))}
        </NativeSelect>
      );
    }
    case 'showLayer':
    case 'hideLayer':
      return slide.layers.length === 0 ? (
        <p className="text-muted-foreground text-xs">{t('triggerEditor.noLayers')}</p>
      ) : (
        <NativeSelect
          className="w-full min-w-0"
          aria-label={t('triggerEditor.whichLayer', { number })}
          value={action.layerId}
          onChange={(e) => onChange({ ...action, layerId: e.target.value })}
        >
          {slide.layers.map((layer) => (
            <option key={layer.id} value={layer.id}>
              {layer.name || t('layers.untitled')}
            </option>
          ))}
        </NativeSelect>
      );
    case 'showObject':
    case 'hideObject':
      return (
        <NativeSelect
          className="w-full min-w-0"
          aria-label={t('triggerEditor.whichObject', { number })}
          value={action.objectId}
          onChange={(e) => onChange({ ...action, objectId: e.target.value })}
        >
          {objects.map((object) => (
            <option key={object.id} value={object.id}>
              {object.name}
            </option>
          ))}
        </NativeSelect>
      );
    case 'emphasise': {
      const emphasised = objects.filter((object) => object.emphasis);
      if (emphasised.length === 0)
        return <p className="text-muted-foreground text-xs">{t('triggerEditor.noEmphasis')}</p>;
      return (
        <NativeSelect
          className="w-full min-w-0"
          aria-label={t('triggerEditor.whichObject', { number })}
          value={action.objectId}
          onChange={(e) => onChange({ ...action, objectId: e.target.value })}
        >
          {emphasised.map((object) => (
            <option key={object.id} value={object.id}>
              {object.name}
            </option>
          ))}
        </NativeSelect>
      );
    }
    case 'playMedia':
    case 'stopMedia': {
      const videos = objects.filter((object) => object.type === 'video');
      if (videos.length === 0)
        return <p className="text-muted-foreground text-xs">{t('triggerEditor.noVideos')}</p>;
      return (
        <NativeSelect
          className="w-full min-w-0"
          aria-label={t('triggerEditor.whichVideo', { number })}
          value={action.objectId}
          onChange={(e) => onChange({ ...action, objectId: e.target.value })}
        >
          {videos.map((object) => (
            <option key={object.id} value={object.id}>
              {object.name}
            </option>
          ))}
        </NativeSelect>
      );
    }
    case 'movePath': {
      const movers = objects.filter((object) => object.paths?.length);
      if (movers.length === 0)
        return <p className="text-muted-foreground text-xs">{t('triggerEditor.noPaths')}</p>;
      const paths = objects.find((object) => object.id === action.objectId)?.paths ?? [];
      return (
        <div className="grid gap-1">
          <NativeSelect
            className="w-full min-w-0"
            aria-label={t('triggerEditor.whichObject', { number })}
            value={action.objectId}
            onChange={(e) => {
              const objectId = e.target.value;
              const first = movers.find((object) => object.id === objectId)?.paths?.[0]?.id ?? '';
              onChange({ ...action, objectId, pathId: first });
            }}
          >
            {movers.map((object) => (
              <option key={object.id} value={object.id}>
                {object.name}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect
            className="w-full min-w-0"
            aria-label={t('triggerEditor.whichPath', { number })}
            value={action.pathId}
            onChange={(e) => onChange({ ...action, pathId: e.target.value })}
          >
            {paths.map((path) => (
              <option key={path.id} value={path.id}>
                {path.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      );
    }
    case 'changeState':
      return (
        <div className="grid gap-1">
          <NativeSelect
            className="w-full min-w-0"
            aria-label={t('triggerEditor.whichObject', { number })}
            value={action.objectId}
            onChange={(e) => onChange({ ...action, objectId: e.target.value })}
          >
            {objects.map((object) => (
              <option key={object.id} value={object.id}>
                {object.name}
              </option>
            ))}
          </NativeSelect>
          <StateSelect
            label={t('triggerEditor.whichState', { number })}
            value={action.state}
            onChange={(state) => onChange({ ...action, state })}
          />
        </div>
      );
    case 'setVariable': {
      const variable = course.variables.find((v) => v.id === action.variableId);
      if (course.variables.length === 0) {
        return <p className="text-muted-foreground text-xs">{t('triggerEditor.noVariables')}</p>;
      }
      const op = action.operation;
      return (
        <div className="grid gap-1">
          <NativeSelect
            className="w-full min-w-0"
            aria-label={t('triggerEditor.whichVariable', { number })}
            value={action.variableId}
            onChange={(e) => {
              const next = course.variables.find((v) => v.id === e.target.value);
              onChange({
                ...action,
                variableId: e.target.value,
                operation: { kind: 'set', value: defaultValue(next?.type ?? 'text') },
              });
            }}
          >
            {course.variables.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </NativeSelect>
          <div className="flex gap-1">
            <NativeSelect
              className="w-full min-w-0"
              aria-label={t('triggerEditor.howToChange', { number })}
              value={op.kind}
              onChange={(e) => {
                const kind = e.target.value as typeof op.kind;
                onChange({
                  ...action,
                  operation:
                    kind === 'set'
                      ? { kind, value: defaultValue(variable?.type ?? 'text') }
                      : kind === 'toggle'
                        ? { kind }
                        : { kind, amount: 1 },
                });
              }}
            >
              <option value="set">{t('triggerEditor.opSet')}</option>
              {variable?.type === 'number' && (
                <>
                  <option value="add">{t('triggerEditor.opAdd')}</option>
                  <option value="subtract">{t('triggerEditor.opSubtract')}</option>
                </>
              )}
              {variable?.type === 'boolean' && (
                <option value="toggle">{t('triggerEditor.opToggle')}</option>
              )}
            </NativeSelect>
            {op.kind === 'set' && (
              <ValueInput
                label={t('triggerEditor.newValue', { number })}
                type={variable?.type ?? 'text'}
                value={op.value}
                onChange={(value) => onChange({ ...action, operation: { kind: 'set', value } })}
              />
            )}
            {(op.kind === 'add' || op.kind === 'subtract') && (
              <ValueInput
                label={t('triggerEditor.amount', { number })}
                type="number"
                value={op.amount}
                onChange={(value) =>
                  onChange({ ...action, operation: { kind: op.kind, amount: Number(value) } })
                }
              />
            )}
          </div>
        </div>
      );
    }
    case 'openUrl':
      return (
        <div className="grid gap-1">
          {LANGUAGES.map((language) => (
            <TextField
              key={language}
              label={t('triggerEditor.url', { language: t(LANGUAGE_NAMES[language]) })}
              value={action.url[language]}
              dir="ltr"
              onCommit={(url) => onChange({ ...action, url: { ...action.url, [language]: url } })}
            />
          ))}
        </div>
      );
    case 'changeLanguage':
      return (
        <NativeSelect
          className="w-full min-w-0"
          aria-label={t('triggerEditor.whichLanguage', { number })}
          value={action.language}
          onChange={(e) => onChange({ ...action, language: e.target.value as 'en' | 'ar' })}
        >
          {LANGUAGES.map((language) => (
            <option key={language} value={language}>
              {t(LANGUAGE_NAMES[language])}
            </option>
          ))}
        </NativeSelect>
      );
    default:
      return null;
  }
}

function ValueInput({
  label,
  type,
  value,
  onChange,
}: {
  label: string;
  type: VariableType;
  value: VariableValue;
  onChange(value: VariableValue): void;
}) {
  if (type === 'boolean') {
    return (
      <NativeSelect
        className="w-full min-w-0"
        aria-label={label}
        value={String(value)}
        onChange={(e) => onChange(e.target.value === 'true')}
      >
        <option value="true">{t('triggers.true')}</option>
        <option value="false">{t('triggers.false')}</option>
      </NativeSelect>
    );
  }
  return (
    <input
      aria-label={label}
      dir="auto"
      inputMode={type === 'number' ? 'numeric' : 'text'}
      defaultValue={String(value)}
      key={String(value)}
      onBlur={(e) => {
        const text = e.target.value;
        const next = type === 'number' ? Number(text) || 0 : text;
        if (next !== value) onChange(next);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
      }}
      className="h-8 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
    />
  );
}
