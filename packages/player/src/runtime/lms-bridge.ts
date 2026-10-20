import { type Course, LANGUAGES, type Language } from '@haoua/course-format';
import {
  type HeldResult,
  type Interaction,
  type LmsAdapter,
  matchLanguage,
  NOTHING_HELD,
} from '@haoua/lms';
import type { Effect } from './interpreter';
import { decodeResume, encodeResume } from './resume';
import type { PlayerState } from './state';

/**
 * Connects the player to an LMS: starting language and saved state on launch, suspend data as
 * the learner goes, interactions and Passed/Failed results, and a safe exit: commit when the
 * page is hidden, terminate exactly once when it goes away.
 */
export class LmsBridge {
  private lastSaved = '';
  /** The best the LMS holds or has been told: never lowered (ADR 0006). */
  private best: HeldResult = NOTHING_HELD;
  private slideStartedAt = Date.now();
  private readonly onPageHide = () => this.terminate();
  private readonly onVisibility = () => {
    if (document.visibilityState === 'hidden') this.lms.commit();
  };

  constructor(
    private readonly course: Course,
    private readonly lms: LmsAdapter,
  ) {}

  /** Starts the LMS session. Returns the learner's language and any state to resume. */
  start(): { language: Language | undefined; saved: PlayerState | null } {
    const init = this.lms.initialize();
    this.best = init.held;
    const language = matchLanguage(init.learnerLanguage, LANGUAGES) ?? undefined;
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

  /** Saves the state for resume when it changed; commits when the learner reaches a new slide. */
  save(state: PlayerState, previous: PlayerState): void {
    const data = encodeResume(this.course, state);
    if (data !== this.lastSaved) {
      this.lms.setResume(data);
      this.lastSaved = data;
    }
    if (state.slideIndex !== previous.slideIndex) {
      this.slideStartedAt = Date.now();
      this.lms.commit();
    }
  }

  report(effect: Effect, state: PlayerState): void {
    if (effect.type === 'answered') {
      const interaction = this.interaction(effect, state);
      if (interaction) this.lms.recordInteraction(interaction);
      this.lms.commit();
    } else if (effect.type === 'resultsSubmitted') {
      // The best result counts: a passed learner who retakes the quiz stays passed, and the
      // score reported is never lower than one reported before.
      const score = Math.max(effect.score, this.best.score ?? 0);
      const passed = effect.passed || this.best.passed;
      this.best = { completed: true, passed, score };
      this.lms.setScore({ raw: score, min: 0, max: 100, scaled: score / 100 });
      this.lms.setCompletion('completed', passed ? 'passed' : 'failed');
      this.lms.commit();
    }
  }

  terminate(): void {
    window.removeEventListener('pagehide', this.onPageHide);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.lms.terminate();
  }

  private interaction(
    effect: Extract<Effect, { type: 'answered' }>,
    state: PlayerState,
  ): Interaction | null {
    const question = this.course.slides.find((slide) => slide.id === effect.slideId)?.question;
    const chosen = question?.choices.find((choice) => choice.id === effect.choiceId);
    const correct = question?.choices.find((choice) => choice.id === question.correctChoiceId);
    if (!question || !chosen) return null;
    return {
      id: question.reportingId,
      type: question.type === 'trueFalse' ? 'true-false' : 'choice',
      learnerResponse: chosen.reportingId,
      correctResponse: correct?.reportingId ?? '',
      responseIndex: question.choices.indexOf(chosen),
      correctIndex: correct ? question.choices.indexOf(correct) : null,
      result: effect.correct ? 'correct' : 'incorrect',
      description: question.prompt[state.language] || question.prompt.en,
      language: state.language,
      timestamp: new Date(),
      latencyMs: Date.now() - this.slideStartedAt,
      weighting: question.points,
    };
  }
}
