import type * as Y from 'yjs';
import { BACKGROUND_MIGRATION } from './background';
import { AUDIO_MIGRATION } from './clips';
import { COLOUR_ROLES_MIGRATION } from './colour-roles-migration';
import { CONDITIONS_MIGRATION } from './conditions';
import { CLIENT_PROFILES_MIGRATION } from './details';
import { QUIZ_MIGRATION } from './grading';
import { GROUPS_MIGRATION } from './groups';
import { LANGUAGES_MIGRATION } from './languages';
import { MEDIA_MIGRATION } from './media';
import { NAVIGATION_MIGRATION } from './navigation';
import { MIGRATION_ORIGIN } from './origins';
import { PANELS_MIGRATION } from './panels';
import { PATHS_MIGRATION } from './paths';
import { getRoots } from './roots';
import { SCENARIO_MIGRATION } from './scenario';
import { SCRIPTS_MIGRATION } from './script';
import { TIMELINE_MIGRATION } from './timeline';
import { VECTORS_MIGRATION } from './vectors';
import { SCHEMA_VERSION } from './version';
import { VIDEO_MIGRATION } from './video';

export interface Migration {
  /** The schema version this migration produces. It runs on documents at `to - 1`. */
  readonly to: number;
  readonly description: string;
  /**
   * Two devices may run the same migration on the same course before they sync, so the
   * result must converge: set map keys to values computed from existing data, and never
   * append to arrays or create a nested type that may already exist.
   */
  migrate(doc: Y.Doc): void;
}

/** Shipped migrations, oldest first. */
export const MIGRATIONS: readonly Migration[] = [
  COLOUR_ROLES_MIGRATION,
  SCRIPTS_MIGRATION,
  CLIENT_PROFILES_MIGRATION,
  TIMELINE_MIGRATION,
  VECTORS_MIGRATION,
  AUDIO_MIGRATION,
  BACKGROUND_MIGRATION,
  PATHS_MIGRATION,
  PANELS_MIGRATION,
  CONDITIONS_MIGRATION,
  MEDIA_MIGRATION,
  QUIZ_MIGRATION,
  NAVIGATION_MIGRATION,
  VIDEO_MIGRATION,
  LANGUAGES_MIGRATION,
  SCENARIO_MIGRATION,
  GROUPS_MIGRATION,
];

export class NotACourseError extends Error {
  constructor() {
    super('This file is not a Haoua Studio course, or it is damaged.');
    this.name = 'NotACourseError';
  }
}

export class SchemaTooNewError extends Error {
  constructor(
    readonly found: number,
    readonly supported: number,
  ) {
    super(
      'This course was saved by a newer version of Haoua Studio. Update Haoua Studio to open it.',
    );
    this.name = 'SchemaTooNewError';
  }
}

export function readSchemaVersion(doc: Y.Doc): number | undefined {
  const version = getRoots(doc).meta.get('schemaVersion');
  return typeof version === 'number' && Number.isInteger(version) ? version : undefined;
}

export interface MigrationResult {
  from: number;
  to: number;
  /** Descriptions of the migrations that ran, in order. */
  applied: string[];
}

/**
 * Brings a course up to `target` (the current schema version) in one transaction with
 * MIGRATION_ORIGIN, so the change never lands on anyone's undo stack.
 */
export function migrateDoc(
  doc: Y.Doc,
  options: { migrations?: readonly Migration[]; target?: number } = {},
): MigrationResult {
  const migrations = options.migrations ?? MIGRATIONS;
  const target = options.target ?? SCHEMA_VERSION;
  const from = readSchemaVersion(doc);
  if (from === undefined) throw new NotACourseError();
  if (from > target) throw new SchemaTooNewError(from, target);

  const steps: Migration[] = [];
  for (let version = from + 1; version <= target; version++) {
    const step = migrations.find((migration) => migration.to === version);
    if (!step) throw new Error(`Haoua Studio has no migration to schema version ${version}.`);
    steps.push(step);
  }
  if (steps.length > 0) {
    doc.transact(() => {
      for (const step of steps) {
        step.migrate(doc);
        getRoots(doc).meta.set('schemaVersion', step.to);
      }
    }, MIGRATION_ORIGIN);
  }
  return { from, to: target, applied: steps.map((step) => step.description) };
}
