/** What Moodle recorded for one learner in one SCORM activity (scripts/moodle/php/report.php). */
export interface LearnerReport {
  /** Each attempt's SCORM elements as stored, by attempt number. */
  attempts: Record<string, Record<string, string>>;
  /** Activity completion: incomplete, complete, complete-pass or complete-fail. */
  completion: string;
  /** Gradebook grade, out of 100. */
  grade: string | number | null;
  userid: number;
}

export interface ActivityReport {
  cmid: number;
  /** The package's one SCO. */
  scoid: number;
  learners: Record<string, LearnerReport>;
}

export const MOODLE_VERSION: '4.5' | '5.3';
export const MOODLE_URL: string;
export function moodleReport(activity: string): ActivityReport;
export function screenshotPath(name: string): string;
