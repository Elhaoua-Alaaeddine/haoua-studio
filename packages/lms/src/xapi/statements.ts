import type { LocalizedText } from '@haoua/course-format';
import { scorm2004Pattern, scorm2004Response } from '../scorm2004';
import { isoDuration } from '../time';
import type { NamedChoice, TrackingEvent } from '../tracking';
import { type Agent, type Statement, statementId } from './client';
import { COPY_NAMES } from './copy-names';

/**
 * Statements in both languages (ADR 0039). Every activity is named with a language map
 * (`{"en": …, "ar": …}`) and every statement records the learner's language. IDs come from the
 * course's internal IDs below its IRI, never from titles. Nothing about the learner is sent but
 * the identity the LMS gives: no names, email addresses, typed text, device or location.
 */

export const VERBS = {
  initialized: 'http://adlnet.gov/expapi/verbs/initialized',
  completed: 'http://adlnet.gov/expapi/verbs/completed',
  passed: 'http://adlnet.gov/expapi/verbs/passed',
  failed: 'http://adlnet.gov/expapi/verbs/failed',
  terminated: 'http://adlnet.gov/expapi/verbs/terminated',
  answered: 'http://adlnet.gov/expapi/verbs/answered',
  experienced: 'http://adlnet.gov/expapi/verbs/experienced',
  played: 'https://w3id.org/xapi/video/verbs/played',
  paused: 'https://w3id.org/xapi/video/verbs/paused',
  seeked: 'https://w3id.org/xapi/video/verbs/seeked',
} as const;

const VERB_NAMES: Record<keyof typeof VERBS, string> = {
  initialized: 'initialized',
  completed: 'completed',
  passed: 'passed',
  failed: 'failed',
  terminated: 'terminated',
  answered: 'answered',
  experienced: 'experienced',
  played: 'played',
  paused: 'paused',
  seeked: 'seeked',
};

export const CMI5 = {
  category: 'https://w3id.org/xapi/cmi5/context/categories/cmi5',
  moveOn: 'https://w3id.org/xapi/cmi5/context/categories/moveon',
  sessionId: 'https://w3id.org/xapi/cmi5/context/extensions/sessionid',
  masteryScore: 'https://w3id.org/xapi/cmi5/context/extensions/masteryscore',
} as const;

export const ACTIVITY_TYPES = {
  course: 'http://adlnet.gov/expapi/activities/course',
  interaction: 'http://adlnet.gov/expapi/activities/cmi.interaction',
  slide: 'http://id.tincanapi.com/activitytype/slide',
  video: 'https://w3id.org/xapi/video/activity-type/video',
} as const;

const VIDEO = {
  time: 'https://w3id.org/xapi/video/extensions/time',
  timeFrom: 'https://w3id.org/xapi/video/extensions/time-from',
  timeTo: 'https://w3id.org/xapi/video/extensions/time-to',
  progress: 'https://w3id.org/xapi/video/extensions/progress',
  playedSegments: 'https://w3id.org/xapi/video/extensions/played-segments',
  length: 'https://w3id.org/xapi/video/extensions/length',
} as const;

/**
 * A language map with the course's languages; an empty text is left out. A language a dialect
 * plays in is keyed by the dialect's tag, such as ar-AE, and a package's added languages are
 * keyed by theirs (ADR 0053).
 */
export function languageMap(
  text: LocalizedText,
  fallback = '',
  tags: Partial<Record<string, string>> = {},
): Record<string, string> {
  const map: Record<string, string> = {};
  const ids = ['en', 'ar', ...Object.keys(tags).filter((id) => id !== 'en' && id !== 'ar')];
  for (const language of ids) {
    const value = (text as Record<string, string | undefined>)[language]?.trim();
    if (value) map[tags[language] ?? language] = value;
  }
  if (Object.keys(map).length === 0 && fallback) map.en = fallback;
  return map;
}

/** What every statement of a session shares. */
export interface StatementContext {
  actor: Agent;
  /** The AU's ID from the launch (cmi5), or the course's IRI (an LRS next to SCORM). */
  activityId: string;
  /** The course's IRI, which slides, questions and videos are below. */
  courseIri: string;
  registration?: string;
  /** cmi5's contextTemplate from the launch data, used as it is. */
  template?: Record<string, unknown>;
  /** The masteryScore the LMS gave, for passed and failed. */
  masteryScore?: number | null;
  /**
   * Dialects and added languages (ADR 0053): the tag each language plays under, such as ar-AE,
   * by its id.
   */
  languageTags?: Partial<Record<string, string>>;
}

type Extra = {
  /** cmi5 defined statements carry the cmi5 category; ones with success or completion, moveOn. */
  cmi5?: 'defined' | 'moveOn';
  masteryScore?: boolean;
  language?: string;
  parent?: boolean;
};

function context(base: StatementContext, extra: Extra): Record<string, unknown> {
  const template = (base.template ?? {}) as {
    contextActivities?: Record<string, unknown[]>;
    extensions?: Record<string, unknown>;
  };
  const activities: Record<string, unknown[]> = {};
  for (const [key, list] of Object.entries(template.contextActivities ?? {})) {
    activities[key] = [...list];
  }
  if (extra.cmi5) {
    const category = [...(activities.category ?? []), { id: CMI5.category }];
    if (extra.cmi5 === 'moveOn') category.push({ id: CMI5.moveOn });
    activities.category = category;
  }
  if (extra.parent) activities.parent = [{ id: base.activityId, objectType: 'Activity' }];
  const extensions: Record<string, unknown> = { ...(template.extensions ?? {}) };
  if (extra.masteryScore && typeof base.masteryScore === 'number') {
    extensions[CMI5.masteryScore] = base.masteryScore;
  }
  return {
    ...(base.registration ? { registration: base.registration } : {}),
    ...(Object.keys(activities).length ? { contextActivities: activities } : {}),
    ...(Object.keys(extensions).length ? { extensions } : {}),
    ...(extra.language ? { language: base.languageTags?.[extra.language] ?? extra.language } : {}),
  };
}

function statement(
  base: StatementContext,
  verb: keyof typeof VERBS,
  object: Record<string, unknown>,
  extra: Extra,
  result?: Record<string, unknown>,
  at = new Date(),
): Statement {
  return {
    id: statementId(),
    actor: base.actor,
    verb: { id: VERBS[verb], display: { en: VERB_NAMES[verb] } },
    object,
    ...(result ? { result } : {}),
    context: context(base, extra),
    timestamp: at.toISOString(),
  };
}

const au = (base: StatementContext) => ({ id: base.activityId, objectType: 'Activity' });

/** cmi5's own statements about the AU, in the forms section 9 of the spec requires. */
export const cmi5Statements = {
  initialized: (base: StatementContext) =>
    statement(base, 'initialized', au(base), { cmi5: 'defined' }),
  terminated: (base: StatementContext, durationMs: number) =>
    statement(
      base,
      'terminated',
      au(base),
      { cmi5: 'defined' },
      { duration: isoDuration(durationMs) },
    ),
  completed: (base: StatementContext, durationMs: number) =>
    statement(
      base,
      'completed',
      au(base),
      { cmi5: 'moveOn' },
      { completion: true, duration: isoDuration(durationMs) },
    ),
  /**
   * Passed or failed, with the score as 0 to 100 and scaled; with Detailed reporting, marked
   * when a timed quiz ran out of time (Phase 5).
   */
  judged: (
    base: StatementContext,
    passed: boolean,
    score: number,
    durationMs: number,
    timedOut = false,
  ) =>
    statement(
      base,
      passed ? 'passed' : 'failed',
      au(base),
      { cmi5: 'moveOn', masteryScore: true },
      {
        success: passed,
        score: { scaled: score / 100, raw: Math.round(score), min: 0, max: 100 },
        duration: isoDuration(durationMs),
        ...(timedOut ? { extensions: { [timeRanOutIri(base.courseIri)]: true } } : {}),
      },
    ),
};

/**
 * Phase 5: the mark on a result whose timed quiz ran out of time, on the company's domain like
 * the course's own ID (`https://<domain>/xapi/extensions/time-ran-out`).
 */
export function timeRanOutIri(courseIri: string): string {
  return courseIri.replace(/\/xapi\/courses\/.*$/, '/xapi/extensions/time-ran-out');
}

/** The ID of something below the course: a slide, question or video, by its internal ID. */
export function childIri(courseIri: string, kind: 'slides' | 'questions' | 'videos', id: string) {
  return `${courseIri}/${kind}/${encodeURIComponent(id)}`;
}

const seconds = (ms: number) => Math.round(ms / 10) / 100;

/**
 * The category that marks a statement as a copy of what the LMS recorded (ADR 0039, 24 Nov),
 * on the company's domain like the course: `https://<TrackingDomain>/xapi/categories/lms-copy`.
 */
export function copyCategory(courseIri: string) {
  return {
    id: `${courseIri.split('/xapi/')[0]}/xapi/categories/lms-copy`,
    objectType: 'Activity',
    definition: { name: COPY_NAMES.name, description: COPY_NAMES.description },
  };
}

/**
 * Copies, for an LRS next to the LMS, of what the LMS was told about the result: completed, then
 * passed or failed with the score when a result slide reports. Each is marked with
 * `copyCategory`, so the client's LRS holds everything in one place without passing for the
 * record, which the LMS keeps.
 */
export function copyStatements(
  base: StatementContext,
  event: Extract<TrackingEvent, { kind: 'result' }>,
): Statement[] {
  const course = {
    id: base.courseIri,
    objectType: 'Activity',
    definition: {
      type: ACTIVITY_TYPES.course,
      name: languageMap(event.title, base.courseIri, base.languageTags),
    },
  };
  const copy = (verb: keyof typeof VERBS, result: Record<string, unknown>) => {
    const made = statement(base, verb, course, { language: event.language }, result, event.at);
    const context = made.context as { contextActivities?: Record<string, unknown[]> };
    const activities = context.contextActivities ?? {};
    activities.category = [...(activities.category ?? []), copyCategory(base.courseIri)];
    context.contextActivities = activities;
    return made;
  };
  const copies = [copy('completed', { completion: true })];
  if (event.passed !== null) {
    const score = event.score ?? 0;
    copies.push(
      copy(event.passed ? 'passed' : 'failed', {
        success: event.passed,
        completion: true,
        score: { scaled: score / 100, raw: Math.round(score), min: 0, max: 100 },
        ...(event.timedOut ? { extensions: { [timeRanOutIri(base.courseIri)]: true } } : {}),
      }),
    );
  }
  return copies;
}

/** A tracking event as a statement ("cmi5 allowed": no cmi5 category), or null for none. */
export function eventStatement(base: StatementContext, event: TrackingEvent): Statement | null {
  // cmi5 sends its own completed, passed and failed; copies are for an LRS (copyStatements).
  if (event.kind === 'reachedEnd' || event.kind === 'result') return null;
  if (event.kind === 'answered') {
    const { interaction } = event;
    const named = (list: NamedChoice[]) =>
      list.map((choice) => ({
        id: choice.id,
        description: languageMap(choice.name, choice.id, base.languageTags),
      }));
    // xAPI's components for each interaction type: choices, or (matching) sources and targets.
    const components =
      interaction.type === 'true-false' ||
      interaction.type === 'fill-in' ||
      interaction.type === 'numeric'
        ? {}
        : interaction.type === 'matching'
          ? { source: named(event.choices), target: named(event.targets ?? []) }
          : { choices: named(event.choices) };
    return statement(
      base,
      'answered',
      {
        id: childIri(base.courseIri, 'questions', event.slideId),
        objectType: 'Activity',
        definition: {
          type: ACTIVITY_TYPES.interaction,
          name: languageMap(event.prompt, interaction.id, base.languageTags),
          interactionType: interaction.type,
          ...components,
          ...(interaction.correctResponses.length
            ? {
                correctResponsesPattern: interaction.correctResponses.map((pattern) =>
                  scorm2004Pattern(interaction, pattern),
                ),
              }
            : {}),
        },
      },
      { language: interaction.language, parent: true },
      {
        success: interaction.result === 'correct',
        response: scorm2004Response(interaction),
        duration: isoDuration(interaction.latencyMs),
      },
      interaction.timestamp,
    );
  }
  if (event.kind === 'slideLeft') {
    return statement(
      base,
      'experienced',
      {
        id: childIri(base.courseIri, 'slides', event.slideId),
        objectType: 'Activity',
        definition: {
          type: ACTIVITY_TYPES.slide,
          name: languageMap(event.title, event.slideId, base.languageTags),
        },
      },
      { language: event.language, parent: true },
      { duration: isoDuration(event.durationMs) },
      event.at,
    );
  }
  if (event.kind === 'scenarioChoice') {
    return statement(
      base,
      'answered',
      {
        id: `${childIri(base.courseIri, 'slides', event.slideId)}/choice`,
        objectType: 'Activity',
        definition: {
          type: ACTIVITY_TYPES.interaction,
          name: languageMap(event.title, event.slideId, base.languageTags),
          interactionType: 'choice',
          choices: event.choices.map((choice) => ({
            id: choice.id,
            description: languageMap(choice.name, choice.id, base.languageTags),
          })),
        },
      },
      { language: event.language, parent: true },
      { response: event.choice.id },
      event.at,
    );
  }
  // Video, in the xAPI Video Profile's terms.
  const verb = event.action === 'completed' ? 'completed' : event.action;
  const watched = event.watched
    .map(([from, to]) => `${seconds(from)}[.]${seconds(to)}`)
    .join('[,]');
  const watchedMs = event.watched.reduce((sum, [from, to]) => sum + Math.max(0, to - from), 0);
  const progress = event.lengthMs > 0 ? Math.min(1, watchedMs / event.lengthMs) : 0;
  const extensions: Record<string, unknown> =
    event.action === 'seeked'
      ? { [VIDEO.timeFrom]: seconds(event.fromMs ?? 0), [VIDEO.timeTo]: seconds(event.positionMs) }
      : { [VIDEO.time]: seconds(event.positionMs) };
  if (event.action !== 'played' && event.action !== 'seeked') {
    extensions[VIDEO.playedSegments] = watched;
    extensions[VIDEO.progress] = Math.round(progress * 1000) / 1000;
  }
  const result: Record<string, unknown> = { extensions };
  if (event.action === 'completed') result.completion = true;
  const video = statement(
    base,
    verb,
    {
      id: childIri(base.courseIri, 'videos', event.objectId),
      objectType: 'Activity',
      definition: {
        type: ACTIVITY_TYPES.video,
        name: languageMap(event.name, event.objectId, base.languageTags),
      },
    },
    { language: event.language, parent: true },
    result,
    event.at,
  );
  const ctx = video.context as { extensions?: Record<string, unknown> };
  ctx.extensions = { ...(ctx.extensions ?? {}), [VIDEO.length]: seconds(event.lengthMs) };
  return video;
}
