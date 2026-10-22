import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { CourseDoc } from './course-doc';
import { DEFAULT_SETTINGS } from './defaults';
import { toCourseJson } from './export';
import { isEntityId } from './ids';
import { readLocalized } from './localized';
import { getEntity, getString, type YEntity } from './roots';
import { newTestCourse } from './test-utils';
import { SCHEMA_VERSION } from './version';

describe('initialize', () => {
  it('records the schema version, course ID and default settings', () => {
    const { course } = newTestCourse();
    const { meta, settings } = course.roots;
    expect(meta.get('schemaVersion')).toBe(SCHEMA_VERSION);
    expect(meta.get('courseId')).toBe('course000001');
    expect(settings.get('stage')).toEqual({ width: 1280, height: 720 });
    expect(settings.get('numerals')).toBe('latn');
    expect(settings.get('fonts')).toEqual(DEFAULT_SETTINGS.fonts);
    expect(readLocalized(getEntity(settings, 'title'))).toEqual({
      en: 'Phishing basics',
      ar: 'أساسيات التصيّد',
    });
  });

  it('refuses to set up a course twice', () => {
    const { course } = newTestCourse();
    expect(() => course.initialize({ title: {} })).toThrow(/already been set up/);
  });

  it('uses random entity IDs by default', () => {
    const course = new CourseDoc(new Y.Doc());
    course.initialize({ title: { en: 'Course' } });
    expect(isEntityId(course.roots.meta.get('courseId'))).toBe(true);
    expect(isEntityId(course.addSlide())).toBe(true);
  });
});

describe('slides', () => {
  it('appends slides and inserts at a position', () => {
    const { course } = newTestCourse();
    const first = course.addSlide({ title: { en: 'First' } });
    const second = course.addSlide({ title: { en: 'Second' } });
    const between = course.addSlide({ title: { en: 'Between' }, index: 1 });
    expect(course.slideIds()).toEqual([first, between, second]);
  });

  it('gives every slide a base layer, an empty layer list and a duration', () => {
    const { course } = newTestCourse();
    const id = course.addSlide();
    expect(isEntityId(course.baseLayerId(id))).toBe(true);
    expect(course.layerIds(id)).toEqual([]);
    expect(course.slide(id).get('durationMs')).toBe(5000);
  });

  it('starts each slide kind with its Storyline-style default trigger', () => {
    const { course } = newTestCourse();
    const triggerOf = (slideId: string) => {
      const base = course.baseLayerId(slideId);
      const [triggerId] = course.triggerIds(slideId, base);
      return getEntity(
        getEntity(course.layer(slideId, base), 'triggers') as YEntity,
        triggerId ?? '',
      );
    };
    const content = triggerOf(course.addSlide({ kind: 'content' }));
    expect(content?.get('event')).toEqual({
      type: 'click',
      target: { kind: 'player', button: 'next' },
    });
    expect(content?.get('actions')).toEqual([{ type: 'jumpToSlide', target: { kind: 'next' } }]);
    expect(triggerOf(course.addSlide({ kind: 'question' }))?.get('actions')).toEqual([
      { type: 'submitAnswer' },
    ]);
    expect(triggerOf(course.addSlide({ kind: 'result' }))?.get('event')).toEqual({
      type: 'timelineStart',
    });
  });

  it('can start without a default trigger', () => {
    const { course } = newTestCourse();
    const id = course.addSlide({ defaultTrigger: false });
    expect(course.triggerIds(id, course.baseLayerId(id))).toEqual([]);
  });

  it('moves and removes slides', () => {
    const { course } = newTestCourse();
    const [a, b, c] = [course.addSlide(), course.addSlide(), course.addSlide()];
    course.moveSlide(c, 0);
    expect(course.slideIds()).toEqual([c, a, b]);
    course.removeSlide(a);
    expect(course.slideIds()).toEqual([c, b]);
    expect(() => course.slide(a)).toThrow(/no longer exists/);
  });
});

describe('layers and objects', () => {
  it('keeps named layers and objects in order', () => {
    const { course } = newTestCourse();
    const slide = course.addSlide();
    const feedback = course.addLayer(slide, 'Feedback');
    const tip = course.addLayer(slide, 'Tip');
    expect(course.layerIds(slide)).toEqual([feedback, tip]);
    expect(getString(course.layer(slide, tip), 'name')).toBe('Tip');

    const back = course.addObject(slide, feedback, {
      type: 'shape',
      name: 'Panel',
      rect: { x: 0, y: 0, width: 100, height: 100 },
    });
    const front = course.addObject(slide, feedback, {
      type: 'text',
      name: 'Message',
      rect: { x: 10, y: 10, width: 80, height: 40 },
    });
    expect(course.objectIds(slide, feedback)).toEqual([back, front]);
    expect(course.objectIds(slide, course.baseLayerId(slide))).toEqual([]);
  });

  it('applies type defaults and merges style overrides', () => {
    const { course } = newTestCourse();
    const slide = course.addSlide();
    const base = course.baseLayerId(slide);
    const button = course.object(
      slide,
      base,
      course.addObject(slide, base, {
        type: 'button',
        name: 'Next',
        rect: { x: 0, y: 0, width: 200, height: 60 },
        style: { cornerRadius: 30, text: { size: 18 } },
      }),
    );
    expect(button.get('style')).toMatchObject({
      // The default fill is a role (ADR 0015); the export resolves it.
      fill: 'role:primary',
      cornerRadius: 30,
      text: { size: 18, color: '#FFFFFF' },
    });
    const hotspot = course.object(
      slide,
      base,
      course.addObject(slide, base, {
        type: 'hotspot',
        name: 'Sender',
        rect: { x: 0, y: 0, width: 50, height: 20 },
      }),
    );
    expect(hotspot.get('shape')).toBe('rectangle');
    expect(hotspot.has('style')).toBe(false);
  });
});

describe('triggers', () => {
  it('stores a copy, so changing the input afterwards changes nothing', () => {
    const { course } = newTestCourse();
    const slide = course.addSlide({ defaultTrigger: false });
    const base = course.baseLayerId(slide);
    const actions = [{ type: 'showLayer' as const, layerId: 'x' }];
    const id = course.addTrigger(slide, base, { event: { type: 'timelineEnd' }, actions });
    actions[0] = { type: 'showLayer', layerId: 'changed' };
    const trigger = getEntity(getEntity(course.layer(slide, base), 'triggers') as YEntity, id);
    expect(trigger?.get('actions')).toEqual([{ type: 'showLayer', layerId: 'x' }]);
    expect(trigger?.get('enabled')).toBe(true);
    expect(trigger?.get('conditions')).toEqual([]);
  });
});

describe('variables', () => {
  it('fills in a starting value for each type', () => {
    const { course } = newTestCourse();
    const flag = course.addVariable({ name: 'SawSenderTip', type: 'boolean' });
    const count = course.addVariable({ name: 'Attempts', type: 'number' });
    expect(course.variableIds()).toEqual([flag, count]);
    expect(course.roots.variables.get(flag)?.get('defaultValue')).toBe(false);
    expect(course.roots.variables.get(count)?.get('defaultValue')).toBe(0);
  });

  it('refuses empty, duplicate or mistyped variables', () => {
    const { course } = newTestCourse();
    course.addVariable({ name: 'Score2', type: 'number' });
    expect(() => course.addVariable({ name: ' ', type: 'text' })).toThrow(/name/);
    expect(() => course.addVariable({ name: 'score2', type: 'text' })).toThrow(/already exists/);
    expect(() => course.addVariable({ name: 'Flag', type: 'boolean', defaultValue: 1 })).toThrow(
      /must be a boolean/,
    );
  });
});

describe('quiz', () => {
  it('numbers questions and their choices with ASCII reporting IDs', () => {
    const { course } = newTestCourse();
    const q1 = course.addSlide({ kind: 'question' });
    const q2 = course.addSlide({ kind: 'question' });
    expect(course.question(q1).get('reportingId')).toBe('Q01');
    expect(course.question(q2).get('reportingId')).toBe('Q02');

    const a = course.addChoice(q1, { en: 'Click the link', ar: 'النقر على الرابط' });
    const b = course.addChoice(q1, { en: 'Report it', ar: 'الإبلاغ عنها' });
    const choices = getEntity(course.question(q1), 'choices') as YEntity;
    expect(course.choiceIds(q1)).toEqual([a, b]);
    expect(getString(getEntity(choices, a) as YEntity, 'reportingId')).toBe('Q01_A');
    expect(getString(getEntity(choices, b) as YEntity, 'reportingId')).toBe('Q01_B');
  });

  it('never reuses a reporting ID still in use', () => {
    const { course } = newTestCourse();
    const q1 = course.addSlide({ kind: 'question' });
    course.addSlide({ kind: 'question' });
    course.removeSlide(q1);
    expect(course.question(course.addSlide({ kind: 'question' })).get('reportingId')).toBe('Q03');
  });

  it('gives true/false questions the SCORM responses true and false', () => {
    const { course } = newTestCourse();
    const slide = course.addSlide({ kind: 'question', questionType: 'trueFalse' });
    const choices = getEntity(course.question(slide), 'choices') as YEntity;
    const reported = course
      .choiceIds(slide)
      .map((id) => getString(getEntity(choices, id) as YEntity, 'reportingId'));
    expect(reported).toEqual(['true', 'false']);
    const arabic = readLocalized(
      getEntity(getEntity(choices, course.choiceIds(slide)[0] ?? '') as YEntity, 'text'),
    );
    expect(arabic.ar).toBe('صح');
  });

  it('records the correct answer, prompt and feedback layers', () => {
    const { course } = newTestCourse();
    const slide = course.addSlide({ kind: 'question' });
    const choice = course.addChoice(slide, { en: 'Report it' });
    const correct = course.addLayer(slide, 'Correct');
    course.updateQuestion(slide, {
      correctChoiceId: choice,
      feedback: { correctLayerId: correct, incorrectLayerId: null },
    });
    expect(course.question(slide).get('correctChoiceId')).toBe(choice);
    expect(course.question(slide).get('feedback')).toEqual({
      correctLayerId: correct,
      incorrectLayerId: null,
    });
  });

  it('shows correct/incorrect on choices by default, also for questions made before the setting', () => {
    const { course, doc } = newTestCourse();
    const slide = course.addSlide({ kind: 'question' });
    const exported = () => toCourseJson(doc).slides.find((s) => s.id === slide)?.question;
    expect(exported()?.showResultOnChoices).toBe(true);
    course.updateQuestion(slide, { showResultOnChoices: false });
    expect(exported()?.showResultOnChoices).toBe(false);
    course.question(slide).delete('showResultOnChoices');
    expect(exported()?.showResultOnChoices).toBe(true);
  });

  it('sets result layers only on result slides', () => {
    const { course } = newTestCourse();
    const result = course.addSlide({ kind: 'result' });
    course.setResultLayers(result, { passedLayerId: 'p', failedLayerId: 'f' });
    expect(course.slide(result).get('result')).toEqual({ passedLayerId: 'p', failedLayerId: 'f' });
    expect(() =>
      course.setResultLayers(course.addSlide(), { passedLayerId: null, failedLayerId: null }),
    ).toThrow(/not a result slide/);
  });
});
