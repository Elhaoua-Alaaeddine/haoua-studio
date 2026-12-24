import { fields, keepUnknown } from '@haoua/schema';
import { samePath } from '../platform/paths';
import type { ProjectInfo } from '../platform/platform';

/** A project on the home screen's recent list. Kept in the editor's local storage. */
export interface RecentProject {
  name: string;
  manifestPath: string;
  folder: string;
  openedAt: string;
}

const KEY = 'haoua.recentProjects';
const LIMIT = 12;

/** Storage that may be missing or full: the list is a convenience, never a reason to fail. */
type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>;

/** An entry's fields this version knows; a newer Haoua's others are kept (ADR 0061). */
const RECENT_FIELDS = fields({ name: null, manifestPath: null, folder: null, openedAt: null });

/** The list as stored, entries this version can't read included. */
function stored(storage: KeyValueStore): unknown[] {
  try {
    const parsed = JSON.parse(storage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function loadRecent(storage: KeyValueStore): RecentProject[] {
  return stored(storage).filter(isRecent);
}

/** The stored entries but `manifestPath`'s, which is returned apart, if there is one. */
function without(storage: KeyValueStore, manifestPath: string) {
  const all = stored(storage);
  const mine = (each: unknown) => isRecent(each) && samePath(each.manifestPath, manifestPath);
  return { entry: all.find(mine), others: all.filter((each) => !mine(each)) };
}

/** Puts the project at the top of the list, once. */
export function rememberProject(
  storage: KeyValueStore,
  info: ProjectInfo,
  now = new Date(),
): RecentProject[] {
  const { entry: before, others } = without(storage, info.manifestPath);
  const entry: RecentProject = keepUnknown(
    before,
    {
      name: info.manifest.name,
      manifestPath: info.manifestPath,
      folder: info.root,
      openedAt: now.toISOString(),
    },
    RECENT_FIELDS,
  );
  return save(storage, [entry, ...others].slice(0, LIMIT));
}

export function forgetProject(storage: KeyValueStore, manifestPath: string): RecentProject[] {
  return save(storage, without(storage, manifestPath).others);
}

/**
 * Saves the list, entries this version can't read and fields it doesn't know as they were
 * (ADR 0061); returns the projects it lists.
 */
function save(storage: KeyValueStore, list: unknown[]): RecentProject[] {
  try {
    storage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Storage full or blocked: the list just isn't remembered this time.
  }
  return list.filter(isRecent);
}

function isRecent(value: unknown): value is RecentProject {
  const entry = value as Partial<RecentProject> | null;
  return (
    typeof entry?.name === 'string' &&
    typeof entry.manifestPath === 'string' &&
    typeof entry.folder === 'string' &&
    typeof entry.openedAt === 'string'
  );
}
