import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { exeVersion, sourceVersion } from './app-version.mjs';

const ROOT = resolve(import.meta.dirname, '..');

describe('versions without starting the app', () => {
  it('reads the source version from tauri.conf.json', () => {
    const conf = JSON.parse(
      readFileSync(join(ROOT, 'apps/editor/src-tauri/tauri.conf.json'), 'utf8'),
    );
    expect(sourceVersion(ROOT)).toBe(conf.version);
  });

  // Windows only: a program's version from its file details, here Node's own.
  it.runIf(process.platform === 'win32')('reads an exe’s version from its file details', () => {
    expect(process.version).toBe(`v${exeVersion(process.execPath)}`);
  });
});
