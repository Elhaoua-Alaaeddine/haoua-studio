import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { open } from '@tauri-apps/plugin-dialog';
import { t } from '../i18n';
import {
  closeProject,
  createProject,
  ensureDeviceId,
  type ImportedAsset,
  importPackage,
  openProject,
  TauriBackend,
} from '../project/tauri-backend';
import { joinPath } from './paths';
import type { Platform, ProjectInfo } from './platform';

/** The desktop app: project files through the Tauri commands, Windows file dialogs. */
export class TauriPlatform implements Platform {
  readonly backend = new TauriBackend();

  /** The open project's folder, for asset URLs. */
  private root: string | null = null;

  deviceId = ensureDeviceId;

  createProject(parent: string, name: string, schemaVersion: number): Promise<ProjectInfo> {
    return this.opened(createProject(parent, name, schemaVersion));
  }

  openProject(manifestPath: string): Promise<ProjectInfo> {
    return this.opened(openProject(manifestPath));
  }

  importPackage(packagePath: string, parent: string): Promise<ProjectInfo> {
    return this.opened(importPackage(packagePath, parent));
  }

  async closeProject(): Promise<void> {
    await closeProject();
    this.root = null;
  }

  assetUrl(key: string): string {
    // Served by Tauri's asset protocol, which allows only the open project's assets folder.
    return this.root ? convertFileSrc(joinPath(this.root, 'assets', key)) : '';
  }

  private async opened(opening: Promise<ProjectInfo>): Promise<ProjectInfo> {
    const info = await opening;
    this.root = info.root;
    return info;
  }

  projectsFolder(): Promise<string> {
    return invoke<string>('projects_folder');
  }

  importAssetBytes(bytes: Uint8Array, name: string): Promise<ImportedAsset> {
    // Raw body for the bytes; the name rides in a header, percent-encoded for Arabic names.
    return invoke<ImportedAsset>('import_asset_bytes', bytes, {
      headers: { 'x-file-name': encodeURIComponent(name) },
    });
  }

  async pickProjectFile(): Promise<string | null> {
    const picked = await open({
      title: t('home.openTitle'),
      multiple: false,
      directory: false,
      filters: [{ name: t('home.projectFiles'), extensions: ['haoua', 'haouapkg'] }],
    });
    return typeof picked === 'string' ? picked : null;
  }

  async pickFolder(start: string): Promise<string | null> {
    const picked = await open({
      title: t('newProject.chooseFolder'),
      directory: true,
      multiple: false,
      defaultPath: start,
    });
    return typeof picked === 'string' ? picked : null;
  }

  launchPath(): Promise<string | null> {
    return invoke<string | null>('launch_path');
  }

  onOpenRequested(listener: (path: string) => void): () => void {
    const stop = listen<string>('open-requested', (event) => listener(event.payload));
    return () => void stop.then((unlisten) => unlisten());
  }

  onCloseRequested(beforeClose: () => Promise<void>): () => void {
    // Tauri waits for the handler, then closes the window unless it was prevented.
    const stop = getCurrentWindow().onCloseRequested(() => beforeClose());
    return () => void stop.then((unlisten) => unlisten());
  }
}
