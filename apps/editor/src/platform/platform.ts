import type { SheetTable, WordDocument } from '@haoua/schema';
import type { ProjectBackend } from '../project/backend';
import type { ProjectSession } from '../project/session';
import type { ImportedAsset, ProjectInfo } from '../project/tauri-backend';

export type { ImportedAsset, ProjectInfo };

export interface PublishRequest {
  courseJson: string;
  standard: 'scorm2004' | 'scorm12';
  /** The .zip chosen in the save dialog. */
  output: string;
}

export interface Published {
  path: string;
  files: number;
  bytes: number;
}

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
  /**
   * The preview page, served from an origin of its own and fully sandboxed (ADR 0010); null
   * where there is none (a plain browser without the test server).
   */
  readonly previewUrl: string | null;
  /** Picture files the preview page can't load from its own origin, by asset key. */
  previewAssets(keys: string[]): Record<string, Blob>;
  /** Copies a file the author picked or dropped into the open project's assets. */
  importAsset(source: string): Promise<ImportedAsset>;
  /** Stores picture bytes in the open project's assets, as a file called `name` would be. */
  importAssetBytes(bytes: Uint8Array, name: string): Promise<ImportedAsset>;
  /** Asks for a .haoua or .haouapkg file. Null when the author cancels. */
  pickProjectFile(): Promise<string | null>;
  /** Asks for one or more pictures. Empty when the author cancels. */
  pickPictures(): Promise<string[]>;
  /** Asks for a folder, starting in `start`. Null when the author cancels. */
  pickFolder(start: string): Promise<string | null>;
  /** Asks where to save a SCORM package, suggesting `suggested`. Null when the author cancels. */
  pickPackageFile(suggested: string): Promise<string | null>;
  /** Builds the SCORM zip from course.json and the open project's pictures (stage H7). */
  publish(request: PublishRequest): Promise<Published>;
  /** Asks where to save the project as one .haouapkg file. Null when the author cancels. */
  pickSingleFileExport(suggested: string): Promise<string | null>;
  /**
   * "Export as single file" (decision 6): saves waiting edits, then writes the open project
   * as one .haouapkg for email or backup. Returns where it went.
   */
  exportSingleFile(session: ProjectSession, output: string): Promise<string>;
  /** Asks where to save the translation table, suggesting `suggested`. Null when cancelled. */
  pickTranslationExport(suggested: string): Promise<string | null>;
  /** Asks for a translated workbook to import. Null when the author cancels. */
  pickTranslationImport(): Promise<string | null>;
  /** Saves the translation table as an Excel workbook (ADR 0013); returns where. */
  exportTranslationTable(table: SheetTable, path: string): Promise<string>;
  /** Reads a translated workbook back, with its formatting. */
  importTranslationTable(path: string): Promise<SheetTable>;
  /** Asks for a Word script (.docx) to import. Null when the author cancels. */
  pickScriptFile(): Promise<string | null>;
  /** Reads a Word document as paragraphs and tables, for the script importer (ADR 0017). */
  readScript(path: string): Promise<WordDocument>;
  /** Asks where to save the Word template for scripts, suggesting `suggested`. Null when cancelled. */
  pickTemplateSave(suggested: string): Promise<string | null>;
  /** Saves the Word template for scripts (.dotx); returns where. */
  saveScriptTemplate(path: string): Promise<string>;
  /** The project file Haoua was launched with: a double-click on it in Explorer. */
  launchPath(): Promise<string | null>;
  /** Calls `listener` when a second launch asks the running window to open a project file. */
  onOpenRequested(listener: (path: string) => void): () => void;
  /** Calls `listener` with the files dropped on the window from Explorer, and where (CSS px). */
  onFilesDropped(listener: (paths: string[], at: { x: number; y: number }) => void): () => void;
  /** Lets the window close only after `beforeClose` has finished (saving the last edits). */
  onCloseRequested(beforeClose: () => Promise<void>): () => void;
}
