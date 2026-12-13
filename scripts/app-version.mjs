// Versions without starting the app (user, 13 Dec 2026): the source's from tauri.conf.json, and a
// build's from its exe's file details, which Windows reads from the file. Starting
// haoua-editor.exe, even with --version, opens the real app on the user's own settings.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The version the source builds: apps/editor/src-tauri/tauri.conf.json. */
export function sourceVersion(root) {
  return JSON.parse(readFileSync(join(root, 'apps/editor/src-tauri/tauri.conf.json'), 'utf8'))
    .version;
}

/** A built haoua-editor.exe's version, from its file details. Never runs it. */
export function exeVersion(exe) {
  const script = `(Get-Item -LiteralPath $env:HAOUA_EXE).VersionInfo.ProductVersion`;
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    encoding: 'utf8',
    env: { ...process.env, HAOUA_EXE: exe },
  }).trim();
}
