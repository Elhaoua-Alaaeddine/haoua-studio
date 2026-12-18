import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import KeepFailures, {
  dayName,
  failuresFolder,
  keepFailure,
  pruneOld,
  slug,
} from './keep-failures.mjs';

// Failed tests' details kept for 14 days (user, 18 Dec 2026).

const folders = [];
function temp() {
  const folder = mkdtempSync(join(tmpdir(), 'haoua-keep-failures-'));
  folders.push(folder);
  return folder;
}
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

const ESCAPE = String.fromCharCode(27);

/** A failure as Playwright reports one, with a trace and a screenshot on disk. */
function failure(dir, overrides = {}) {
  const trace = join(dir, 'trace.zip');
  const shot = join(dir, 'test-failed-1.png');
  writeFileSync(trace, 'zip');
  writeFileSync(shot, 'png');
  return {
    title: 'one object alone can’t be grouped: the editor says why',
    project: 'chromium',
    file: 'e2e/editor/groups.spec.ts',
    line: 97,
    status: 'failed',
    duration: 6200,
    retry: 0,
    errors: [
      {
        message: `${ESCAPE}[31mError: expect(locator).toBeVisible() failed${ESCAPE}[39m`,
        stack: 'at groups.spec.ts:101:5',
      },
    ],
    attachments: [
      { name: 'trace', path: trace, contentType: 'application/zip' },
      { name: 'screenshot', path: shot, contentType: 'image/png' },
      { name: 'error-context', body: Buffer.from('# Page snapshot'), contentType: 'text/markdown' },
    ],
    stdout: ['opened the editor\n'],
    stderr: [Buffer.from('a warning\n')],
    ...overrides,
  };
}

describe('keeping a failed test', () => {
  it('copies its trace, screenshot and error context, and writes its log, in a day folder', () => {
    const work = temp();
    const kept = join(work, 'failures');
    const when = new Date(2026, 11, 18, 17, 5, 9);
    const into = keepFailure(kept, failure(work), when);
    expect(into).toBe(
      join(
        kept,
        '2026-12-18',
        '170509-chromium-one-object-alone-can-t-be-grouped-the-editor-says-why',
      ),
    );
    expect(readdirSync(into).sort()).toEqual([
      'error-context.txt',
      'log.txt',
      'test-failed-1.png',
      'trace.zip',
    ]);
    const log = readFileSync(join(into, 'log.txt'), 'utf8');
    expect(log).toContain('File: e2e/editor/groups.spec.ts:97');
    expect(log).toContain('Status: failed');
    expect(log).toContain('Error: expect(locator).toBeVisible() failed');
    expect(log).not.toContain(ESCAPE);
    expect(log).toContain('opened the editor');
    expect(log).toContain('[stderr] a warning');
  });

  it('keeps two failures of the same test in the same second apart', () => {
    const work = temp();
    const when = new Date(2026, 11, 18, 17, 5, 9);
    const first = keepFailure(join(work, 'failures'), failure(work), when);
    const second = keepFailure(join(work, 'failures'), failure(work), when);
    expect(second).toBe(`${first}-2`);
  });
});

describe('the 14 days', () => {
  it('removes day folders 14 days old or more, and nothing else', () => {
    const kept = temp();
    for (const name of ['2026-12-01', '2026-12-04', '2026-12-05', '2026-12-18', 'notes'])
      mkdirSync(join(kept, name));
    expect(pruneOld(kept, new Date(2026, 11, 18, 9, 0))).toEqual(['2026-12-01', '2026-12-04']);
    expect(readdirSync(kept).sort()).toEqual(['2026-12-05', '2026-12-18', 'notes']);
  });

  it('does nothing when there is no folder yet', () => {
    expect(pruneOld(join(temp(), 'none'))).toEqual([]);
  });
});

describe('the reporter', () => {
  const test = (expectedStatus = 'passed') => ({
    title: 'a test',
    expectedStatus,
    titlePath: () => ['', 'chromium', 'e2e/editor/a.spec.ts', 'a test'],
    parent: { project: () => ({ name: 'chromium' }) },
    location: { file: join(process.cwd(), 'e2e', 'editor', 'a.spec.ts'), line: 3 },
  });
  const result = (status) => ({
    status,
    duration: 10,
    retry: 0,
    errors: [],
    attachments: [],
    stdout: [],
    stderr: [],
  });

  it('keeps failures and time-outs only, under HAOUA_FAILURES_DIR when it is set', () => {
    const kept = join(temp(), 'kept');
    const reporter = new KeepFailures({
      env: { HAOUA_FAILURES_DIR: kept },
      now: () => new Date(2026, 11, 18, 12, 0, 0),
    });
    reporter.onBegin();
    reporter.onTestEnd(test(), result('passed'));
    reporter.onTestEnd(test(), result('skipped'));
    // test.fail(): a failure that was expected.
    reporter.onTestEnd(test('failed'), result('failed'));
    expect(existsSync(kept)).toBe(false);
    reporter.onTestEnd(test(), result('failed'));
    reporter.onTestEnd(test(), result('timedOut'));
    expect(reporter.kept).toHaveLength(2);
    expect(readdirSync(join(kept, dayName(new Date(2026, 11, 18))))).toHaveLength(2);
  });

  it('keeps them under the test output by default', () => {
    // A folder that is absolute on Windows and Linux alike (CI runs this on Linux).
    const checkout = join(tmpdir(), 'haoua-studio');
    expect(failuresFolder({}, checkout)).toBe(join(checkout, 'e2e', '.output', 'failures'));
    expect(slug('S splits; Ctrl+B — too')).toBe('S-splits-Ctrl-B-too');
  });
});
