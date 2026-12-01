// Playwright global setup (plain JS: the e2e sources have no Node types).
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { phase5Course } from './phase5-builds.mjs';

/**
 * Builds what the LMS tests play: the player bundle, then the golden sample course packaged
 * by the real packager, zipped and unzipped into e2e/.output. Also writes the editor's
 * preview page (ADR 0010), which the test LMS server serves from an origin of its own.
 */
export default function globalSetup() {
  const run = (command) => execSync(command, { stdio: 'inherit' });
  run('pnpm --filter @haoua/player build');
  run(
    [
      'cargo run -q -p haoua-packager --bin haoua-pack --',
      '--course packages/schema/src/__golden__/sample-course.json',
      '--assets samples/assets',
      '--player packages/player/dist',
      '--fonts packages/player/fonts',
      '--out e2e/.output/sample-scorm2004.zip',
      '--out-dir e2e/.output/sample-scorm2004',
    ].join(' '),
  );
  run(
    [
      'cargo run -q -p haoua-packager --bin haoua-pack --',
      '--course packages/schema/src/__golden__/sample-course.json',
      '--assets samples/assets',
      '--player packages/player/dist',
      '--fonts packages/player/fonts',
      '--standard 1.2',
      '--out e2e/.output/sample-scorm12.zip',
      '--out-dir e2e/.output/sample-scorm12',
    ].join(' '),
  );
  // The sample as cmi5 (stage 4B, ADR 0039), with the tracking section Publish would write.
  const sample = JSON.parse(
    readFileSync('packages/schema/src/__golden__/sample-course.json', 'utf8'),
  );
  sample.tracking = {
    courseIri: `https://training.example/xapi/courses/${sample.id}`,
    level: 'standard',
    cmi5: { moveOn: 'CompletedAndPassed', masteryScore: 0.8, launchMethod: 'AnyWindow' },
  };
  mkdirSync('e2e/.output', { recursive: true });
  writeFileSync('e2e/.output/sample-cmi5-course.json', JSON.stringify(sample));
  run(
    [
      'cargo run -q -p haoua-packager --bin haoua-pack --',
      '--course e2e/.output/sample-cmi5-course.json',
      '--assets samples/assets',
      '--player packages/player/dist',
      '--fonts packages/player/fonts',
      '--standard cmi5',
      '--out e2e/.output/sample-cmi5.zip',
      '--out-dir e2e/.output/sample-cmi5',
    ].join(' '),
  );
  // Phase 5's quizzes as cmi5 (30 Nov), for ADL's cmi5 suite: every new kind and a bank draw.
  const phase5 = phase5Course(sample);
  writeFileSync('e2e/.output/phase5-cmi5-course.json', JSON.stringify(phase5));
  run(
    [
      'cargo run -q -p haoua-packager --bin haoua-pack --',
      '--course e2e/.output/phase5-cmi5-course.json',
      '--assets samples/assets',
      '--player packages/player/dist',
      '--fonts packages/player/fonts',
      '--standard cmi5',
      '--out e2e/.output/phase5-cmi5.zip',
    ].join(' '),
  );
  run(
    [
      'cargo run -q -p haoua-packager --bin haoua-preview --',
      '--player packages/player/dist',
      '--fonts packages/player/fonts',
      '--out-dir e2e/.output/preview',
    ].join(' '),
  );
}
