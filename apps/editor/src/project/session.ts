import {
  convertPlaceholders,
  MIGRATION_ORIGIN,
  migrateDoc,
  REMOTE_ORIGIN,
  readSchemaVersion,
} from '@haoua/schema';
import * as Y from 'yjs';
import { t } from '../i18n';
import type { ProjectBackend } from './backend';

export interface SessionOptions {
  /** Compact on open once the logs hold this many updates (ADR 0005). */
  compactAfterUpdates?: number;
  /** Quiet time after the last edit before it is written to the log. */
  autosaveDelayMs?: number;
  /** Told when a save fails, in words for the author; saving is retried. */
  onError?: (message: string) => void;
}

/** What the editor shows next to the project name. */
export type SaveStatus = 'saved' | 'waiting' | 'failed';

/** Edits reach the disk this long after the author stops typing (ADR 0005). */
export const AUTOSAVE_DELAY_MS = 1000;

/** Past this many update records, opening a project folds this device's logs into a snapshot. */
export const COMPACT_AFTER_UPDATES = 200;

/**
 * An open project: one Y.Doc merged from every device's snapshots and logs, saved as the
 * author works. There is no save button and no save prompt; Ctrl+S just flushes now.
 *
 * Crash recovery is reopening: everything flushed is in the log, so a crash loses at most
 * the edits of the last second.
 */
export class ProjectSession {
  /** Update records or snapshots that could not be read, for the log. */
  readonly notes: string[];
  private pending: Uint8Array[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private writing: Promise<unknown> = Promise.resolve();
  private closed = false;
  private saveStatus: SaveStatus = 'saved';
  private readonly statusListeners = new Set<(status: SaveStatus) => void>();
  private readonly delay: number;
  private readonly onError: (message: string) => void;

  private constructor(
    readonly doc: Y.Doc,
    private readonly backend: ProjectBackend,
    notes: string[],
    options: SessionOptions,
  ) {
    this.notes = notes;
    this.delay = options.autosaveDelayMs ?? AUTOSAVE_DELAY_MS;
    this.onError = options.onError ?? (() => {});
    doc.on('update', this.onUpdate);
  }

  /**
   * Loads the project: snapshots first, then every device's updates, then any migration the
   * course needs. A record that won't apply is skipped, never fatal.
   */
  static async open(
    backend: ProjectBackend,
    options: SessionOptions = {},
  ): Promise<ProjectSession> {
    const contents = await backend.read();
    const doc = new Y.Doc();
    const notes = [...contents.notes];
    doc.transact(() => {
      for (const [kind, list] of [
        ['snapshot', contents.snapshots],
        ['update', contents.updates],
      ] as const) {
        list.forEach((bytes, index) => {
          try {
            Y.applyUpdate(doc, bytes, REMOTE_ORIGIN);
          } catch {
            notes.push(`${kind} ${index + 1} could not be read; skipped`);
          }
        });
      }
    }, REMOTE_ORIGIN);
    const session = new ProjectSession(doc, backend, notes, options);
    // A new, empty project has no schema version yet; the editor sets the course up.
    if (readSchemaVersion(doc) !== undefined) {
      const migrated = migrateDoc(doc);
      // The manifest says which version the course is now (ADR 0004). The course itself
      // opens either way; a failure is a note, and the next open tries again.
      if (migrated.applied.length > 0) {
        await backend.recordSchemaVersion(migrated.to).catch(() => {
          session.notes.push('the manifest could not record the new schema version');
        });
      }
      // {ClientName} typed in text becomes a reference to that company detail (user, 26 Oct).
      // Saved like a migration and kept off the undo stack.
      convertPlaceholders(doc, MIGRATION_ORIGIN);
    }
    if (contents.updates.length >= (options.compactAfterUpdates ?? COMPACT_AFTER_UPDATES)) {
      try {
        await session.compact();
      } catch {
        // Compaction only saves space and time; the project opens either way.
        session.notes.push('compaction failed; it will be tried next time');
      }
    }
    return session;
  }

  /** True while edits are waiting to be written. */
  get hasUnsavedChanges(): boolean {
    return this.pending.length > 0;
  }

  get status(): SaveStatus {
    return this.saveStatus;
  }

  /** Calls `listener` whenever the save status changes. Returns the unsubscribe function. */
  onStatus(listener: (status: SaveStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  /**
   * Writes waiting edits now (Ctrl+S, the window losing focus, closing). Resolves true when
   * everything reached the disk.
   */
  flush(): Promise<boolean> {
    clearTimeout(this.timer);
    this.timer = undefined;
    const run = this.writing.then(() => this.writePending());
    this.writing = run;
    return run;
  }

  /**
   * Folds everything into one snapshot (the whole course) and lets the store retire this
   * device's older logs. Waiting edits are written first.
   */
  async compact(): Promise<void> {
    await this.flush();
    await this.backend.compact(Y.encodeStateAsUpdate(this.doc));
  }

  /** Writes what's left and stops listening. The document stays usable for reading. */
  async close(): Promise<boolean> {
    const saved = await this.flush();
    this.closed = true;
    this.doc.off('update', this.onUpdate);
    return saved;
  }

  private readonly onUpdate = (update: Uint8Array, origin: unknown) => {
    // What came from disk is already there. Everything else (edits, undo, migrations) is saved.
    if (origin === REMOTE_ORIGIN || this.closed) return;
    this.pending.push(update);
    if (this.saveStatus !== 'failed') this.setStatus('waiting');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.delay);
  };

  private setStatus(status: SaveStatus): void {
    if (status === this.saveStatus) return;
    this.saveStatus = status;
    for (const listener of this.statusListeners) listener(status);
  }

  private async writePending(): Promise<boolean> {
    if (this.pending.length === 0) {
      this.setStatus('saved');
      return true;
    }
    const batch =
      this.pending.length === 1 ? (this.pending[0] as Uint8Array) : Y.mergeUpdates(this.pending);
    this.pending = [];
    try {
      await this.backend.append(batch);
      // Edits made while this batch was being written are still waiting.
      this.setStatus(this.pending.length === 0 ? 'saved' : 'waiting');
      return true;
    } catch (error) {
      // Keep the edits and try again later; the author keeps working meanwhile.
      this.pending.unshift(batch);
      this.setStatus('failed');
      const reason = error instanceof Error ? error.message : String(error);
      this.onError(t('project.saveFailed', { reason }));
      if (!this.closed) {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => void this.flush(), this.delay * 5);
      }
      return false;
    }
  }
}
