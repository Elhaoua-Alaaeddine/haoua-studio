// @vitest-environment happy-dom
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';
import { afterEach, describe, expect, it } from 'vitest';
import { MemoryProjectFolder } from './memory-backend';
import { ProjectSession } from './session';
import {
  createProject,
  ensureDeviceId,
  exportPackage,
  openProject,
  TauriBackend,
} from './tauri-backend';

afterEach(() => clearMocks());

describe('TauriBackend', () => {
  it('reads the binary reply of read_project', async () => {
    // The shared test vector, also checked by the Rust encoder in src-tauri/src/frames.rs.
    const vector = new Uint8Array([
      1, 0, 0, 0, 3, 0, 0, 0, 1, 2, 3, 1, 0, 0, 0, 1, 0, 0, 0, 9, 91, 93,
    ]);
    mockIPC((command) => (command === 'read_project' ? vector.buffer : null));
    expect(await new TauriBackend().read()).toEqual({
      snapshots: [new Uint8Array([1, 2, 3])],
      updates: [new Uint8Array([9])],
      notes: [],
    });
  });

  it('sends updates as raw bytes to append_update', async () => {
    const calls: Array<{ command: string; payload: unknown }> = [];
    mockIPC((command, payload) => {
      calls.push({ command, payload });
    });
    await new TauriBackend().append(new Uint8Array([7, 7]));
    expect(calls).toEqual([{ command: 'append_update', payload: new Uint8Array([7, 7]) }]);
  });

  it('passes a new device ID candidate, and new session IDs on create and open', async () => {
    const calls: Array<{ command: string; payload: Record<string, unknown> }> = [];
    mockIPC((command, payload) => {
      calls.push({ command, payload: payload as Record<string, unknown> });
      return command === 'device_id'
        ? 'devAAAAAAAAA'
        : { root: 'C:/p', manifestPath: 'C:/p/p.haoua' };
    });
    expect(await ensureDeviceId()).toBe('devAAAAAAAAA');
    await createProject('C:/Courses', 'Phishing basics', 1);
    await openProject('C:/Courses/Phishing basics/Phishing basics.haoua');
    expect(calls.map((call) => call.command)).toEqual([
      'device_id',
      'create_project',
      'open_project',
    ]);
    expect(calls[0]?.payload.candidate).toMatch(/^[0-9A-Za-z]{12}$/);
    expect(calls[1]?.payload).toMatchObject({
      parent: 'C:/Courses',
      project: { name: 'Phishing basics', schemaVersion: 1 },
    });
    expect(calls[1]?.payload.sessionId).toMatch(/^[0-9A-Za-z]{12}$/);
    expect(calls[2]?.payload.sessionId).not.toBe(calls[1]?.payload.sessionId);
  });
});

describe('export as single file', () => {
  it('flushes, compacts, then packages exactly the snapshot it just wrote', async () => {
    const session = await ProjectSession.open(new MemoryProjectFolder().device('devAAAAAAAAA'));
    const calls: Array<{ command: string; payload: unknown }> = [];
    mockIPC((command, payload) => {
      calls.push({ command, payload });
      return command === 'compact_project' ? { snapshot: 'a'.repeat(64) } : 3;
    });
    await exportPackage(session, 'C:/Backups/Course.haouapkg');
    expect(calls.map((call) => call.command)).toEqual(['compact_project', 'export_package']);
    expect(calls[0]?.payload).toBeInstanceOf(Uint8Array);
    expect(calls[1]?.payload).toEqual({
      output: 'C:/Backups/Course.haouapkg',
      snapshot: 'a'.repeat(64),
    });
  });
});
