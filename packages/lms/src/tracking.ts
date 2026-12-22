import type { LocalizedText, ReportingLevel } from '@haoua/course-format';
import type { Interaction } from './adapter';

/**
 * How much a course reports about a learner (ADR 0039). Standard is what SCORM reports:
 * sessions, completion, pass or fail, the score and quiz answers. Detailed adds slides seen with
 * the time spent on each, scenario choices and video progress. Neither ever sends names, email
 * addresses, text the learner types, or device or location details.
 */
export type { ReportingLevel };

export const REPORTING_LEVELS: readonly ReportingLevel[] = ['standard', 'detailed'];

/** A choice as reported: its ASCII reporting ID and its words in both languages. */
export interface NamedChoice {
  id: string;
  name: LocalizedText;
}

/**
 * What happened in the course, as the tracking layer (stage 4A) passes it on. Adapters that
 * report more than SCORM (cmi5) and an LRS next to SCORM (stage 4E) turn these into
 * statements; SCORM adapters don't take them, so what SCORM receives is unchanged.
 */
export type TrackingEvent =
  /** A question was submitted: the same interaction SCORM gets, with every name in both languages. */
  | {
      kind: 'answered';
      slideId: string;
      interaction: Interaction;
      prompt: LocalizedText;
      choices: NamedChoice[];
      /** Phase 5, matching: the targets, as the choices are the items. */
      targets?: NamedChoice[];
    }
  /** The learner reached the course's last slide (cmi5 completes a course with no result there). */
  | { kind: 'reachedEnd' }
  /**
   * What the LMS was just told about the result: completed, and passed or failed with the score
   * when a result slide reports (both null for a cmi5 course with no result, completed at its
   * last slide). An LRS next to the LMS gets a copy (ADR 0039, 24 Nov); the LMS keeps the record.
   */
  | {
      kind: 'result';
      passed: boolean | null;
      /** 0 to 100. */
      score: number | null;
      /** Phase 5: the quiz's time ran out. */
      timedOut?: boolean;
      /** The course's title, which names the course in the copy. */
      title: LocalizedText;
      /** English, Arabic or an added language (ADR 0053). */
      language: string;
      at: Date;
    }
  /** The learner left a slide (another slide, or the course): how long they were on it. */
  | {
      kind: 'slideLeft';
      slideId: string;
      title: LocalizedText;
      durationMs: number;
      /** English, Arabic or an added language (ADR 0053). */
      language: string;
      at: Date;
    }
  /** On a scenario slide, the learner chose one of its options (a button that opens a layer). */
  | {
      kind: 'scenarioChoice';
      slideId: string;
      title: LocalizedText;
      choice: NamedChoice;
      choices: NamedChoice[];
      /** English, Arabic or an added language (ADR 0053). */
      language: string;
      at: Date;
    }
  /** A video played, paused, was moved or finished. Positions in milliseconds. */
  | {
      kind: 'video';
      action: 'played' | 'paused' | 'seeked' | 'completed';
      objectId: string;
      name: LocalizedText;
      positionMs: number;
      /** Where a seek started. */
      fromMs?: number;
      lengthMs: number;
      /** The parts watched so far in this session, as [from, to] pairs. */
      watched: Array<[number, number]>;
      /** English, Arabic or an added language (ADR 0053). */
      language: string;
      at: Date;
    };

/** The events only Detailed reporting sends; the rest are Standard. */
export function isDetailed(event: TrackingEvent): boolean {
  return event.kind !== 'answered' && event.kind !== 'reachedEnd' && event.kind !== 'result';
}

/** Whether a course at `level` reports `event`. */
export function reports(level: ReportingLevel, event: TrackingEvent): boolean {
  return level === 'detailed' || !isDetailed(event);
}

/** Somewhere besides the LMS that takes the course's events: an LRS next to SCORM (stage 4E). */
export interface TrackingSink {
  track(event: TrackingEvent): void;
  /** Sends what is waiting; `closing` when the page is going away. */
  flush(closing: boolean): void;
}
