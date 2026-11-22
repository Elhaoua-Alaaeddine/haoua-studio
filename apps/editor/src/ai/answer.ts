import {
  type CourseDoc,
  changedSlides,
  exportOutline,
  messagesForAssistant,
  type Outline,
  type OutlineContext,
  type OutlinePlan,
  parseOutline,
  planOutline,
  readClientCopy,
  toCourseJson,
} from '@haoua/schema';
import { t } from '../i18n';
import type { AiAnswer, AiRequest, AiSettings } from '../platform/platform';

/**
 * The window's answers to AI apps (stage P, ADR 0037). Every request is checked in the same
 * order: the setting is on; the author has allowed this app (asked once, by the name it
 * reports); a project is open when the tool needs one; and the project's client allows AI
 * assistants. Reading and checking use the outline code (stage O). Nothing changes without the
 * author: building opens Haoua's own review, a new project opens New project.
 */
export interface AnswerContext {
  settings(): Promise<AiSettings>;
  /** Asks the author whether this app may use Haoua, and remembers the answer. */
  allow(client: string): Promise<boolean>;
  /** The open project's course, if any. */
  course(): CourseDoc | null;
  outlineContext(course: CourseDoc): Promise<OutlineContext>;
  guide(course: CourseDoc): string;
  /** Opens the review of a checked outline; resolves with what to tell the app. */
  review(client: string, text: string): Promise<string>;
  /** Opens New project for this outline; resolves with what to tell the app. */
  newProject(client: string, outline: Outline): Promise<string>;
}

const ok = (text: string): AiAnswer => ({ status: 'ok', text });
const refused = (text: string): AiAnswer => ({ status: 'refused', text });
const unavailable = (): AiAnswer => ({ status: 'unavailable', text: t('ai.openHaoua') });

/** The client's profile rules AI assistants out of this course. */
export function aiRefusedFor(course: CourseDoc): boolean {
  return readClientCopy(course.roots.settings)?.aiAllowed === false;
}

/** What a check says, in words for the assistant. */
export function checkedText(plan: OutlinePlan): string {
  const messages = messagesForAssistant(plan);
  if (plan.problems.length > 0) return messages;
  const count = changedSlides(plan).length;
  const ready = t('ai.checkReady', { count });
  return messages ? `${ready}\n\n${messages}` : ready;
}

function outlineText(request: AiRequest): string | null {
  const value = request.arguments.outline;
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') return JSON.stringify(value);
  return null;
}

export async function answerAiRequest(
  request: AiRequest,
  context: AnswerContext,
): Promise<AiAnswer> {
  const settings = await context.settings();
  if (!settings.enabled) return refused(t('ai.turnedOff'));
  const decided = settings.apps[request.client];
  const allowed = decided ?? (await context.allow(request.client));
  if (!allowed) return refused(t('ai.notAllowed', { client: request.client }));

  if (request.tool === 'new_project_from_outline') {
    const text = outlineText(request);
    const parsed = text === null ? null : parseOutline(text);
    if (!parsed || 'problem' in parsed) {
      return ok(parsed && 'problem' in parsed ? parsed.problem.text : t('ai.sendOutline'));
    }
    const outline = parsed.outline as Outline;
    const withScript = Array.isArray(outline?.slides)
      ? outline.slides.filter((slide) => Array.isArray(slide.script) && slide.script.length > 0)
      : [];
    if (withScript.length === 0) return ok(t('ai.newProjectNeedsScript'));
    return ok(await context.newProject(request.client, outline));
  }

  const course = context.course();
  if (!course) return unavailable();
  if (aiRefusedFor(course)) return refused(t('ai.clientRefuses'));

  switch (request.tool) {
    case 'get_authoring_guide':
      return ok(context.guide(course));
    case 'get_course_outline': {
      const current = toCourseJson(course.doc, { resolveDetails: false });
      return ok(JSON.stringify(exportOutline(course, current), null, 1));
    }
    case 'check_outline':
    case 'import_outline': {
      const text = outlineText(request);
      if (text === null) return ok(t('ai.sendOutline'));
      const parsed = parseOutline(text);
      if ('problem' in parsed) return ok(parsed.problem.text);
      const plan = planOutline(parsed.outline, await context.outlineContext(course));
      const checked = checkedText(plan);
      // The author reviews only an outline Haoua would build as it stands: problems, and texts
      // not found in the script, go back to the app to fix first.
      const unfinished = plan.problems.length > 0 || plan.misses.length > 0;
      if (request.tool === 'check_outline' || unfinished) return ok(checked);
      if (changedSlides(plan).length === 0) return ok(t('ai.nothingToBuild'));
      return ok(await context.review(request.client, text));
    }
    default:
      return refused(t('ai.noSuchTool', { tool: request.tool }));
  }
}
