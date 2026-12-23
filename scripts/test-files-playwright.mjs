// Playwright's side of scripts/test-files.mjs: on a full run, fails it when a test file of the
// repository's that this config runs isn't among the files with tests in the run. `runner`
// names the config's files in RUNNERS.
import { checkingAll, missingFiles, missingMessage } from './test-files.mjs';

export default class TestFilesReporter {
  constructor({ runner }) {
    this.runner = runner;
    this.files = [];
  }

  onBegin(_config, suite) {
    this.files = [...new Set(suite.allTests().map((test) => test.location.file))];
  }

  onEnd() {
    if (!checkingAll()) return;
    const missing = missingFiles(this.runner, this.files);
    if (!missing.length) return;
    console.error(`\n${missingMessage(`Playwright (${this.runner})`, missing)}\n`);
    return { status: 'failed' };
  }

  printsToStdio() {
    return false;
  }
}
