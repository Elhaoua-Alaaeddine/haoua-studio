import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import sample from './__golden__/sample-course.json';
import { CourseDoc } from './course-doc';
import { DEFAULT_PUBLISH } from './defaults';
import { toCourseJson } from './export';
import { applyProfile, parseProfile, readClientCopy } from './profile';
import { addScenarioSlide } from './templates';
import { newTestCourse } from './test-utils';
import {
  auIri,
  courseIri,
  courseLrs,
  courseTracking,
  lrsAuthorization,
  lrsProblems,
  needsTrackingDomain,
  normaliseDomain,
  TRACKING_DOMAIN_DETAIL,
  trackingDomain,
} from './tracking';

/** A deep copy of the golden course (the schema package has no DOM types). */
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

// Stage 4B (ADR 0039): activity IDs on the company's domain, from internal IDs, and the
// tracking section Publish writes for cmi5.

describe('the tracking domain', () => {
  it('takes a domain however it is typed, and refuses what isn’t one', () => {
    expect(normaliseDomain('training.example.com')).toBe('training.example.com');
    expect(normaliseDomain('  https://Training.Example.com/xapi?x=1 ')).toBe(
      'training.example.com',
    );
    expect(normaliseDomain('example.ae.')).toBe('example.ae');
    for (const bad of [
      '',
      'localhost',
      'not a domain',
      'https://',
      '-x.example.com',
      'ex ample.com',
    ]) {
      expect(normaliseDomain(bad)).toBeNull();
    }
  });

  it('is read from the company detail TrackingDomain, whatever its case', () => {
    const detail = (name: string, en: string, ar = '') => ({ id: 'd1', name, value: { en, ar } });
    expect(trackingDomain([detail('ClientName', 'Acme')])).toBeNull();
    expect(trackingDomain([detail(TRACKING_DOMAIN_DETAIL, 'https://training.example.com')])).toBe(
      'training.example.com',
    );
    expect(trackingDomain([detail('trackingdomain', '', 'example.ae')])).toBe('example.ae');
  });
});

describe('activity IDs', () => {
  it('come from the course’s internal ID, never its title', () => {
    const iri = courseIri('training.example.com', 'course000001');
    expect(iri).toBe('https://training.example.com/xapi/courses/course000001');
    expect(auIri(iri)).toBe(`${iri}/au`);
    const renamed = copy(sample);
    renamed.title.en = 'A new name';
    expect(
      courseTracking(renamed as never, DEFAULT_PUBLISH, 'training.example.com').courseIri,
    ).toBe(courseTracking(sample as never, DEFAULT_PUBLISH, 'training.example.com').courseIri);
  });
});

describe('the tracking section of a cmi5 package', () => {
  const cmi5 = { ...DEFAULT_PUBLISH, standard: 'cmi5' as const };

  it('is CompletedAndPassed with the pass mark as masteryScore when a result slide reports', () => {
    const course = copy(sample) as never as Parameters<typeof courseTracking>[0];
    course.settings.quiz.passMarkPercent = 70;
    expect(courseTracking(course, cmi5, 'training.example.com')).toEqual({
      courseIri: `https://training.example.com/xapi/courses/${course.id}`,
      level: 'standard',
      cmi5: { moveOn: 'CompletedAndPassed', masteryScore: 0.7, launchMethod: 'AnyWindow' },
    });
  });

  it('completes at the last slide when nothing reports, and can open in its own window', () => {
    const course = copy(sample) as never as Parameters<typeof courseTracking>[0];
    course.slides = course.slides.filter((slide) => slide.kind !== 'result');
    delete course.settings.quiz.reportedResultId;
    const tracking = courseTracking(
      course,
      { ...cmi5, newWindow: true, level: 'detailed' },
      'x.example',
    );
    expect(tracking.level).toBe('detailed');
    expect(tracking.cmi5).toEqual({
      moveOn: 'Completed',
      masteryScore: null,
      launchMethod: 'OwnWindow',
    });
  });
});

describe('publish settings', () => {
  it('remember cmi5, its window and level, and read anything else as SCORM 2004', () => {
    const course = new CourseDoc(new Y.Doc());
    expect(course.publishSettings()).toEqual(DEFAULT_PUBLISH);
    course.setPublishSettings({ standard: 'cmi5', newWindow: true, level: 'detailed' });
    expect(course.publishSettings()).toMatchObject({
      standard: 'cmi5',
      newWindow: true,
      level: 'detailed',
    });
    course.roots.settings.set('publish', { standard: 'aicc' });
    expect(course.publishSettings().standard).toBe('scorm2004');
  });

  it('a client profile can set cmi5 as its LMS standard', () => {
    expect(
      parseProfile({ clientName: { en: 'Acme', ar: 'أكمي' }, standard: 'cmi5' }).standard,
    ).toBe('cmi5');
    expect(parseProfile({ clientName: { en: 'Acme', ar: '' }, standard: 'aicc' }).standard).toBe(
      'scorm2004',
    );
  });
});

describe('scenario slides and the reporting level (stage 4C)', () => {
  it('the scenario template marks its slide, the author can unmark it, and the mark is exported', () => {
    const { doc, course } = newTestCourse();
    const slideId = addScenarioSlide(course, null);
    const exported = () => toCourseJson(doc).slides.find((slide) => slide.id === slideId);
    expect(exported()?.scenario).toBe(true);
    course.setSlideScenario(slideId, false);
    expect(exported()?.scenario).toBeUndefined();
  });

  it('a client profile sets how much its courses report', () => {
    const { course } = newTestCourse();
    const profile = parseProfile({
      clientName: { en: 'Acme', ar: '' },
      reporting: 'detailed',
      standard: 'cmi5',
    });
    expect(profile.reporting).toBe('detailed');
    expect(parseProfile({ clientName: { en: 'Acme', ar: '' } }).reporting).toBe('standard');
    applyProfile(course, profile, {});
    expect(course.publishSettings()).toMatchObject({ standard: 'cmi5', level: 'detailed' });
  });
});

describe('detailed tracking to an LRS (stage 4E)', () => {
  const lrs = {
    endpoint: 'https://lrs.client.example/xapi/',
    key: 'write-only-key',
    secret: 'its-secret',
    homePage: 'https://lms.client.example/',
    pseudonyms: false,
    pseudonymSecret: '',
  };

  it('needs an HTTPS address (or this computer), a key, its secret and the LMS’s address', () => {
    expect(lrsProblems(lrs)).toEqual([]);
    expect(lrsProblems({ ...lrs, endpoint: 'http://127.0.0.1:63380/xapi/' })).toEqual([]);
    expect(lrsProblems({ ...lrs, endpoint: 'http://lrs.client.example/xapi/' })).toEqual([
      'endpoint',
    ]);
    expect(lrsProblems({ ...lrs, endpoint: '', key: ' ', secret: '', homePage: 'lms' })).toEqual([
      'endpoint',
      'key',
      'secret',
      'homePage',
    ]);
    expect(lrsProblems(undefined)).toHaveLength(4);
  });

  it('writes the key and secret as Basic authentication, in UTF-8', () => {
    expect(lrsAuthorization('write-only-key', 'its-secret')).toBe(
      'Basic d3JpdGUtb25seS1rZXk6aXRzLXNlY3JldA==',
    );
    expect(lrsAuthorization('مفتاح', 'سر')).toBe('Basic 2YXZgdiq2KfYrTrYs9ix');
  });

  it('uses the client profile’s LRS, else the course’s own, only when the author turned it on', () => {
    const own = { ...lrs, endpoint: 'https://own.example/xapi/' };
    const on = { ...DEFAULT_PUBLISH, sendToLrs: true, lrs: own };
    expect(courseLrs({ ...on, sendToLrs: false }, lrs)).toBeUndefined();
    expect(courseLrs(on, lrs)).toBe(lrs);
    expect(courseLrs(on, undefined)).toBe(own);
    expect(needsTrackingDomain(on)).toBe(true);
    expect(needsTrackingDomain(DEFAULT_PUBLISH)).toBe(false);
  });

  it('a SCORM package carries the LRS in its tracking section, with no secret in the clear', () => {
    const tracking = courseTracking(
      sample as never,
      { ...DEFAULT_PUBLISH, sendToLrs: true },
      'training.example.com',
      lrs,
    );
    expect(tracking.cmi5).toBeUndefined();
    expect(tracking.lrs).toEqual({
      endpoint: 'https://lrs.client.example/xapi/',
      authorization: 'Basic d3JpdGUtb25seS1rZXk6aXRzLXNlY3JldA==',
      homePage: 'https://lms.client.example',
    });
    expect(JSON.stringify(tracking)).not.toContain('its-secret');
    // Settings that can't be used leave the LRS out.
    expect(
      courseTracking(sample as never, DEFAULT_PUBLISH, 'training.example.com', { ...lrs, key: '' })
        .lrs,
    ).toBeUndefined();
  });

  it('with pseudonyms on, the package carries the profile’s pseudonym secret, never otherwise', () => {
    const settings = { ...DEFAULT_PUBLISH, sendToLrs: true };
    const on = { ...lrs, pseudonyms: true, pseudonymSecret: '0123456789abcdef0123456789abcdef' };
    const domain = 'training.example.com';
    expect(courseTracking(sample as never, settings, domain, on).lrs?.pseudonymSecret).toBe(
      '0123456789abcdef0123456789abcdef',
    );
    // Off, the secret is kept in the profile for later, but not put in the package.
    const off = { ...on, pseudonyms: false };
    expect(courseTracking(sample as never, settings, domain, off).lrs).not.toHaveProperty(
      'pseudonymSecret',
    );
    // A profile saved before pseudonyms existed reads as off.
    const old = parseProfile({
      clientName: { en: 'Acme', ar: '' },
      lrs: { endpoint: lrs.endpoint, key: lrs.key, secret: lrs.secret, homePage: lrs.homePage },
    });
    expect(old.lrs).toMatchObject({ pseudonyms: false, pseudonymSecret: '' });
  });

  it('a client profile carries its LRS, and applying it gives the course its copy', () => {
    const { course } = newTestCourse();
    const profile = parseProfile({ clientName: { en: 'Acme', ar: '' }, lrs });
    expect(profile.lrs).toEqual(lrs);
    expect(parseProfile({ clientName: { en: 'Acme', ar: '' } }).lrs).toBeUndefined();
    applyProfile(course, profile, {});
    expect(readClientCopy(course.roots.settings)?.lrs).toEqual(lrs);
  });

  it('the course remembers the switch and its own LRS', () => {
    const { course } = newTestCourse();
    course.setPublishSettings({ sendToLrs: true, lrs });
    expect(course.publishSettings()).toMatchObject({ sendToLrs: true, lrs });
  });
});
