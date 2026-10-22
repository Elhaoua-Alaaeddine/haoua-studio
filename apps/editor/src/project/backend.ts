/** What loading a project hands the editor: every device's snapshots and update records. */
export interface ProjectContents {
  snapshots: Uint8Array[];
  updates: Uint8Array[];
  /** What the store skipped and why (half-synced files, a crash's torn tail). Not errors. */
  notes: string[];
}

/**
 * Where a project's files live. The Tauri backend talks to the real folder through the
 * store; the memory backend stands in for it in tests and when the editor runs in a browser.
 */
export interface ProjectBackend {
  read(): Promise<ProjectContents>;
  /** Appends one update to this device's log for this session, flushed to disk. */
  append(update: Uint8Array): Promise<void>;
  /** Saves a snapshot of the whole course and retires this device's older logs (ADR 0005). */
  compact(snapshot: Uint8Array): Promise<void>;
  /** Records the course's schema version in the manifest after a migration (ADR 0004). */
  recordSchemaVersion(version: number): Promise<void>;
}
