import type { Course, Language } from '@haoua/course-format';
import type { MockCall } from '@haoua/lms';

/**
 * Messages between the editor and the preview frame (preview.html). Both sides check that a
 * message comes from the other window on the editor's own origin. See ADR 0010.
 */

/** What the editor sends once the frame has loaded: the course as it is now, and where to start. */
export interface StartMessage {
  type: 'start';
  course: Course;
  /** Starting language; null lets the player choose, as a returning learner gets theirs back. */
  language: Language | null;
  /** Starting slide; null for the first. */
  slideId: string | null;
  /** Picture URLs by asset key, as the editor shows them. */
  assets: Record<string, string>;
  /** Resume data from the run before, to play as a returning learner. */
  resume: string | null;
}

export type FrameMessage =
  /** An LMS call, with the resume data and problems after it. */
  | { type: 'call'; call: MockCall; resume: string | null; errors: string[] }
  /** The slide on screen, after every change in the player. */
  | { type: 'slide'; slideId: string; language: Language }
  /** The course asked to open a link; the preview doesn't follow it. */
  | { type: 'openUrl'; url: string }
  /** Keys the preview handles itself: F5 restarts, Escape closes. */
  | { type: 'key'; key: 'restart' | 'restartFromStart' | 'close' };

/**
 * Resume data longer than this doesn't fit SCORM 1.2, the stricter of the standards Haoua
 * publishes, so the preview warns past it.
 */
export const PREVIEW_RESUME_LIMIT = 4096;
