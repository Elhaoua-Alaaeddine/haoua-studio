import {
  type Action,
  type ClickTarget,
  type ComparisonOperator,
  type Condition,
  type Course,
  type CourseObject,
  courseLanguages,
  drawnSlideId,
  type LastingState,
  type Layer,
  reportedResultId,
  type Slide,
  type Trigger,
  type VariableOperation,
  type VariableValue,
} from '@haoua/course-format';
import {
  canRetry,
  clearResult,
  resultFor,
  scoredQuestions,
  submitAnswer,
  submitGraded,
  submitResults,
} from './quiz';
import { inReview, reviewedQuestions } from './review';
import { type PlayerState, variableValue } from './state';

/** Things that happen to a course while it plays. */
export type PlayerEvent =
  | { type: 'slideStart' }
  /** A layer's timeline ended; the base layer's when no layer is given. */
  | { type: 'timelineEnd'; layerId?: string }
  /** A layer's timeline reached one of its cue points (stage L). */
  | { type: 'cuePoint'; layerId: string; cuePointId: string }
  | { type: 'click'; target: ClickTarget }
  /** An object's lasting state changed (stage Q). */
  | { type: 'stateChange'; objectId: string; state: LastingState }
  /** The learner has seen the end of a scrolling panel (stage S). */
  | { type: 'panelEnd'; objectId: string }
  /** A video played to its end (stage Y). */
  | { type: 'mediaEnd'; objectId: string }
  /** A trigger changed a variable's value (stage T). */
  | { type: 'variableChange'; variableId: string };

/** Work the interpreter asks the player to do outside the state: the outside world. */
export type Effect =
  | { type: 'openUrl'; url: string }
  /** A question was submitted: report the interaction. */
  | {
      type: 'answered';
      slideId: string;
      /** The choices given: one, several (multiple response) or none (a graded slide). */
      choiceIds: string[];
      correct: boolean;
      /** A graded slide's conditions that held, by their place in its right answer. */
      held?: number[];
      /** Phase 5, drag and drop and matching: where each item was put. */
      placed?: Record<string, string>;
      /** Phase 5, text entry and numeric: what was typed. */
      text?: string;
    }
  /**
   * Results were submitted: report score and Passed/Failed when `reported`, the result slide
   * whose result goes to the LMS (stage V).
   */
  | {
      type: 'resultsSubmitted';
      score: number;
      passed: boolean;
      reported: boolean;
      /** Phase 5: a fail with no try left, so nothing waits for a retry. */
      final: boolean;
      /** Phase 5: the quiz's time ran out. */
      timedOut?: true;
    }
  /** An object moves along one of its motion paths (stage R). */
  | { type: 'movePath'; objectId: string; pathId: string }
  /** A video plays from its start, or stops and goes back to it (stage Y). */
  | { type: 'playMedia'; objectId: string }
  | { type: 'stopMedia'; objectId: string }
  /** An object's emphasis plays now (stage AA). */
  | { type: 'emphasise'; objectId: string };

export interface DispatchResult {
  state: PlayerState;
  effects: Effect[];
}

/** Stops a course whose triggers jump in a loop from freezing the browser. */
const MAX_CASCADE = 100;

interface Pending {
  /** The layer whose timeline just started, or the base layer for a slide start. */
  layerStart?: string;
  event?: PlayerEvent;
}

/**
 * The trigger interpreter: pure, so every rule is unit tested. Runs the enabled triggers
 * that match an event, in order (base layer first, then shown layers), and follows
 * the chain: a jump starts the new slide's timeline, showing a layer starts the layer's.
 */
export function dispatch(course: Course, state: PlayerState, event: PlayerEvent): DispatchResult {
  let current = state;
  const effects: Effect[] = [];
  const queue: Pending[] =
    event.type === 'slideStart' ? [{ layerStart: baseLayerId(course, state) }] : [{ event }];
  // A click on an object: a disabled one does nothing; otherwise it may become visited or
  // selected (stage Q), after its own click triggers.
  if (event.type === 'click' && event.target.kind === 'object') {
    // A question under review (stage V) can't be changed, a graded slide's objects included.
    if (inReview(course, current)) return { state, effects };
    const objectId = event.target.objectId;
    if (current.objectStates[objectId] === 'disabled') return { state, effects };
    const object = findObject(course, current, objectId);
    const next = object
      ? stateAfterClick(object, current.objectStates[objectId] ?? 'normal')
      : null;
    if (next) {
      current = withObjectState(current, objectId, next);
      queue.push({ event: { type: 'stateChange', objectId, state: next } });
    }
  }

  for (let steps = 0; queue.length > 0 && steps < MAX_CASCADE; steps++) {
    const pending = queue.shift() as Pending;
    const slideBefore = current.slideIndex;
    for (const trigger of matchingTriggers(course, current, pending)) {
      if (!trigger.enabled || !conditionsHold(course, current, trigger.conditions, trigger.match))
        continue;
      for (const action of trigger.actions) {
        const outcome = applyAction(course, current, action);
        current = outcome.state;
        effects.push(...outcome.effects);
        if (outcome.layerStarted) queue.push({ layerStart: outcome.layerStarted });
        if (outcome.stateChanged)
          queue.push({ event: { type: 'stateChange', ...outcome.stateChanged } });
        if (outcome.variableChanged)
          queue.push({ event: { type: 'variableChange', variableId: outcome.variableChanged } });
        if (current.slideIndex !== slideBefore) break;
      }
      if (current.slideIndex !== slideBefore) break;
    }
    if (current.slideIndex !== slideBefore) {
      // The old slide's remaining triggers never run; the new slide's timeline starts.
      queue.length = 0;
      queue.push({ layerStart: baseLayerId(course, current) });
    }
  }
  return { state: current, effects };
}

function currentSlide(course: Course, state: PlayerState): Slide | undefined {
  return course.slides[state.slideIndex];
}

function baseLayerId(course: Course, state: PlayerState): string {
  return currentSlide(course, state)?.base.id ?? '';
}

/** Base layer, then shown layers in slide order: only those layers' triggers are live. */
function activeLayers(course: Course, state: PlayerState): Layer[] {
  const slide = currentSlide(course, state);
  // In review (stage V) a question's triggers never run: the answer is shown, not given.
  if (!slide || inReview(course, state)) return [];
  return [slide.base, ...slide.layers.filter((layer) => state.visibleLayers.includes(layer.id))];
}

function matchingTriggers(course: Course, state: PlayerState, pending: Pending): Trigger[] {
  if (pending.layerStart !== undefined) {
    const layer = activeLayers(course, state).find((l) => l.id === pending.layerStart);
    return layer?.triggers.filter((trigger) => trigger.event.type === 'timelineStart') ?? [];
  }
  const event = pending.event;
  if (!event) return [];
  // A timeline's end and its cue points belong to that layer's timeline only.
  if (event.type === 'timelineEnd' || event.type === 'cuePoint') {
    const layerId = event.layerId ?? baseLayerId(course, state);
    const layer = activeLayers(course, state).find((l) => l.id === layerId);
    return layer?.triggers.filter((trigger) => eventMatches(trigger, event)) ?? [];
  }
  return activeLayers(course, state).flatMap((layer) =>
    layer.triggers.filter((trigger) => eventMatches(trigger, event)),
  );
}

function eventMatches(trigger: Trigger, event: PlayerEvent): boolean {
  const expected = trigger.event;
  if (event.type === 'timelineEnd') return expected.type === 'timelineEnd';
  if (event.type === 'cuePoint') {
    return expected.type === 'cuePoint' && expected.cuePointId === event.cuePointId;
  }
  if (event.type === 'stateChange') {
    return (
      expected.type === 'stateChange' &&
      expected.objectId === event.objectId &&
      expected.state === event.state
    );
  }
  if (event.type === 'variableChange') {
    return expected.type === 'variableChange' && expected.variableId === event.variableId;
  }
  if (event.type === 'panelEnd') {
    return expected.type === 'panelEnd' && expected.objectId === event.objectId;
  }
  if (event.type === 'mediaEnd') {
    return expected.type === 'mediaEnd' && expected.objectId === event.objectId;
  }
  if (event.type !== 'click' || expected.type !== 'click') return false;
  const [a, b] = [expected.target, event.target];
  if (a.kind === 'object' && b.kind === 'object') return a.objectId === b.objectId;
  if (a.kind === 'player' && b.kind === 'player') return a.button === b.button;
  return false;
}

// Conditions ----------------------------------------------------------------------------------

export function conditionsHold(
  course: Course,
  state: PlayerState,
  conditions: Condition[],
  match: 'all' | 'any' = 'all',
): boolean {
  if (conditions.length === 0) return true;
  const holds = (condition: Condition) => conditionHolds(course, state, condition);
  return match === 'any' ? conditions.some(holds) : conditions.every(holds);
}

/** One condition: a variable compared with a value, or an object's lasting state (stage T). */
function conditionHolds(course: Course, state: PlayerState, condition: Condition): boolean {
  if (condition.kind === 'state') {
    const now = state.objectStates[condition.objectId] ?? 'normal';
    return (now === condition.state) === condition.is;
  }
  const value = variableValue(course, state, condition.variableId);
  if (value === undefined) return false;
  switch (condition.operator) {
    case 'equals':
      return value === condition.value;
    case 'notEquals':
      return value !== condition.value;
    default:
      return typeof value === 'number' && typeof condition.value === 'number'
        ? compareNumbers(value, condition.operator, condition.value)
        : false;
  }
}

function compareNumbers(value: number, operator: ComparisonOperator, target: number): boolean {
  if (operator === 'greaterThan') return value > target;
  if (operator === 'greaterOrEqual') return value >= target;
  if (operator === 'lessThan') return value < target;
  return value <= target;
}

// Actions -------------------------------------------------------------------------------------

interface ActionOutcome {
  state: PlayerState;
  effects: Effect[];
  /** Set when the action showed a layer, whose timeline then starts. */
  layerStarted?: string;
  /** Set when the action changed an object's lasting state (stage Q). */
  stateChanged?: { objectId: string; state: LastingState };
  /** Set when the action changed a variable's value (stage T). */
  variableChanged?: string;
}

function applyAction(course: Course, state: PlayerState, action: Action): ActionOutcome {
  switch (action.type) {
    case 'jumpToSlide':
      return { state: jump(course, state, action.target), effects: [] };
    case 'setVariable': {
      const next = setVariable(course, state, action.variableId, action.operation);
      const changed = next.variables[action.variableId] !== state.variables[action.variableId];
      return {
        state: next,
        effects: [],
        ...(changed ? { variableChanged: action.variableId } : {}),
      };
    }
    case 'showObject':
    case 'hideObject':
      return {
        state: {
          ...state,
          objectVisibility: {
            ...state.objectVisibility,
            [action.objectId]: action.type === 'showObject',
          },
        },
        effects: [],
      };
    case 'showLayer':
      return showLayer(course, state, action.layerId);
    case 'hideLayer':
      return {
        state: {
          ...state,
          visibleLayers: state.visibleLayers.filter((id) => id !== action.layerId),
        },
        effects: [],
      };
    case 'openUrl': {
      const url = action.url[state.language] || action.url.en || action.url.ar;
      return { state, effects: url ? [{ type: 'openUrl', url }] : [] };
    }
    case 'changeLanguage':
      // A one-language course stays in its language (decision 59).
      if (!courseLanguages(course).includes(action.language)) return { state, effects: [] };
      return { state: { ...state, language: action.language }, effects: [] };
    case 'changeState': {
      if ((state.objectStates[action.objectId] ?? 'normal') === action.state) {
        return { state, effects: [] };
      }
      return {
        state: withObjectState(state, action.objectId, action.state),
        effects: [],
        stateChanged: { objectId: action.objectId, state: action.state },
      };
    }
    case 'movePath':
      return {
        state,
        effects: [{ type: 'movePath', objectId: action.objectId, pathId: action.pathId }],
      };
    case 'playMedia':
    case 'stopMedia':
    case 'emphasise':
      return { state, effects: [{ type: action.type, objectId: action.objectId }] };
    case 'submitAnswer': {
      const slide = currentSlide(course, state);
      const question = slide?.question;
      if (!slide || !question) return { state, effects: [] };
      // A graded slide (stage V) is right when its conditions hold; it needs at least one.
      const right = question.correctWhen;
      const held =
        question.type === 'graded'
          ? (right?.conditions ?? []).flatMap((condition, place) =>
              conditionsHold(course, state, [condition]) ? [place] : [],
            )
          : undefined;
      const graded =
        question.type === 'graded'
          ? submitGraded(
              state.quiz,
              slide,
              !!right?.conditions.length &&
                conditionsHold(course, state, right.conditions, right.match),
            )
          : submitAnswer(state.quiz, slide);
      if (!graded) return { state, effects: [] };
      const { feedback } = question;
      const layerId = graded.answer.correct ? feedback.correctLayerId : feedback.incorrectLayerId;
      const answered = { ...state, quiz: graded.quiz };
      const shown = layerId
        ? showLayer(course, answered, layerId)
        : { state: answered, effects: [] };
      return {
        ...shown,
        effects: [
          { type: 'answered', slideId: slide.id, ...graded.answer, ...(held ? { held } : {}) },
        ],
      };
    }
    case 'submitResults': {
      const slide = currentSlide(course, state);
      const resultId = resultFor(course, slide);
      const { quiz, result } = submitResults(course, state.quiz, resultId);
      const layers = slide?.result;
      const layerId = result.passed ? layers?.passedLayerId : layers?.failedLayerId;
      const scored = { ...state, quiz };
      const shown = layerId ? showLayer(course, scored, layerId) : { state: scored, effects: [] };
      // Several result slides (stage V): only one result goes to the LMS.
      const reported = resultId === null || resultId === reportedResultId(course);
      const final = !result.passed && !canRetry(course, quiz, resultId);
      const timedOut = quiz.clocks[resultId ?? '']?.timedOut;
      return {
        ...shown,
        effects: [
          {
            type: 'resultsSubmitted',
            ...result,
            reported,
            final,
            ...(timedOut ? { timedOut } : {}),
          },
        ],
      };
    }
    case 'reviewQuiz': {
      // Stage V: the result slide's questions, from the first, with the learner's answers.
      const resultId = resultFor(course, currentSlide(course, state));
      const first = scoredQuestions(course, resultId)[0];
      if (!resultId || !first) return { state, effects: [] };
      const reviewing = { ...state, review: { resultId } };
      return { state: jump(course, reviewing, { kind: 'slide', slideId: first }), effects: [] };
    }
    case 'retryQuiz': {
      // Stage V: a result slide's own questions start again; other results stay.
      const resultId = resultFor(course, currentSlide(course, state));
      const questions = scoredQuestions(course, resultId);
      const first = questions[0];
      // Phase 5: not once the last try is used.
      if (!canRetry(course, state.quiz, resultId) || !first) return { state, effects: [] };
      // A graded slide's answer is its objects' states: they go back to normal too.
      const graded = new Set(
        course.slides
          .filter((s) => questions.includes(s.id) && s.question?.type === 'graded')
          .flatMap((s) => [s.base, ...s.layers].flatMap((layer) => layer.objects.map((o) => o.id))),
      );
      const objectStates = Object.fromEntries(
        Object.entries(state.objectStates).filter(([id]) => !graded.has(id)),
      );
      const reset = { ...state, objectStates, quiz: clearResult(course, state.quiz, resultId) };
      return { state: jump(course, reset, { kind: 'slide', slideId: first }), effects: [] };
    }
  }
}

function showLayer(course: Course, state: PlayerState, layerId: string): ActionOutcome {
  const slide = currentSlide(course, state);
  if (!slide?.layers.some((layer) => layer.id === layerId)) return { state, effects: [] };
  if (state.visibleLayers.includes(layerId)) return { state, effects: [] };
  // "Hide other layers" (stage Q): it shows alone.
  const alone = slide.layers.find((layer) => layer.id === layerId)?.hideOthers === true;
  return {
    state: { ...state, visibleLayers: alone ? [layerId] : [...state.visibleLayers, layerId] },
    effects: [],
    layerStarted: layerId,
  };
}

/** An object on the current slide's live layers. */
function findObject(
  course: Course,
  state: PlayerState,
  objectId: string,
): CourseObject | undefined {
  for (const layer of activeLayers(course, state)) {
    const object = layer.objects.find((candidate) => candidate.id === objectId);
    if (object) return object;
  }
  return undefined;
}

/**
 * What a click does to an object's lasting state, as in Storyline: one with a selected state
 * toggles it; otherwise it becomes visited. Null when nothing changes.
 */
function stateAfterClick(object: CourseObject, now: LastingState): LastingState | null {
  if (object.states?.selected) return now === 'selected' ? 'normal' : 'selected';
  // Any clicked object is visited (ADR 0021), so "is Visited" conditions work for it whether
  // or not it shows a tick (stage T).
  if (now === 'normal') return 'visited';
  return null;
}

function withObjectState(state: PlayerState, objectId: string, next: LastingState): PlayerState {
  const objectStates = { ...state.objectStates };
  if (next === 'normal') delete objectStates[objectId];
  else objectStates[objectId] = next;
  return { ...state, objectStates };
}

/** Moves to a slide; out-of-range targets do nothing. Arriving resets the slide's layers. */
/**
 * A slide's place in the course as played. A jump to a draw slide (Phase 5) goes to its first
 * drawn question.
 */
function slideIndexOf(course: Course, slideId: string): number {
  const index = course.slides.findIndex((slide) => slide.id === slideId);
  if (index >= 0) return index;
  return course.slides.findIndex((slide) => slide.id === drawnSlideId(slideId, 1));
}

export function jump(
  course: Course,
  state: PlayerState,
  target: Extract<Action, { type: 'jumpToSlide' }>['target'],
): PlayerState {
  const index =
    target.kind === 'next'
      ? state.slideIndex + 1
      : target.kind === 'previous'
        ? state.slideIndex - 1
        : slideIndexOf(course, target.slideId);
  const slide = course.slides[index];
  if (!slide || index === state.slideIndex) return state;
  // Review (stage V) lasts while the learner stays on the reviewed questions.
  const review =
    state.review && reviewedQuestions(course, state.review).includes(slide.id)
      ? state.review
      : null;
  // Stage W: a slide that resumes remembers how it was left, and gets it back on return; one
  // that resets loses its objects' states too.
  const leaving = course.slides[state.slideIndex];
  const slideMemory =
    leaving?.revisit === 'resume'
      ? {
          ...state.slideMemory,
          [leaving.id]: { layers: state.visibleLayers, visibility: state.objectVisibility },
        }
      : state.slideMemory;
  const saved = slide.revisit === 'resume' ? slideMemory[slide.id] : undefined;
  let objectStates = state.objectStates;
  if (slide.revisit === 'reset') {
    const own = new Set(
      [slide.base, ...slide.layers].flatMap((layer) => layer.objects.map((object) => object.id)),
    );
    objectStates = Object.fromEntries(Object.entries(objectStates).filter(([id]) => !own.has(id)));
  }
  return {
    ...state,
    review,
    slideMemory,
    objectStates,
    slideIndex: index,
    visibleLayers: saved?.layers ?? [],
    objectVisibility: saved?.visibility ?? {},
    visited: state.visited.includes(slide.id) ? state.visited : [...state.visited, slide.id],
  };
}

function setVariable(
  course: Course,
  state: PlayerState,
  variableId: string,
  operation: VariableOperation,
): PlayerState {
  const variable = course.variables.find((candidate) => candidate.id === variableId);
  if (!variable) return state;
  const current = state.variables[variableId] ?? variable.defaultValue;
  const next = operate(current, operation);
  if (next === undefined || typeof next !== typeof variable.defaultValue) return state;
  return { ...state, variables: { ...state.variables, [variableId]: next } };
}

function operate(current: VariableValue, operation: VariableOperation): VariableValue | undefined {
  switch (operation.kind) {
    case 'set':
      return operation.value;
    case 'add':
      return typeof current === 'number' ? current + operation.amount : undefined;
    case 'subtract':
      return typeof current === 'number' ? current - operation.amount : undefined;
    case 'toggle':
      return typeof current === 'boolean' ? !current : undefined;
  }
}

/** True when some live trigger handles this player button, so the chrome can enable it. */
export function handlesPlayerButton(
  course: Course,
  state: PlayerState,
  button: Extract<ClickTarget, { kind: 'player' }>['button'],
): boolean {
  return activeLayers(course, state).some((layer) =>
    layer.triggers.some(
      (trigger) =>
        trigger.enabled &&
        trigger.event.type === 'click' &&
        trigger.event.target.kind === 'player' &&
        trigger.event.target.button === button,
    ),
  );
}

/**
 * True when one of the triggers for a player button would do something now: it is on and its
 * conditions hold (stage S). A Next that waits for a variable shows as disabled meanwhile.
 */
export function playerButtonReady(
  course: Course,
  state: PlayerState,
  button: Extract<ClickTarget, { kind: 'player' }>['button'],
): boolean {
  return activeLayers(course, state).some((layer) =>
    layer.triggers.some(
      (trigger) =>
        trigger.enabled &&
        trigger.event.type === 'click' &&
        trigger.event.target.kind === 'player' &&
        trigger.event.target.button === button &&
        conditionsHold(course, state, trigger.conditions, trigger.match),
    ),
  );
}

/** Objects some trigger on the slide reacts to when clicked, so they can be made focusable. */
export function clickableObjects(slide: Slide): Set<string> {
  const ids = new Set<string>();
  for (const layer of [slide.base, ...slide.layers]) {
    for (const trigger of layer.triggers) {
      if (trigger.event.type === 'click' && trigger.event.target.kind === 'object') {
        ids.add(trigger.event.target.objectId);
      }
    }
    // A click changes an object with a selected or visited state, triggers or not (stage Q).
    for (const object of layer.objects) {
      if (object.states?.selected || object.states?.visited) ids.add(object.id);
    }
  }
  return ids;
}
