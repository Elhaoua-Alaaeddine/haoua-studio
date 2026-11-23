import { type Course, type CourseTracking, reportedResultId } from '@haoua/course-format';
import type { PublishSettings } from './defaults';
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
  return settings.standard === 'cmi5';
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
): CourseTracking {
  const reports = reportedResultId(course) !== null;
  return {
    courseIri: courseIri(domain, course.id),
    level: settings.level,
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
