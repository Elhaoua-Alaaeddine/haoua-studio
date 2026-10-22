import type { ProjectBackend, ProjectContents } from './backend';

/**
 * A project folder in memory, shared by several simulated devices, with the same rules as
 * the real one: each device writes only its own logs and snapshots.
 */
export class MemoryProjectFolder {
  readonly logs = new Map<string, Uint8Array[]>();
  readonly snapshots = new Map<string, Uint8Array[]>();
  /** The manifest's schema version, as the last migration recorded it. */
  schemaVersion: number | null = null;

  /** A backend acting as one device. */
  device(deviceId: string): MemoryBackend {
    return new MemoryBackend(this, deviceId);
  }
}

export class MemoryBackend implements ProjectBackend {
  /** Set to make the next writes fail, as a full disk or a lost network drive would. */
  failWrites = false;

  constructor(
    readonly folder: MemoryProjectFolder,
    readonly deviceId: string,
  ) {}

  async read(): Promise<ProjectContents> {
    return {
      snapshots: [...this.folder.snapshots.values()].flat().map((bytes) => bytes.slice()),
      updates: [...this.folder.logs.values()].flat().map((bytes) => bytes.slice()),
      notes: [],
    };
  }

  async append(update: Uint8Array): Promise<void> {
    if (this.failWrites) throw new Error('The disk is full.');
    const log = this.folder.logs.get(this.deviceId) ?? [];
    log.push(update.slice());
    this.folder.logs.set(this.deviceId, log);
  }

  async compact(snapshot: Uint8Array): Promise<void> {
    if (this.failWrites) throw new Error('The disk is full.');
    this.folder.snapshots.set(this.deviceId, [snapshot.slice()]);
    this.folder.logs.set(this.deviceId, []);
  }
  async recordSchemaVersion(version: number): Promise<void> {
    this.folder.schemaVersion = version;
  }
}
