import { describe, expect, it } from 'vitest';
import { verifySummary } from './verify-summary.mjs';

const step = (name, status, extra = {}) => ({ name, status, time: 60_000, ...extra });

describe('the end of pnpm verify', () => {
  it('says every step passed only when every step ran and passed', () => {
    const { lines, failed } = verifySummary([step('Lint', 'passed'), step('Rust', 'passed')]);
    expect(lines).toEqual([
      '=== pnpm verify ===',
      'passed  Lint (1.0 min)',
      'passed  Rust (1.0 min)',
      '',
      'Every step passed (2.0 min).',
    ]);
    expect(failed).toBe(false);
  });

  it('marks the Docker steps "skipped, needs Docker", never passed, and names them', () => {
    const { lines, failed } = verifySummary([
      step('Lint', 'passed'),
      step('cmi5 conformance', 'skipped', { needs: 'Docker', time: 0 }),
      step('Moodle 4.5 and 5.3', 'skipped', { needs: 'Docker', time: 0 }),
    ]);
    expect(lines).toEqual([
      '=== pnpm verify ===',
      'passed  Lint (1.0 min)',
      'skipped, needs Docker  cmi5 conformance',
      'skipped, needs Docker  Moodle 4.5 and 5.3',
      '',
      '1 of 3 steps ran, and all passed (1.0 min). 2 skipped.',
      'Not run here: cmi5 conformance, Moodle 4.5 and 5.3. Run them in CI on the same commit (gh workflow run ci.yml --ref main) before a release.',
    ]);
    expect(lines.join('\n')).not.toMatch(/passed {2}(cmi5|Moodle)|Every step passed/);
    expect(failed).toBe(false);
  });

  it('fails when a step that ran failed, whatever was skipped', () => {
    const { lines, failed } = verifySummary([
      step('Lint', 'failed'),
      step('Moodle 4.5 and 5.3', 'skipped', { needs: 'Docker', time: 0 }),
    ]);
    expect(lines).toContain('FAILED  Lint (1.0 min)');
    expect(lines).toContain('1 of 1 steps that ran failed.');
    expect(failed).toBe(true);
  });
});
