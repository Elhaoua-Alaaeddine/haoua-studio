import {
  type Course,
  type LocalizedText,
  parseNumber,
  type Question,
  rightChoiceIds,
  type Slide,
} from '@haoua/course-format';
import {
  type HeldResult,
  type Interaction,
  type LmsAdapter,
  NOTHING_HELD,
  type TrackingEvent,
  type TrackingSink,
} from '@haoua/lms';
import { playedCourse } from './draw';
import type { Effect } from './interpreter';
import { languageIdOf, matchOffered } from './languages';
import { decodeResume, encodeResume } from './resume';
import type { ScenarioOption } from './scenario';
import type { PlayerState } from './state';

/**
 * The tracking layer (stage 4A, ADR 0039): everything the course reports goes through here.
 * To the LMS: starting language and saved state on launch, suspend data as the learner goes,
 * interactions and Passed/Failed results, and a safe exit: commit when the page is hidden,
 * terminate exactly once when it goes away. Exactly the same calls for SCORM as before the
 * layer (tracking-golden.test.ts). Beyond that, what happened (slides left, answers with their
 * names in both languages) goes to adapters that take it (cmi5) and to other sinks (an LRS
 * next to SCORM, stage 4E).
 */
export class Tracker {
  private lastSaved = '';
  /** The best the LMS holds or has been told: never lowered (ADR 0006). */
  private best: HeldResult = NOTHING_HELD;
  private slideStartedAt = Date.now();
  /** The slide the learner is on and since when, for the time spent on it. */
  private current: { slideId: string; since: number } | null = null;
  private ended = false;
  private completedAtEnd = false;
  private readonly onPageHide = () => this.terminate(true);
  private readonly onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      this.lms.commit();
      this.toSinks((sink) => sink.flush(false));
    }
  };

  constructor(
    private readonly course: Course,
    private readonly lms: LmsAdapter,
    private readonly sinks: readonly TrackingSink[] = [],
  ) {}

  /** Passes an event to the adapter, if it takes events, and to every sink. */
  private track(event: TrackingEvent): void {
    this.lms.track?.(event);
    this.toSinks((sink) => sink.track(event));
  }

  /**
   * Calls each sink, never letting one break the LMS's own path: an LRS next to SCORM must never
   * affect SCORM (stage 4E).
   */
  private toSinks(call: (sink: TrackingSink) => void): void {
    for (const sink of this.sinks) {
      try {
        call(sink);
      } catch {
        // The sink's problem stays with the sink.
      }
    }
  }

  /** The course as this learner plays it: their draws made (Phase 5). */
  private played(state: PlayerState): Course {
    return playedCourse(this.course, state.quiz.draws);
  }

  /** The learner is now on `state`'s slide: the one before it was left. */
  private enter(state: PlayerState): void {
    const slide = this.played(state).slides[state.slideIndex];
    this.leave(state);
    if (slide) this.current = { slideId: slide.id, since: Date.now() };
    if (slide && state.slideIndex === this.played(state).slides.length - 1) {
      this.track({ kind: 'reachedEnd' });
      // A cmi5 course with no result completes at its last slide (ADR 0039).
      if (this.course.tracking?.cmi5?.moveOn === 'Completed' && !this.completedAtEnd) {
        this.completedAtEnd = true;
        this.result(null, null, state);
      }
    }
  }

  private leave(state: PlayerState): void {
    const current = this.current;
    if (!current) return;
    this.current = null;
    const slide = this.played(state).slides.find((s) => s.id === current.slideId);
    if (!slide) return;
    this.track({
      kind: 'slideLeft',
      slideId: slide.id,
      title: slide.title,
      durationMs: Date.now() - current.since,
      language: languageIdOf(state),
      at: new Date(),
    });
  }

  /** Starts the LMS session. Returns the learner's language and any state to resume. */
  start(): { language: string | undefined; saved: PlayerState | null } {
    const init = this.lms.initialize();
    this.best = init.held;
    // The learner's preference, matched by tag among the package's languages (ADR 0053).
    const language = matchOffered(this.course, init.learnerLanguage) ?? undefined;
    const saved =
      init.entry === 'ab-initio' ? null : decodeResume(this.course, this.lms.getResume());
    // A new attempt starts incomplete; one the LMS already holds as completed stays completed.
    if (init.connected && !saved && !init.held.completed) {
      this.lms.setCompletion('incomplete', 'unknown');
    }
    window.addEventListener('pagehide', this.onPageHide);
    document.addEventListener('visibilitychange', this.onVisibility);
    return { language, saved };
  }

  /** The course is showing its first slide, or the one it resumed on. */
  begin(state: PlayerState): void {
    this.lastState = state;
    // Sinks start now: an LRS's statements kept from an earlier visit go at once (stage 4E).
    this.toSinks((sink) => sink.flush(false));
    this.enter(state);
  }

  /** The latest state, for the slide left when the course closes. */
  private lastState: PlayerState | null = null;

  /** Saves the state for resume when it changed; commits when the learner reaches a new slide. */
  save(state: PlayerState, previous: PlayerState): void {
    this.lastState = state;
    // Within what the LMS keeps (30 Nov): unsubmitted typed words go first, never the place.
    const data = encodeResume(this.course, state, this.lms.suspendDataLimit);
    if (data !== this.lastSaved) {
      this.lms.setResume(data);
      this.lastSaved = data;
    }
    if (state.slideIndex !== previous.slideIndex) {
      this.slideStartedAt = Date.now();
      this.enter(state);
      this.lms.commit();
    }
  }

  report(effect: Effect, state: PlayerState): void {
    if (effect.type === 'answered') {
      const interaction = this.interaction(effect, state);
      if (interaction) {
        this.lms.recordInteraction(interaction);
        const question = this.played(state).slides.find((s) => s.id === effect.slideId)?.question;
        if (question) {
          this.track({
            kind: 'answered',
            slideId: effect.slideId,
            interaction,
            prompt: question.prompt,
            choices: question.choices.map((choice) => ({
              id: choice.reportingId,
              name: choice.text,
            })),
            // Phase 5: a matching question's other list, as the choices are its items.
            ...(question.targets
              ? {
                  targets: question.targets.map((target) => ({
                    id: target.reportingId,
                    name: target.text,
                  })),
                }
              : {}),
          });
        }
      }
      this.lms.commit();
    } else if (effect.type === 'resultsSubmitted' && effect.reported) {
      // The best result counts: a passed learner who retakes the quiz stays passed, and the
      // score reported is never lower than one reported before.
      const score = Math.max(effect.score, this.best.score ?? 0);
      const passed = effect.passed || this.best.passed;
      this.best = { completed: true, passed, score };
      this.lms.setScore({ raw: score, min: 0, max: 100, scaled: score / 100 });
      const outcome = { final: !passed && effect.final, timedOut: effect.timedOut === true };
      if (outcome.final || outcome.timedOut) {
        this.lms.setCompletion('completed', passed ? 'passed' : 'failed', outcome);
      } else this.lms.setCompletion('completed', passed ? 'passed' : 'failed');
      this.lms.commit();
      this.result(passed, score, state, effect.timedOut === true);
    }
  }

  /** Passes on what the LMS was told about the result, for a copy in an LRS next to it. */
  private result(
    passed: boolean | null,
    score: number | null,
    state: PlayerState,
    timedOut = false,
  ): void {
    this.track({
      kind: 'result',
      passed,
      score,
      ...(timedOut ? { timedOut } : {}),
      title: this.course.title,
      language: languageIdOf(state),
      at: new Date(),
    });
  }

  /** On a scenario slide, the learner chose one of its options (ADR 0039). */
  scenarioChoice(
    slide: Slide,
    choice: ScenarioOption,
    options: ScenarioOption[],
    language: string,
  ): void {
    if (this.ended) return;
    this.track({
      kind: 'scenarioChoice',
      slideId: slide.id,
      title: slide.title,
      choice,
      choices: options,
      language,
      at: new Date(),
    });
  }

  /** What each video has shown this session: where it started playing, and the parts watched. */
  private readonly videos = new Map<
    string,
    { from: number | null; watched: Array<[number, number]>; last: number }
  >();

  /** A video played, paused, was moved or finished (ADR 0039). Positions in milliseconds. */
  video(
    object: { id: string; name: LocalizedText },
    action: 'played' | 'paused' | 'seeked' | 'completed' | 'time',
    positionMs: number,
    lengthMs: number,
    language: string,
  ): void {
    if (this.ended) return;
    const video = this.videos.get(object.id) ?? { from: null, watched: [], last: 0 };
    this.videos.set(object.id, video);
    const close = (to: number) => {
      if (video.from !== null && to > video.from) video.watched.push([video.from, to]);
      video.from = null;
    };
    let fromMs: number | undefined;
    if (action === 'time') {
      video.last = positionMs;
      return;
    }
    if (action === 'played') {
      video.from = positionMs;
    } else if (action === 'seeked') {
      fromMs = video.last;
      const playing = video.from !== null;
      close(video.last);
      if (playing) video.from = positionMs;
    } else {
      close(positionMs);
    }
    video.last = positionMs;
    this.track({
      kind: 'video',
      action,
      objectId: object.id,
      name: object.name,
      positionMs,
      ...(fromMs !== undefined ? { fromMs } : {}),
      lengthMs,
      watched: video.watched.map(([a, b]) => [a, b]),
      language,
      at: new Date(),
    });
  }

  /**
   * Ends the session once; resolves when an adapter that sends over the network has sent.
   * `leaving` when the page is going away (pagehide): nothing after this can be waited for.
   */
  terminate(leaving = false): Promise<void> {
    window.removeEventListener('pagehide', this.onPageHide);
    document.removeEventListener('visibilitychange', this.onVisibility);
    if (!this.ended && this.lastState) this.leave(this.lastState);
    this.ended = true;
    this.toSinks((sink) => sink.flush(true));
    return Promise.resolve(this.lms.terminate(leaving));
  }

  private interaction(
    effect: Extract<Effect, { type: 'answered' }>,
    state: PlayerState,
  ): Interaction | null {
    const question = this.played(state).slides.find(
      (slide) => slide.id === effect.slideId,
    )?.question;
    if (!question) return null;
    const language = languageIdOf(state);
    const answer = interactionAnswer(question, effect, language);
    if (!answer) return null;
    // An added language's own words (ADR 0053); English and Arabic as before.
    const prompt = question.prompt as Record<string, string | undefined>;
    return {
      id: question.reportingId,
      type: INTERACTION_TYPES[question.type],
      ...answer,
      result: effect.correct ? 'correct' : 'incorrect',
      description: prompt[language] || question.prompt.en,
      language,
      timestamp: new Date(),
      latencyMs: Date.now() - this.slideStartedAt,
      weighting: question.points,
    };
  }
}

/**
 * What the learner gave and what was right, as reporting IDs and places. A graded slide
 * (stage V) reports its conditions as the choices: `Q05_1`, `Q05_2`, … by their place, the
 * ones that held as the response; the right answer is all of them, or any one.
 */
/** Each kind of question as the LMS hears it (Phase 5: drag and drop is matching). */
const INTERACTION_TYPES: Record<Question['type'], Interaction['type']> = {
  multipleChoice: 'choice',
  multipleResponse: 'choice',
  graded: 'choice',
  trueFalse: 'true-false',
  dragDrop: 'matching',
  matching: 'matching',
  sequence: 'sequencing',
  textEntry: 'fill-in',
  numeric: 'numeric',
};

function interactionAnswer(
  question: Question,
  effect: Extract<Effect, { type: 'answered' }>,
  language: string,
): Pick<
  Interaction,
  | 'learnerResponse'
  | 'correctResponses'
  | 'responseIndexes'
  | 'correctIndexes'
  | 'responsePairs'
  | 'correctPairs'
  | 'patternLanguage'
> | null {
  const kind = newKindAnswer(question, effect, language);
  if (kind !== undefined) return kind;
  if (question.type === 'graded') {
    const conditions = question.correctWhen?.conditions ?? [];
    const places = conditions.map((_, place) => place);
    const id = (place: number) => `${question.reportingId}_${place + 1}`;
    const held = effect.held ?? [];
    const right = question.correctWhen?.match === 'any' ? places.map((p) => [p]) : [places];
    const patterns = conditions.length ? right : [];
    return {
      learnerResponse: held.map(id),
      responseIndexes: held,
      correctResponses: patterns.map((pattern) => pattern.map(id)),
      correctIndexes: patterns,
    };
  }
  const place = (choiceId: string) => question.choices.findIndex((c) => c.id === choiceId);
  const given = effect.choiceIds.filter((id) => place(id) >= 0);
  if (!given.length) return null;
  const right = rightChoiceIds(question);
  const reporting = (ids: readonly string[]) =>
    ids.map((id) => question.choices[place(id)]?.reportingId ?? '');
  return {
    learnerResponse: reporting(given),
    responseIndexes: given.map(place),
    correctResponses: right.length ? [reporting(right)] : [],
    correctIndexes: right.length ? [right.map(place)] : [],
  };
}

/**
 * Phase 5: the new kinds' answers. Drag and drop and matching report `item.target` pairs of
 * reporting IDs, with places for SCORM 1.2; a sequence, its items in order; text entry, what
 * was typed and the first right answer, in the learner's language if there is one; numeric,
 * the number and the right range. Undefined for the other kinds.
 */
function newKindAnswer(
  question: Question,
  effect: Extract<Effect, { type: 'answered' }>,
  language: string,
): ReturnType<typeof interactionAnswer> | undefined {
  const items = question.choices;
  const targets = question.targets ?? [];
  const pairs = (placed: Record<string, string>) => {
    const list = items.flatMap((item, i): Array<[number, number]> => {
      const target = targets.findIndex((candidate) => candidate.id === placed[item.id]);
      return target >= 0 ? [[i, target]] : [];
    });
    return {
      ids: list.map(([i, t]) => `${items[i]?.reportingId}.${targets[t]?.reportingId}`),
      places: list,
    };
  };
  switch (question.type) {
    case 'dragDrop':
    case 'matching': {
      const given = pairs(effect.placed ?? {});
      const right = pairs(question.pairs ?? {});
      if (!given.ids.length) return null;
      return {
        learnerResponse: given.ids,
        responseIndexes: [],
        correctResponses: right.ids.length ? [right.ids] : [],
        correctIndexes: [],
        responsePairs: given.places,
        correctPairs: right.places,
      };
    }
    case 'sequence': {
      const place = (id: string) => items.findIndex((item) => item.id === id);
      const given = effect.choiceIds.filter((id) => place(id) >= 0);
      if (!given.length) return null;
      return {
        learnerResponse: given.map((id) => items[place(id)]?.reportingId ?? ''),
        responseIndexes: given.map(place),
        correctResponses: [items.map((item) => item.reportingId)],
        correctIndexes: [items.map((_, i) => i)],
      };
    }
    case 'textEntry': {
      const text = (effect.text ?? '').trim();
      if (!text) return null;
      // The learner's language's right answer, else English's, else Arabic's (ADR 0053).
      const answers = (question.answers ?? {}) as Record<string, string[] | undefined>;
      const first =
        [language, 'en', 'ar'].find((each) => answers[each]?.some((answer) => answer.trim())) ??
        language;
      const answer = answers[first]?.find((candidate) => candidate.trim());
      return {
        learnerResponse: [text],
        responseIndexes: [],
        correctResponses: answer ? [[answer]] : [],
        correctIndexes: [],
        patternLanguage: first,
      };
    }
    case 'numeric': {
      const value = parseNumber(effect.text ?? '');
      if (value === null) return null;
      const range = question.numeric;
      return {
        learnerResponse: [String(value)],
        responseIndexes: [],
        correctResponses: range ? [[String(range.from), String(range.to)]] : [],
        correctIndexes: [],
      };
    }
    default:
      return undefined;
  }
}
