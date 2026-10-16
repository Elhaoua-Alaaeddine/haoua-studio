import type { ProjectBackend } from '../project/backend';
import type { ImportedAsset, ProjectInfo } from '../project/tauri-backend';

export type { ImportedAsset, ProjectInfo };

/**
 * What the editor needs from the machine it runs on. On the desktop: the Tauri commands and
 * the Windows file dialogs. In a plain browser: everything in memory, for end-to-end tests.
 */
export interface Platform {
  /** Reads and writes the open project. */
  readonly backend: ProjectBackend;
  /** This installation's device ID; must be known before the first save. */
  deviceId(): Promise<string>;
  /** `Documents\Haoua Studio`, where new projects and the sample go by default. */
  projectsFolder(): Promise<string>;
  createProject(parent: string, name: string, schemaVersion: number): Promise<ProjectInfo>;
  openProject(manifestPath: string): Promise<ProjectInfo>;
  /** Opens a .haouapkg as a new project folder in `parent`, "Name (2)" if Name is taken. */
  importPackage(packagePath: string, parent: string): Promise<ProjectInfo>;
  closeProject(): Promise<void>;
  /** URL the webview can load an asset of the open project from, by its key. */
  assetUrl(key: string): string;
  /** Stores picture bytes in the open project's assets, as a file called `name` would be. */
  importAssetBytes(bytes: Uint8Array, name: string): Promise<ImportedAsset>;
  /** Asks for a .haoua or .haouapkg file. Null when the author cancels. */
  pickProjectFile(): Promise<string | null>;
  /** Asks for a folder, starting in `start`. Null when the author cancels. */
  pickFolder(start: string): Promise<string | null>;
  /** The project file Haoua was launched with: a double-click on it in Explorer. */
  launchPath(): Promise<string | null>;
  /** Calls `listener` when a second launch asks the running window to open a project file. */
  onOpenRequested(listener: (path: string) => void): () => void;
  /** Lets the window close only after `beforeClose` has finished (saving the last edits). */
  onCloseRequested(beforeClose: () => Promise<void>): () => void;
}
