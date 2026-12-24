import type { AudioFile, SheetTable, WordDocument } from '@haoua/schema';
import type { ProjectBackend } from '../project/backend';
import type { ProjectSession } from '../project/session';
import type { ImportedAsset, ProjectInfo } from '../project/tauri-backend';

export type { ImportedAsset, ProjectInfo };

/** A file to convert as it comes in (stage Z, ADR 0031). */
export interface MediaRequest {
  source: string;
  kind: 'video' | 'voice' | 'music';
  /** The course's audio bitrate, in kbit/s. */
  kbps: number;
  evenLoudness: boolean;
  /**
   * Stage AC (decision 58): a file already in the project, by its asset key, instead of
   * `source`: sound that went in unconverted, converted once Windows' encoders are there.
   */
  asset?: string;
  /** The name the author knows the file by, for the converted file's name. */
  name?: string;
}

/** The file stored in the project, converted or as it was. */
export interface ConvertedMedia extends ImportedAsset {
  durationMs: number;
  width?: number | null;
  height?: number | null;
  /** False when it was already as needed and copied in as it is. */
  converted: boolean;
  /**
   * True when a sound went in as it came because Windows' media encoders are missing (Windows N
   * without the Media Feature Pack). The author is told what to install.
   */
  encodersMissing?: boolean;
  /**
   * Session 3 on 0.8.6 (ADR 0052): a voiceover's pauses, from and to in milliseconds, found by
   * FFmpeg's silencedetect in the stored file.
   */
  pauses?: Array<[number, number]>;
}

/** A conversion the author cancelled. */
export class MediaCancelled extends Error {
  constructor() {
    super('Cancelled.');
    this.name = 'MediaCancelled';
  }
}

export interface PublishRequest {
  courseJson: string;
  standard: 'scorm2004' | 'scorm12' | 'cmi5';
  /** The .zip chosen in the save dialog. */
  output: string;
}

/** The client profiles in a folder (stage J2); files that couldn't be read, by name. */
/** Stage P (ADR 0037): the author's settings for AI assistants. */
export interface AiSettings {
  /** "Let AI apps on this PC use Haoua". */
  enabled: boolean;
  /** Each app the author answered, by the name it reports: allowed or refused. */
  apps: Record<string, boolean>;
}

/** A request from an AI app, through `--mcp` and the pipe. */
export interface AiRequest {
  id: number;
  tool: string;
  arguments: Record<string, unknown>;
  /** The name the app reported. */
  client: string;
}

/** What the window answers: `unavailable` when it needs a project and none is open. */
export interface AiAnswer {
  status: 'ok' | 'refused' | 'unavailable';
  text: string;
}

export interface ProfilesFolder {
  folder: string;
  change: 'renamed' | 'kept' | 'followed' | null;
}

export interface ProfileListing {
  kits: Array<{ path: string; kit: unknown }>;
  problems: string[];
}

/**
 * A logo to save in a profile: a picture file, `kit:logos/<file>` to keep the kit's own, or
 * `asset:<key>` for a picture of the open project.
 */
export interface ProfileLogoSource {
  slot: 'client' | 'ours';
  language: 'base' | 'ar';
  source: string;
}

export interface SaveProfileRequest {
  folder: string;
  /** The kit file being saved over, or null for a new one. */
  replacing: string | null;
  fileName: string;
  kit: unknown;
  logos: ProfileLogoSource[];
  /**
   * Stage AQ: the brand fonts' faces, each saved as `fonts/<entry>`: `asset:<key>` from the
   * open project, or `kit:fonts/<file>` kept from the kit being replaced.
   */
  fonts?: Array<{ entry: string; source: string }>;
}

export interface CopyProjectRequest {
  /** The course to start from, as a Yjs update. */
  snapshot: Uint8Array;
  parent: string;
  name: string;
  projectId: string;
  schemaVersion: number;
  createdAt: string;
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
export interface UpdateStatus {
  enabled: boolean;
  version: string;
}

export interface AvailableUpdate {
  version: string;
  notes: string | null;
}

/** A text file the editor writes: an outline (.json), the AI guide (.md) or captions (.srt). */
export type TextKind = 'outline' | 'guide' | 'captions';

/** Stage AJ: what New project learns about a name before it creates the project. */
export interface FreeProjectName {
  free: string;
  existing: string | null;
}

/** Stage AQ (ADR 0060): a font family installed on this computer, as the font menu lists it. */
export interface InstalledFont {
  family: string;
  /** How many faces it has: Regular, Bold, Italic… */
  faces: number;
  /** The languages asked about whose letters it can't all show. */
  missing: string[];
}

/** A font family copied into the project: each face a WOFF2 file among its assets. */
export interface ImportedFont {
  family: string;
  faces: Array<{
    asset: ImportedAsset;
    /** Its name in the font: Regular, Bold Italic. */
    style: string;
    weight: number;
    /** A variable font's weights. */
    weightRange?: [number, number];
    italic: boolean;
  }>;
}

export interface Platform {
  /** Reads and writes the open project. */
  readonly backend: ProjectBackend;
  /** This installation's device ID; must be known before the first save. */
  deviceId(): Promise<string>;
  /** `Documents\Haoua Studio`, where new projects and the sample go by default. */
  projectsFolder(): Promise<string>;
  createProject(parent: string, name: string, schemaVersion: number): Promise<ProjectInfo>;
  /**
   * Stage AJ: the name if `parent` has nothing by it, else the first free "Name 2", "Name 3";
   * and the project already there by that name, by its `.haoua` file, when there is one.
   */
  freeProjectName(parent: string, name: string): Promise<FreeProjectName>;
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
  /** An asset of the open project, by key, as bytes (stage W: copied into another project). */
  readAssetBytes(key: string): Promise<Uint8Array>;
  /** This build's version, and whether it checks for updates (ADR 0028). */
  updateStatus(): Promise<UpdateStatus>;
  /** A newer version, if there is one. Rejects, saying so, when updates are off. */
  checkForUpdate(): Promise<AvailableUpdate | null>;
  /** Downloads and installs the newer version; Haoua Studio closes and opens it. */
  installUpdate(): Promise<void>;
  /** Writes a problem to the local error log (ADR 0028). Never throws. */
  logProblem(source: string, message: string, detail?: string): void;
  /** Version, Windows, WebView2 and the latest problems, for a bug report. */
  diagnostics(): Promise<string>;
  /** Asks for a .haoua or .haouapkg file. Null when the author cancels. */
  pickProjectFile(): Promise<string | null>;
  /** Asks for one or more pictures. Empty when the author cancels. */
  pickPictures(): Promise<string[]>;
  /** Asks for one audio file (MP3, M4A or WAV), for the course's music. Null when cancelled. */
  pickAudioFile(): Promise<string | null>;
  /** Asks for one video (MP4, MOV, AVI, WMV, MKV), stages Y and Z. Null when the author cancels. */
  pickVideoFile(): Promise<string | null>;
  /** Asks for one font file (TTF, OTF, TTC, OTC, WOFF, WOFF2). Null when cancelled. */
  pickFontFile(): Promise<string | null>;
  /**
   * Stage AQ (ADR 0060): the font families installed on this computer, by name, each with the
   * languages in `letters` (language id to the letters its text needs) it can't show all of.
   */
  installedFonts(letters: Record<string, string>): Promise<InstalledFont[]>;
  /** Copies an installed family into the open project: every face, as WOFF2. */
  importInstalledFont(family: string): Promise<ImportedFont>;
  /** Copies every family in a font file into the open project, each face as WOFF2. */
  importFontFile(path: string): Promise<ImportedFont[]>;
  /**
   * Converts a file into the open project (stage Z): a video to MP4 unless it already is one
   * browsers play, a sound to M4A (AAC) at the course's bitrate with loudness evened out. `onProgress`
   * hears 0 to 1. `done` rejects with MediaCancelled after `cancelMedia(job)`.
   */
  convertMedia(
    request: MediaRequest,
    onProgress: (fraction: number) => void,
  ): { job: string; done: Promise<ConvertedMedia> };
  cancelMedia(job: string): Promise<void>;
  /**
   * Session 3 on 0.8.6 (ADR 0052): the pauses in a recording already in the project, for one
   * imported before Haoua found them on import.
   */
  findPauses(asset: string): Promise<Array<[number, number]>>;
  /** Whether Windows' media encoders are there (decision 58). */
  mediaEncodersAvailable(): Promise<boolean>;
  /** Asks for a caption file (.vtt or .srt). Null when the author cancels. */
  pickCaptionFile(): Promise<string | null>;
  /** A caption file as text. Refuses other files, and text that isn't Unicode, in words. */
  readCaptionFile(path: string): Promise<string>;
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
  /** Asks where to save the recording list, suggesting `suggested`. Null when cancelled. */
  pickRecordingListExport(suggested: string): Promise<string | null>;
  /** Saves the recording list for the voice studio as an Excel workbook (stage N); returns where. */
  exportRecordingList(table: SheetTable, path: string): Promise<string>;
  /** Asks for the folder of recordings to import, starting in `start`. Null when cancelled. */
  pickRecordingsFolder(start: string): Promise<string | null>;
  /** The audio files directly in `folder` with one of `extensions`, by name (stage N). */
  listRecordings(folder: string, extensions: string[]): Promise<AudioFile[]>;
  /** Asks where to save an outline (.json) or the AI authoring guide (.md). Null when cancelled. */
  pickTextSave(suggested: string, kind: TextKind): Promise<string | null>;
  /** Saves an outline or the guide (stage O); returns where. */
  saveTextFile(path: string, contents: string, kind: TextKind): Promise<string>;
  /** Stage AC: an outline from the open dialog, read as text. */
  pickOutlineFile(): Promise<string | null>;
  readOutlineFile(path: string): Promise<string>;
  /** Asks for a Word script (.docx) to import. Null when the author cancels. */
  pickScriptFile(): Promise<string | null>;
  /** Reads a Word document as paragraphs and tables, for the script importer (ADR 0017). */
  readScript(path: string): Promise<WordDocument>;
  /** Asks where to save the Word template for scripts, suggesting `suggested`. Null when cancelled. */
  pickTemplateSave(suggested: string): Promise<string | null>;
  /** Saves the Word template for scripts (.dotx); returns where. */
  saveScriptTemplate(path: string): Promise<string>;
  /** The client profiles in `folder` (stage J2, ADR 0015). */
  /**
   * The profiles folder to use for `folder`, moving from "Brand kits" to "Client profiles"
   * (ADR 0035): `renamed`, `kept` (couldn't be renamed, read where it is) or `followed`
   * (someone else renamed the folder this computer remembered).
   */
  clientProfilesFolder(folder: string): Promise<ProfilesFolder>;
  /** Stage P (ADR 0037): AI assistants. */
  aiSettings(): Promise<AiSettings>;
  setAiEnabled(enabled: boolean): Promise<AiSettings>;
  decideAiApp(name: string, allowed: boolean): Promise<AiSettings>;
  removeAiApp(name: string): Promise<AiSettings>;
  /** Answers AI apps' requests; requests before this is called find no window. */
  onAiRequest(answer: (request: AiRequest) => Promise<AiAnswer>): () => void;
  /** The settings text other AI apps take. */
  aiSetupText(): Promise<string>;
  /** Sets Claude Desktop or LM Studio up to start Haoua: each app asks the author to confirm. */
  setUpAiApp(app: 'claude' | 'lmstudio'): Promise<void>;
  listProfiles(folder: string): Promise<ProfileListing>;
  /** Saves a client profile; returns its path. */
  saveProfile(request: SaveProfileRequest): Promise<string>;
  /** A profile's logo, for previews. */
  profileLogo(path: string, entry: string): Promise<Uint8Array>;
  /** Copies a profile's logos into the open project's assets. */
  importProfileLogos(
    path: string,
  ): Promise<Array<{ slot: string; language: string; asset: ImportedAsset }>>;
  /**
   * "Make a copy for a client": a new project from the open one's course and assets, with a
   * new ID, never over another (`Name (2)`); it becomes the open project.
   */
  /** Stage AQ: copies a profile's brand fonts into the open project, by their kit entry. */
  importProfileFonts(path: string): Promise<Array<{ entry: string; asset: ImportedAsset }>>;
  copyProject(request: CopyProjectRequest): Promise<ProjectInfo>;
  /** The project file Haoua was launched with: a double-click on it in Explorer. */
  launchPath(): Promise<string | null>;
  /** Calls `listener` when a second launch asks the running window to open a project file. */
  onOpenRequested(listener: (path: string) => void): () => void;
  /** Calls `listener` with the files dropped on the window from Explorer, and where (CSS px). */
  onFilesDropped(listener: (paths: string[], at: { x: number; y: number }) => void): () => void;
  /** Lets the window close only after `beforeClose` has finished (saving the last edits). */
  onCloseRequested(beforeClose: () => Promise<void>): () => void;
}
