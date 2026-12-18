// A Playwright reporter (user, 18 Dec 2026): every failed test's details are kept in a dated
// folder, so a flaky failure can be looked at after the next run has cleared test-results.
//
// - Where: e2e/.output/failures/<YYYY-MM-DD>/<HHMMSS>-<project>-<test>/, gitignored with the
//   rest of e2e/.output. HAOUA_FAILURES_DIR moves it: `pnpm verify --fresh` points it at this
//   checkout, so failures in the clone outlive the clone.
// - What: the test's trace, screenshot and error context (whatever Playwright attached), and
//   log.txt with the test, its errors and what it printed.
// - How long: 14 days. Each run removes the day folders older than that when it starts.
//
// Plain JS, as e2e-global-setup.mjs: the e2e sources have no Node types.
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, extname, join, relative, resolve } from 'node:path';

export const KEEP_DAYS = 14;
const DAY = 24 * 60 * 60 * 1000;
const ESCAPE = String.fromCharCode(27);
const COLOURS = new RegExp(`${ESCAPE}\\[[0-9;]*m`, 'g');

/** The folder that holds the day folders. */
export function failuresFolder(env = process.env, cwd = process.cwd()) {
  return resolve(cwd, env.HAOUA_FAILURES_DIR ?? join('e2e', '.output', 'failures'));
}

const pad = (n) => String(n).padStart(2, '0');

/** A local date as a day folder's name: 2026-12-18. */
export function dayName(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Letters and digits only, for a folder name Windows accepts. */
export function slug(text) {
  return (
    text
      .replace(/[^A-Za-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'test'
  );
}

/**
 * Removes the day folders kept for 14 days or more: on 15 Dec, those from 1 Dec and before.
 * Only folders named as days are touched. Returns their names.
 */
export function pruneOld(folder, now = new Date(), days = KEEP_DAYS) {
  if (!existsSync(folder)) return [];
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const removed = [];
  for (const name of readdirSync(folder)) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(name);
    if (!match) continue;
    const day = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime();
    if (today - day >= days * DAY) {
      rmSync(join(folder, name), { recursive: true, force: true });
      removed.push(name);
    }
  }
  return removed;
}

/** A name not yet taken in `taken`: "trace.zip", then "trace-2.zip". */
function freeName(name, taken) {
  const ext = extname(name);
  const stem = name.slice(0, name.length - ext.length);
  let candidate = name;
  for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${stem}-${n}${ext}`;
  taken.add(candidate.toLowerCase());
  return candidate;
}

const text = (chunk) => (typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8'));
const plain = (value) => String(value ?? '').replace(COLOURS, '');

/**
 * Keeps one failed test: its attachments copied, and log.txt. `failure` is what the reporter
 * reads from Playwright: title, project, file, line, status, duration, retry, errors,
 * attachments, stdout and stderr. Returns the test's folder.
 */
export function keepFailure(folder, failure, now = new Date()) {
  const time = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const day = join(folder, dayName(now));
  const base = `${time}-${slug(failure.project || 'tests')}-${slug(failure.title)}`;
  let into = join(day, base);
  for (let n = 2; existsSync(into); n++) into = join(day, `${base}-${n}`);
  mkdirSync(into, { recursive: true });

  const taken = new Set(['log.txt']);
  const files = [];
  for (const attachment of failure.attachments ?? []) {
    if (attachment.path && existsSync(attachment.path)) {
      const name = freeName(basename(attachment.path), taken);
      copyFileSync(attachment.path, join(into, name));
      files.push(name);
    } else if (attachment.body) {
      const ext = attachment.contentType?.includes('json') ? '.json' : '.txt';
      const name = freeName(`${slug(attachment.name)}${ext}`, taken);
      writeFileSync(join(into, name), attachment.body);
      files.push(name);
    }
  }

  const lines = [
    `Test: ${failure.title}`,
    `File: ${failure.file}:${failure.line}`,
    `Project: ${failure.project || '(none)'}`,
    `Status: ${failure.status}${failure.retry ? ` (retry ${failure.retry})` : ''}`,
    `Duration: ${(failure.duration / 1000).toFixed(1)} s`,
    `When: ${now.toISOString()}`,
    `Kept with it: ${files.length ? files.join(', ') : 'nothing else'}`,
    '',
    'Errors:',
    ...(failure.errors ?? []).flatMap((error) => [
      plain(error.message),
      ...(error.snippet ? [plain(error.snippet)] : []),
      // The stack repeats the message: only where it happened.
      ...plain(error.stack)
        .split('\n')
        .filter((line) => /^\s*at /.test(line)),
      '',
    ]),
    'Printed by the test:',
    ...(failure.stdout ?? []).map(text),
    ...(failure.stderr ?? []).map((chunk) => `[stderr] ${text(chunk)}`),
  ];
  writeFileSync(join(into, 'log.txt'), `${lines.join('\n')}\n`);
  return into;
}

/** What `keepFailure` needs from Playwright's test and result. */
export function describeFailure(test, result, cwd = process.cwd()) {
  return {
    title: test.titlePath().slice(3).join(' › ') || test.title,
    project: test.parent?.project?.()?.name ?? '',
    file: relative(cwd, test.location.file),
    line: test.location.line,
    status: result.status,
    duration: result.duration,
    retry: result.retry,
    errors: result.errors,
    attachments: result.attachments,
    stdout: result.stdout,
    stderr: result.stderr,
  };
}

export default class KeepFailures {
  constructor({ now = () => new Date(), env = process.env } = {}) {
    this.now = now;
    this.folder = failuresFolder(env);
    this.kept = [];
  }

  onBegin() {
    pruneOld(this.folder, this.now());
  }

  onTestEnd(test, result) {
    // A failure that was expected (test.fail) passed as it should; skipped tests have nothing.
    if (result.status === 'skipped' || result.status === test.expectedStatus) return;
    try {
      this.kept.push(keepFailure(this.folder, describeFailure(test, result), this.now()));
    } catch (error) {
      console.error(`The failed test's details couldn't be kept: ${error.message}`);
    }
  }

  onEnd() {
    if (this.kept.length === 0) return;
    const count = this.kept.length === 1 ? '1 failed test' : `${this.kept.length} failed tests`;
    console.log(`\nThe details of ${count} are kept for ${KEEP_DAYS} days in ${this.folder}:`);
    for (const folder of this.kept) console.log(`  ${relative(this.folder, folder)}`);
  }

  printsToStdio() {
    return false;
  }
}
