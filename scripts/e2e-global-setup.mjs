// Playwright global setup (plain JS: the e2e sources have no Node types).
import { execSync } from 'node:child_process';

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
  run(
    [
      'cargo run -q -p haoua-packager --bin haoua-preview --',
      '--player packages/player/dist',
      '--fonts packages/player/fonts',
      '--out-dir e2e/.output/preview',
    ].join(' '),
  );
}
