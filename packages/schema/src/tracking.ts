import { type Course, type CourseTracking, reportedResultId } from '@haoua/course-format';
import type { LrsSettings, PublishSettings } from './defaults';
import type { Detail } from './details';

/**
 * Activity IDs and the tracking section of a package (ADR 0039). IDs are on the company's own
 * domain, kept as the company detail `TrackingDomain` (a client profile can carry it; Publish asks
 * for it when it is missing), and built from internal IDs, never titles, so they don't change
 * when a course is renamed or republished.
 */
export const TRACKING_DOMAIN_DETAIL = 'TrackingDomain';

/**
 * A domain as the author may type it ("https://Training.Example.com/", "training.example.com")
 * reduced to its host name, or null when it isn't one.
 */
export function normaliseDomain(text: string): string | null {
  const host = text
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .replace(/[/?#].*$/, '')
    .replace(/\.$/, '');
  const label = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
  return new RegExp(`^(?:${label}\\.)+[a-z]{2,63}$`).test(host) ? host : null;
}

/** The course's tracking domain from its company details, if it has a usable one. */
export function trackingDomain(details: readonly Detail[]): string | null {
  const detail = details.find(
    (candidate) => candidate.name.toLowerCase() === TRACKING_DOMAIN_DETAIL.toLowerCase(),
  );
  if (!detail) return null;
  return normaliseDomain(detail.value.en) ?? normaliseDomain(detail.value.ar);
}

/** `https://<domain>/xapi/courses/<course ID>`: what slides, questions and videos are below. */
export function courseIri(domain: string, courseId: string): string {
  return `https://${domain}/xapi/courses/${encodeURIComponent(courseId)}`;
}

/** The AU's ID in cmi5.xml: the course's IRI with `/au`. */
export function auIri(course: string): string {
  return `${course}/au`;
}

/** Whether a package with these settings needs the tracking domain. */
export function needsTrackingDomain(settings: PublishSettings): boolean {
  return settings.standard === 'cmi5' || settings.sendToLrs;
}

/** An address the course may send to: HTTPS, or this computer for tests. */
function sendable(url: string): boolean {
  const text = url.trim();
  return (
    /^https:\/\/[^\s/?#]+\.[^\s/?#]+(?::\d+)?(?:[/?#]\S*)?$/i.test(text) ||
    /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?:[/?#]\S*)?$/i.test(text)
  );
}

/** An LMS's address, which learners are accounts on: any http or https address. */
function address(url: string): boolean {
  return /^https?:\/\/[^\s/?#]+/i.test(url.trim());
}

/** What is missing or wrong in LRS settings, by field; empty when they can be used. */
/** The LRS settings an author must fill in. */
export type LrsField = 'endpoint' | 'key' | 'secret' | 'homePage';

export function lrsProblems(lrs: LrsSettings | undefined): LrsField[] {
  if (!lrs) return ['endpoint', 'key', 'secret', 'homePage'];
  const problems: LrsField[] = [];
  if (!sendable(lrs.endpoint)) problems.push('endpoint');
  if (!lrs.key.trim()) problems.push('key');
  if (!lrs.secret.trim()) problems.push('secret');
  if (!address(lrs.homePage)) problems.push('homePage');
  return problems;
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** UTF-8 bytes of a text. */
function utf8(text: string): number[] {
  const bytes: number[] = [];
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 63));
    else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 63),
        0x80 | ((code >> 6) & 63),
        0x80 | (code & 63),
      );
    }
  }
  return bytes;
}

/** Base64 of bytes, as Basic authentication writes them. */
function base64(bytes: number[]): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const [a = 0, b = 0, c = 0] = [bytes[i], bytes[i + 1], bytes[i + 2]];
    const n = (a << 16) | (b << 8) | c;
    out += BASE64.charAt((n >> 18) & 63) + BASE64.charAt((n >> 12) & 63);
    out += i + 1 < bytes.length ? BASE64.charAt((n >> 6) & 63) : '=';
    out += i + 2 < bytes.length ? BASE64.charAt(n & 63) : '=';
  }
  return out;
}

/** The Authorization header for a key and its secret (UTF-8, as Basic authentication asks). */
export function lrsAuthorization(key: string, secret: string): string {
  return `Basic ${base64(utf8(`${key.trim()}:${secret.trim()}`))}`;
}

/**
 * The LRS a course sends detailed tracking to (stage 4E): its client profile's, so a leaked key
 * affects only that client, or the course's own when it has no profile with one.
 */
export function courseLrs(
  settings: PublishSettings,
  profileLrs: LrsSettings | undefined,
): LrsSettings | undefined {
  if (!settings.sendToLrs) return undefined;
  return profileLrs ?? settings.lrs;
}

/**
 * What Publish writes into course.json for cmi5 (ADR 0039): the course's IRI, the reporting
 * level, and what cmi5.xml says. A result slide that reports makes it CompletedAndPassed with
 * the pass mark as masteryScore; a course without one completes at its last slide.
 */
export function courseTracking(
  course: Course,
  settings: PublishSettings,
  domain: string,
  lrs?: LrsSettings,
): CourseTracking {
  const reports = reportedResultId(course) !== null;
  return {
    courseIri: courseIri(domain, course.id),
    level: settings.level,
    ...(lrs && lrsProblems(lrs).length === 0
      ? {
          lrs: {
            endpoint: lrs.endpoint.trim(),
            authorization: lrsAuthorization(lrs.key, lrs.secret),
            homePage: lrs.homePage.trim().replace(/\/+$/, ''),
            ...(lrs.pseudonyms && lrs.pseudonymSecret
              ? { pseudonymSecret: lrs.pseudonymSecret }
              : {}),
          },
        }
      : {}),
    ...(settings.standard === 'cmi5'
      ? {
          cmi5: {
            moveOn: reports ? 'CompletedAndPassed' : 'Completed',
            masteryScore: reports
              ? Math.round(course.settings.quiz.passMarkPercent * 100) / 10000
              : null,
            launchMethod: settings.newWindow ? 'OwnWindow' : 'AnyWindow',
          },
        }
      : {}),
  };
}
