import { newId } from '@haoua/schema';
import { invoke } from '@tauri-apps/api/core';
import * as Y from 'yjs';
import type { ProjectBackend, ProjectContents } from './backend';
import { decodeProjectContents } from './frames';
import type { ProjectSession } from './session';

export interface ProjectManifest {
  format: string;
  formatVersion: number;
  projectId: string;
  name: string;
  schemaVersion: number;
  createdAt: string;
  createdWith: string;
}

export interface ProjectInfo {
  root: string;
  manifestPath: string;
  manifest: ProjectManifest;
}

/** The real project folder, through the Tauri commands in src-tauri/src/project.rs. */
export class TauriBackend implements ProjectBackend {
  async read(): Promise<ProjectContents> {
    return decodeProjectContents(await invoke<ArrayBuffer>('read_project'));
  }

  async append(update: Uint8Array): Promise<void> {
    // Sent as the raw request body, not as JSON.
    await invoke('append_update', update);
  }

  async compact(snapshot: Uint8Array): Promise<void> {
    await invoke('compact_project', snapshot);
  }
  async recordSchemaVersion(version: number): Promise<void> {
    await invoke('set_schema_version', { schemaVersion: version });
  }
}

/** This installation's device ID, created once on first run. */
export function ensureDeviceId(): Promise<string> {
  return invoke<string>('device_id', {
    candidate: newId(),
    createdAt: new Date().toISOString(),
  });
}

/** Creates `<parent>/<name>/` and opens it; each opening is a new editing session. */
export function createProject(
  parent: string,
  name: string,
  schemaVersion: number,
): Promise<ProjectInfo> {
  return invoke<ProjectInfo>('create_project', {
    parent,
    project: { name, projectId: newId(), schemaVersion, createdAt: new Date().toISOString() },
    sessionId: newId(),
  });
}

export function openProject(manifestPath: string): Promise<ProjectInfo> {
  return invoke<ProjectInfo>('open_project', { manifestPath, sessionId: newId() });
}

/** A file imported into the project's content-addressed assets folder. */
export interface ImportedAsset {
  key: string;
  sha256: string;
  ext: string;
  mime: string;
  bytes: number;
  name: string;
}

/** Copies a file the author picked into the open project's assets. */
export function importAsset(source: string): Promise<ImportedAsset> {
  return invoke<ImportedAsset>('import_asset', { source });
}

/**
 * "Export as single file": saves waiting edits, folds the course into a fresh snapshot, then
 * writes the manifest, that snapshot and the assets into one .haouapkg.
 */
export async function exportPackage(session: ProjectSession, output: string): Promise<void> {
  await session.flush();
  const report = await invoke<{ snapshot: string }>(
    'compact_project',
    Y.encodeStateAsUpdate(session.doc),
  );
  await invoke('export_package', { output, snapshot: report.snapshot });
}

/** Opens a .haouapkg as a new project folder inside `parent`. */
export function importPackage(packagePath: string, parent: string): Promise<ProjectInfo> {
  return invoke<ProjectInfo>('import_package', {
    package: packagePath,
    parent,
    sessionId: newId(),
  });
}

export function closeProject(): Promise<void> {
  return invoke('close_project');
}
