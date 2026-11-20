import { DEFAULT_PALETTE, type RichText } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { fixedColourIssues } from './brand-check';
import { checkCourse, textContrasts } from './check';
import { toCourseJson } from './export';
import {
  applyProfile,
  type ClientProfile,
  parseProfile,
  profileDetails,
  profileJson,
} from './profile';
import { newTestCourse } from './test-utils';
import { createUndoManager } from './undo';

const contoso: ClientProfile = parseProfile({
  formatVersion: 1,
  id: 'kit000000001',
  name: 'Contoso',
  clientName: { en: 'Contoso', ar: 'كونتوسو' },
  version: 3,
  colours: { ...DEFAULT_PALETTE, primary: '#0F766E', accent: '#B45309' },
  fonts: { en: 'Lato', ar: 'Cairo' },
  standard: 'scorm12',
  details: [{ name: 'ITSupportEmail', value: { en: 'it@contoso.com', ar: 'it@contoso.com' } }],
  logos: { client: { base: 'logos/client-base.png' } },
});

const para = (text: string): RichText => [{ type: 'paragraph', content: [{ type: 'text', text }] }];

describe('client profiles', () => {
  it('read tolerantly: unknown or bad fields take their defaults', () => {
    const profile = parseProfile({
      name: 'Bare',
      colours: { primary: 'red' },
      standard: 'xapi',
      details: [{ name: 'bad name' }],
    });
    expect(profile).toMatchObject({
      name: 'Bare',
      colours: DEFAULT_PALETTE,
      standard: 'scorm2004',
      details: [],
      fonts: { en: 'Raleway', ar: 'Tajawal' },
    });
    expect(() => parseProfile('nope')).toThrow(/not a client profile/);
    expect(profileJson(contoso)).not.toHaveProperty('logos');
    expect(profileDetails(contoso).map((d) => d.name)).toEqual(['ClientName', 'ITSupportEmail']);
  });

  it('apply in one step: colours, fonts, standard, logos, and the details the course hasn’t filled', () => {
    const { doc, course } = newTestCourse();
    const policy = course.addDetail('PolicyName');
    course.addDetail('ITSupportEmail', { en: 'help@ours.example', ar: '' });
    const slide = course.addSlide({ title: { en: 'Hello {ClientName}' } });
    const box = course.addObject(slide, course.baseLayerId(slide), {
      type: 'text',
      name: 'Body',
      rect: { x: 0, y: 0, width: 100, height: 40 },
      content: { en: para('Write to {ITSupportEmail}') },
    });
    const undo = createUndoManager(doc, { captureTimeoutMs: 0 });
    const report = applyProfile(course, contoso, { client: { base: 'abc.png' } });
    expect(report).toEqual({
      added: ['ClientName'],
      filled: ['ITSupportEmail'],
      kept: ['ITSupportEmail'],
      missing: ['PolicyName'],
    });
    const json = toCourseJson(doc);
    expect(json.settings.fonts).toEqual({ en: 'Lato', ar: 'Cairo' });
    expect(json.settings.player.accent).toBe('#0F766E');
    expect(course.publishSettings().standard).toBe('scorm12');
    expect(course.palette().primary).toBe('#0F766E');
    expect(json.slides[0]?.title.en).toBe('Hello Contoso');
    // Text the course had filled keeps its value; the empty Arabic is filled.
    expect(course.details().find((d) => d.name === 'ITSupportEmail')?.value).toEqual({
      en: 'help@ours.example',
      ar: 'it@contoso.com',
    });
    // Typed placeholders became references.
    const body = course.objectAt({
      slideId: slide,
      layerId: course.baseLayerId(slide),
      objectId: box,
    });
    expect(JSON.stringify(body.toJSON())).toContain('variable');
    expect(course.details().find((d) => d.id === policy)?.value).toEqual({ en: '', ar: '' });
    undo.undo();
    expect(course.palette()).toEqual(DEFAULT_PALETTE);
    expect(course.details().map((d) => d.name)).toEqual(['PolicyName', 'ITSupportEmail']);
  });

  it('fill logo slots with the profile’s logos, and warn while a slot has none', () => {
    const { doc, course } = newTestCourse();
    const slide = course.addSlide();
    const base = course.baseLayerId(slide);
    const logo = course.addObject(slide, base, {
      type: 'image',
      name: 'Client logo',
      rect: { x: 0, y: 0, width: 200, height: 100 },
      media: { base: null },
      logo: 'client',
    });
    const warnings = () =>
      checkCourse(toCourseJson(doc)).filter((issue) => issue.code === 'emptyLogoSlot');
    expect(warnings()).toEqual([expect.objectContaining({ objectId: logo })]);
    course.registerAsset({
      key: 'abc.png',
      sha256: 'a'.repeat(64),
      ext: 'png',
      mime: 'image/png',
      bytes: 3,
      name: 'logo.png',
    });
    applyProfile(course, contoso, { client: { base: 'abc.png' } });
    const image = toCourseJson(doc).slides[0]?.base.objects[0];
    expect(image).toMatchObject({ type: 'image', logo: 'client', media: { base: 'abc.png' } });
    expect(toCourseJson(doc).assets.map((asset) => asset.key)).toEqual(['abc.png']);
    expect(warnings()).toEqual([]);
    course.setLogoSlot({ slideId: slide, layerId: base, objectId: logo }, null);
    expect(toCourseJson(doc).slides[0]?.base.objects[0]).not.toHaveProperty('logo');
  });

  it('warn about text below 4.5:1 against what is behind it, never block', () => {
    const { doc, course } = newTestCourse();
    const slide = course.addSlide();
    const base = course.baseLayerId(slide);
    course.addObject(slide, base, {
      type: 'shape',
      name: 'Panel',
      rect: { x: 0, y: 0, width: 800, height: 400 },
      style: { fill: 'role:primary' },
    });
    const text = course.addObject(slide, base, {
      type: 'text',
      name: 'On the panel',
      rect: { x: 100, y: 100, width: 300, height: 60 },
      content: { en: para('Hello') },
    });
    const contrast = () =>
      checkCourse(toCourseJson(doc)).filter((issue) => issue.code === 'lowContrast');
    // Dark body text on the dark primary panel.
    expect(contrast()).toEqual([
      expect.objectContaining({
        severity: 'warning',
        objectId: text,
        detail: expect.stringMatching(/:1$/),
      }),
    ]);
    course.setStyle(
      { slideId: slide, layerId: base, objectId: text },
      { text: { color: '#FFFFFF' } },
    );
    expect(contrast()).toEqual([]);
    // A very light primary makes white text on buttons and the player's bar hard to read.
    course.setRoleColour('primary', '#FDE68A');
    expect(contrast()).toHaveLength(1);
    expect(checkCourse(toCourseJson(doc)).some((issue) => issue.code === 'lowContrastPlayer')).toBe(
      true,
    );
  });

  it('measure each text box once, for the check and for Properties while editing (stage X)', () => {
    const { doc, course } = newTestCourse();
    const slide = course.addSlide();
    const base = course.baseLayerId(slide);
    const text = course.addObject(slide, base, {
      type: 'text',
      name: 'Pale',
      rect: { x: 100, y: 100, width: 300, height: 60 },
      content: { en: para('Hello') },
    });
    course.setStyle(
      { slideId: slide, layerId: base, objectId: text },
      { text: { color: '#CCCCCC' } },
    );
    const json = toCourseJson(doc);
    const first = json.slides[0];
    if (!first) throw new Error('no slide');
    const measured = textContrasts(first).get(text);
    // On the white slide.
    expect(measured).toEqual({
      layerId: base,
      ratio: expect.closeTo(1.61, 2),
      text: '#CCCCCC',
      background: '#FFFFFF',
    });
    const issue = checkCourse(json).find(
      (found) => found.objectId === text && found.code === 'lowContrast',
    );
    expect(issue?.detail).toBe(`${measured?.ratio.toFixed(1)}:1`);
  });

  it('warn about fixed colours once a profile is applied, white and black aside', () => {
    const { doc, course } = newTestCourse();
    const slide = course.addSlide();
    const base = course.baseLayerId(slide);
    const red = course.addObject(slide, base, {
      type: 'shape',
      name: 'Red box',
      rect: { x: 0, y: 0, width: 100, height: 100 },
      style: { fill: '#DC2626' },
    });
    course.addObject(slide, base, {
      type: 'button',
      name: 'Button',
      rect: { x: 0, y: 200, width: 100, height: 40 },
      content: { en: para('Go') },
    });
    expect(fixedColourIssues(doc)).toEqual([]);
    applyProfile(course, contoso, {});
    expect(fixedColourIssues(doc)).toEqual([
      expect.objectContaining({ code: 'fixedColour', objectId: red, detail: '#DC2626' }),
    ]);
  });
});
