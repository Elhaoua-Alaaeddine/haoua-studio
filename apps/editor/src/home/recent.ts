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

export function loadRecent(storage: KeyValueStore): RecentProject[] {
  try {
    const parsed = JSON.parse(storage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(parsed) ? parsed.filter(isRecent) : [];
  } catch {
    return [];
  }
}

/** Puts the project at the top of the list, once. */
export function rememberProject(
  storage: KeyValueStore,
  info: ProjectInfo,
  now = new Date(),
): RecentProject[] {
  const entry: RecentProject = {
    name: info.manifest.name,
    manifestPath: info.manifestPath,
    folder: info.root,
    openedAt: now.toISOString(),
  };
  const others = loadRecent(storage).filter((p) => !samePath(p.manifestPath, info.manifestPath));
  return save(storage, [entry, ...others].slice(0, LIMIT));
}

export function forgetProject(storage: KeyValueStore, manifestPath: string): RecentProject[] {
  return save(
    storage,
    loadRecent(storage).filter((p) => !samePath(p.manifestPath, manifestPath)),
  );
}

function save(storage: KeyValueStore, list: RecentProject[]): RecentProject[] {
  try {
    storage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Storage full or blocked: the list just isn't remembered this time.
  }
  return list;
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
