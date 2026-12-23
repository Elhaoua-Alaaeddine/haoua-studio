// Vitest's side of scripts/test-files.mjs: on a full run, fails it when a test file of the
// repository's isn't among the files Vitest ran.
import { checkingAll, missingFiles, missingMessage } from './test-files.mjs';

export default class TestFilesReporter {
  onTestRunEnd(testModules) {
    if (!checkingAll()) return;
    const missing = missingFiles(
      'vitest',
      testModules.map((module) => module.moduleId),
    );
    if (missing.length) {
      console.error(`\n${missingMessage('Vitest', missing)}\n`);
      process.exitCode = 1;
    }
  }
}
