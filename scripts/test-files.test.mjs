import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  fromRoot,
  missingFiles,
  missingMessage,
  ROOT,
  repositoryTestFiles,
  runnerOf,
} from './test-files.mjs';

describe('the repository’s test files and their runners', () => {
  it('gives every test file in the repository a runner', () => {
    const files = repositoryTestFiles();
    expect(files.length).toBeGreaterThan(250);
    expect(files.filter((file) => !runnerOf(file))).toEqual([]);
  });

  it('knows which runner runs which file', () => {
    expect(runnerOf('packages/player/src/player.test.ts')).toBe('vitest');
    expect(runnerOf('apps/editor/src/app/app.test.tsx')).toBe('vitest');
    expect(runnerOf('scripts/noto/noto.test.mjs')).toBe('vitest');
    expect(runnerOf('e2e/editor/added-languages.spec.ts')).toBe('e2e');
    expect(runnerOf('e2e/player/fonts.spec.ts')).toBe('e2e');
    expect(runnerOf('e2e/moodle/login.spec.ts')).toBe('moodle');
    expect(runnerOf('e2e/app/startup.spec.ts')).toBe('app');
    expect(runnerOf('e2e/older/added-language-in-older.spec.ts')).toBe('older');
    expect(runnerOf('e2e/older/code/older-code.test.ts')).toBe('older-code');
    expect(runnerOf('crates/store/tests/store.test.ts')).toBeUndefined();
  });

  it('names the files a run didn’t find, whatever spelling its paths have', () => {
    const files = [
      'packages/a/src/one.test.ts',
      'packages/a/src/two.test.ts',
      'e2e/player/x.spec.ts',
    ];
    const one = join(ROOT, 'packages', 'a', 'src', 'one.test.ts');
    expect(missingFiles('vitest', [one], files)).toEqual(['packages/a/src/two.test.ts']);
    expect(missingFiles('vitest', [one, 'packages/a/src/two.test.ts'], files)).toEqual([]);
    expect(fromRoot(one.replaceAll('\\', '/'))).toBe('packages/a/src/one.test.ts');
    // What Vitest gave for the files it couldn't load under the short temp path (23 Dec 2026).
    expect(missingFiles('vitest', ['/src/one.test.ts', '/src/two.test.ts'], files)).toEqual([
      'packages/a/src/one.test.ts',
      'packages/a/src/two.test.ts',
    ]);
    // Another runner's files are not this one's to find.
    expect(missingFiles('e2e', [], files)).toEqual(['e2e/player/x.spec.ts']);
  });

  it('says what didn’t run', () => {
    expect(missingMessage('Vitest', ['packages/a/src/two.test.ts'])).toBe(
      "Vitest didn't find 1 of the repository's test files, so they didn't run:\n  packages/a/src/two.test.ts",
    );
  });
});
