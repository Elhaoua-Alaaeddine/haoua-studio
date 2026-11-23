import { type Agent, XapiClient } from '../xapi/client';

/**
 * cmi5 launch (ADR 0039, spec sections 8, 10 and 11): read the launch URL, get the one-time
 * authorization token, then the LMS's launch data, the learner's preferences and our resume
 * document. The token stays in the client's memory: never in storage, the resume data or a log.
 */

export interface LaunchParams {
  endpoint: string;
  fetchUrl: string;
  actor: Agent;
  registration: string;
  activityId: string;
}

export type LaunchMode = 'Normal' | 'Browse' | 'Review';

export interface LaunchData {
  contextTemplate: Record<string, unknown>;
  launchMode: LaunchMode;
  moveOn: string | null;
  masteryScore: number | null;
  returnURL: string | null;
}

/** What we keep in the State API for a registration: resume data and what was reported. */
export interface ResumeDocument {
  resume: string | null;
  completed: boolean;
  passed: boolean;
  score: number | null;
}

export const RESUME_STATE_ID = 'haoua.resume';
export const LAUNCH_DATA_STATE_ID = 'LMS.LaunchData';
export const PREFERENCES_PROFILE_ID = 'cmi5LearnerPreferences';

export interface Cmi5Session {
  params: LaunchParams;
  client: XapiClient;
  launchData: LaunchData;
  languagePreference: string | null;
  audioPreference: 'on' | 'off' | null;
  saved: ResumeDocument | null;
}

/** Why a launch failed, for the learner's message: a reload, or anything else. */
export type LaunchFailure = 'notCmi5' | 'sessionUsed' | 'unavailable';

/** The five name/value pairs an LMS adds to the launch URL, or null when one is missing. */
export function readLaunchParams(search: string): LaunchParams | null {
  const query = new URLSearchParams(search);
  const endpoint = query.get('endpoint');
  const fetchUrl = query.get('fetch');
  const actorText = query.get('actor');
  const registration = query.get('registration');
  const activityId = query.get('activityId');
  if (!endpoint || !fetchUrl || !actorText || !registration || !activityId) return null;
  try {
    const actor = JSON.parse(actorText) as Agent;
    if (!actor?.account?.homePage || !actor.account.name) return null;
    return { endpoint, fetchUrl, actor, registration, activityId };
  } catch {
    return null;
  }
}

/** The pieces of the State API's key for this learner, AU and registration. */
export function stateParams(params: LaunchParams, stateId: string) {
  return {
    stateId,
    activityId: params.activityId,
    agent: JSON.stringify(params.actor),
    registration: params.registration,
  };
}

function readLaunchData(value: unknown): LaunchData | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as Record<string, unknown>;
  const mode = data.launchMode;
  const launchMode: LaunchMode = mode === 'Browse' || mode === 'Review' ? mode : 'Normal';
  const mastery = typeof data.masteryScore === 'number' ? data.masteryScore : null;
  return {
    contextTemplate:
      data.contextTemplate && typeof data.contextTemplate === 'object'
        ? (data.contextTemplate as Record<string, unknown>)
        : {},
    launchMode,
    moveOn: typeof data.moveOn === 'string' ? data.moveOn : null,
    masteryScore: mastery !== null && mastery >= 0 && mastery <= 1 ? mastery : null,
    returnURL: typeof data.returnURL === 'string' && data.returnURL ? data.returnURL : null,
  };
}

function readResume(value: unknown): ResumeDocument | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as Record<string, unknown>;
  return {
    resume: typeof data.resume === 'string' ? data.resume : null,
    completed: data.completed === true,
    passed: data.passed === true,
    score: typeof data.score === 'number' ? data.score : null,
  };
}

/** Starts a cmi5 session, or says why it couldn't. */
export async function startCmi5(
  search: string,
  fetcher: typeof fetch = (...args) => fetch(...args),
): Promise<Cmi5Session | LaunchFailure> {
  const params = readLaunchParams(search);
  if (!params) return 'notCmi5';
  let token: string;
  try {
    // The one-time fetch URL: POST, once (spec 8.2). A second call, after a reload, is refused.
    const response = await fetcher(params.fetchUrl, { method: 'POST', cache: 'no-store' });
    const body = (await response.json()) as Record<string, unknown>;
    const value = body['auth-token'];
    if (typeof value !== 'string' || !value) {
      return body['error-code'] === '1' || body['error-code'] === 1 ? 'sessionUsed' : 'unavailable';
    }
    token = value;
  } catch {
    return 'unavailable';
  }
  const client = new XapiClient(params.endpoint, `Basic ${token}`, fetcher);
  try {
    const [launch, preferences, saved] = await Promise.all([
      client.getDocument('activities/state', stateParams(params, LAUNCH_DATA_STATE_ID)),
      client
        .getDocument('agents/profile', {
          agent: JSON.stringify(params.actor),
          profileId: PREFERENCES_PROFILE_ID,
        })
        .catch(() => null),
      client
        .getDocument('activities/state', stateParams(params, RESUME_STATE_ID))
        .catch(() => null),
    ]);
    const launchData = readLaunchData(launch);
    if (!launchData) return 'unavailable';
    const prefs = (preferences ?? {}) as Record<string, unknown>;
    const audio = prefs.audioPreference;
    return {
      params,
      client,
      launchData,
      languagePreference:
        typeof prefs.languagePreference === 'string' ? prefs.languagePreference : null,
      audioPreference: audio === 'on' || audio === 'off' ? audio : null,
      saved: readResume(saved),
    };
  } catch {
    return 'unavailable';
  }
}

/** The learner's first preferred language the course has, from cmi5's comma-separated list. */
export function firstLanguage(preference: string | null): string | null {
  return preference?.split(',')[0]?.trim() || null;
}
