import type { RichText } from '@haoua/course-format';
import { CourseDoc, exportOutline, type Outline, sequentialIds, toCourseJson } from '@haoua/schema';
import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import type { AiAnswer, AiRequest, AiSettings } from '../platform/platform';
import { type AnswerContext, answerAiRequest } from './answer';
import { seedFromOutline } from './seed';

// Synthetic course text only.
const para = (text: string): RichText => [{ type: 'paragraph', content: [{ type: 'text', text }] }];

function scriptedCourse() {
  const course = new CourseDoc(new Y.Doc(), { newId: sequentialIds('a') });
  course.initialize({ title: { en: 'Account safety', ar: 'أمان الحساب' } });
  const slideId = course.addSlide({ title: { en: 'Desk habits', ar: 'عادات المكتب' } });
  course.addSegment(slideId, {
    kind: 'point',
    text: { en: para('Lock your screen.'), ar: para('اقفل شاشتك.') },
  });
  return { course, slideId };
}

function context({
  settings: chosen,
  ...overrides
}: Partial<Omit<AnswerContext, 'settings'>> & { settings?: AiSettings } = {}) {
  const settings: AiSettings = chosen ?? { enabled: true, apps: { 'Test app': true } };
  const { course } = scriptedCourse();
  return {
    settings: async () => settings,
    allow: vi.fn(async () => true),
    course: () => course,
    outlineContext: async (doc: CourseDoc) => ({
      course: doc,
      icons: new Set(['lock']),
      illustrations: new Set<string>(),
    }),
    guide: () => 'THE GUIDE',
    review: vi.fn(async () => 'BUILT'),
    newProject: vi.fn(async () => 'NEW PROJECT'),
    ...overrides,
  } satisfies AnswerContext;
}

const ask = (tool: string, args: Record<string, unknown> = {}, client = 'Test app'): AiRequest => ({
  id: 1,
  tool,
  arguments: args,
  client,
});

/** The open course's outline with its one slide laid out from its script. */
function designed(course: CourseDoc, text = 'Lock your screen.'): string {
  const outline = exportOutline(course, toCourseJson(course.doc, { resolveDetails: false }));
  const slide = outline.slides[0];
  if (!slide) throw new Error('no slide');
  slide.layout = 'titleAndBody';
  slide.points = [{ en: text, ar: 'اقفل شاشتك.' }];
  return JSON.stringify(outline);
}

describe('answering AI apps (stage P)', () => {
  it('refuses everything while AI assistants are off', async () => {
    const ctx = context({ settings: { enabled: false, apps: {} } });
    const answer = await answerAiRequest(ask('get_authoring_guide'), ctx);
    expect(answer.status).toBe('refused');
    expect(ctx.allow).not.toHaveBeenCalled();
  });

  it('asks the author once about a new app, and refuses an app they turned down', async () => {
    const ctx = context({ settings: { enabled: true, apps: {} } });
    expect(await answerAiRequest(ask('get_authoring_guide', {}, 'New app'), ctx)).toEqual({
      status: 'ok',
      text: 'THE GUIDE',
    });
    expect(ctx.allow).toHaveBeenCalledWith('New app');
    const turnedDown = context({ settings: { enabled: true, apps: { 'Other app': false } } });
    const answer = await answerAiRequest(ask('get_authoring_guide', {}, 'Other app'), turnedDown);
    expect(answer.status).toBe('refused');
    expect(answer.text).toContain('Other app');
    expect(turnedDown.allow).not.toHaveBeenCalled();
  });

  it('needs an open project for the course, and respects a client that rules AI out', async () => {
    expect(
      (await answerAiRequest(ask('get_course_outline'), context({ course: () => null }))).status,
    ).toBe('unavailable');
    const { course } = scriptedCourse();
    course.roots.settings.set('client', { id: 'c1', name: 'Client', version: 1, aiAllowed: false });
    const answer = await answerAiRequest(
      ask('get_course_outline'),
      context({ course: () => course }),
    );
    expect(answer.status).toBe('refused');
    expect(answer.text).toContain('doesn’t allow AI assistants');
  });

  it('gives the course as an outline with its script', async () => {
    const answer: AiAnswer = await answerAiRequest(ask('get_course_outline'), context());
    const outline = JSON.parse(answer.text) as Outline;
    expect(outline.format).toBe('haoua-outline');
    expect(outline.slides[0]?.script?.[0]?.en).toBe('Lock your screen.');
  });

  it('checks an outline, and builds only through the author’s review', async () => {
    const ctx = context();
    const course = ctx.course() as CourseDoc;
    const checked = await answerAiRequest(ask('check_outline', { outline: designed(course) }), ctx);
    expect(checked.text).toContain('No problems found');
    // Words not from the script (Session 3): the check lists them as changes the author
    // approves, and importing goes to the author's review.
    const invented = await answerAiRequest(
      ask('check_outline', { outline: designed(course, 'Always lock your PC.') }),
      ctx,
    );
    expect(invented.text).toContain('These are changes beyond the defaults.');
    expect(invented.text).toContain(
      'Words not from the script: Slide 1, point 1 (English): "Always lock your PC."',
    );
    // What Haoua won't build goes back to the app, and nothing is offered for review.
    const asked = JSON.parse(designed(course));
    asked.slides[0].kind = 'question';
    delete asked.slides[0].points;
    const unbuilt = await answerAiRequest(
      ask('import_outline', { outline: JSON.stringify(asked) }),
      ctx,
    );
    expect(unbuilt.text).toContain('"kind" is "question", but the slide has no question marked');
    expect(ctx.review).not.toHaveBeenCalled();
    // A good outline goes to the review; the app hears what the author did.
    const built = await answerAiRequest(ask('import_outline', { outline: designed(course) }), ctx);
    expect(built).toEqual({ status: 'ok', text: 'BUILT' });
    expect(ctx.review).toHaveBeenCalledWith('Test app', expect.any(String));
  });

  it('starts a new project only from an outline that carries its script', async () => {
    const ctx = context({ course: () => null });
    const empty = { format: 'haoua-outline', version: 1, slides: [{ layout: 'titleAndBody' }] };
    expect(
      (await answerAiRequest(ask('new_project_from_outline', { outline: empty }), ctx)).text,
    ).toContain('"script"');
    const withScript = {
      ...empty,
      slides: [
        { layout: 'titleAndBody', script: [{ code: 'S02_01', en: 'Lock it.', ar: 'اقفله.' }] },
      ],
    };
    expect(
      await answerAiRequest(ask('new_project_from_outline', { outline: withScript }), ctx),
    ).toEqual({
      status: 'ok',
      text: 'NEW PROJECT',
    });
  });
});

describe('a new project from an outline', () => {
  it('makes a slide with its script for each content slide, and points the outline at it', () => {
    const course = new CourseDoc(new Y.Doc(), { newId: sequentialIds('n') });
    course.initialize({ title: { en: 'New', ar: '' } });
    const { outline, skipped } = seedFromOutline(course, {
      format: 'haoua-outline',
      version: 1,
      slides: [
        {
          layout: 'titleAndBody',
          slideTitle: { en: 'Desk habits', ar: 'عادات المكتب' },
          script: [{ code: 'S02_01', en: 'Lock your screen.\nEvery time.', ar: 'اقفل شاشتك.' }],
        },
        { layout: 'titleAndBody' },
      ],
    });
    expect(skipped).toBe(1);
    expect(outline.slides).toHaveLength(1);
    const id = outline.slides[0]?.id as string;
    expect(course.slideIds()).toContain(id);
    const segments = course.segments(id);
    expect(segments).toHaveLength(1);
    expect(segments[0]?.text.en).toHaveLength(2);
  });
});
