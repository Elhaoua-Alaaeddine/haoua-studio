import type { Migration } from './migrations';
import type { YEntity } from './roots';

/**
 * A slide marked as a scenario (ADR 0039): with Detailed reporting, a click on one of its buttons
 * that opens a layer is reported as the learner's choice. The scenario template and the script
 * import mark their slides; the author can mark or unmark any slide.
 */
export function readScenario(slide: YEntity): { scenario?: true } {
  return slide.get('scenario') === true ? { scenario: true } : {};
}

export function writeScenario(slide: YEntity, on: boolean): void {
  if (on) slide.set('scenario', true);
  else slide.delete('scenario');
}

/**
 * Schema 17 (Phase 4): slides can be marked as scenarios. A marker: an older app would publish
 * such a course without its scenario choices.
 */
export const SCENARIO_MIGRATION: Migration = {
  to: 17,
  description: 'Slides can be marked as scenarios, whose choices Detailed reporting sends',
  migrate() {},
};
