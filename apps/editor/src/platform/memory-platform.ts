import type { AudioFile, SheetTable, WordDocument } from '@haoua/schema';
import * as Y from 'yjs';
import type { ProjectBackend } from '../project/backend';
import { MemoryProjectFolder } from '../project/memory-backend';
import type { ProjectSession } from '../project/session';
import { extension, fileName, joinPath, parentFolder, samePath, singleFileName } from './paths';
import {
  type AiAnswer,
  type AiRequest,
  type AiSettings,
  type AvailableUpdate,
  type ConvertedMedia,
  type CopyProjectRequest,
  type FreeProjectName,
  type ImportedAsset,
  type ImportedFont,
  type InstalledFont,
  MediaCancelled,
  type MediaRequest,
  type Platform,
  type ProfileListing,
  type ProfilesFolder,
  type ProjectInfo,
  type Published,
  type PublishRequest,
  type SaveProfileRequest,
  type TextKind,
  type UpdateStatus,
} from './platform';

interface MemoryProject {
  info: ProjectInfo;
  folder: MemoryProjectFolder;
  assets: Map<string, Uint8Array>;
}

const DEVICE = 'devBROWSER01';
const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  ttf: 'font/ttf',
  otf: 'font/otf',
  woff: 'font/woff',
  woff2: 'font/woff2',
};

/**
 * The editor in a plain browser, for end-to-end tests: project folders, packages and
 * dialogs all live in memory. Dialog answers are queued by the test (`answerDialogs`).
 * Error messages match the desktop ones.
 */
export class MemoryPlatform implements Platform {
  readonly projects: MemoryProject[] = [];
  readonly packages = new Map<string, { info: ProjectInfo; snapshot: Uint8Array }>();
  readonly dialogAnswers: Array<string | null> = [];
  private open: MemoryProject | null = null;
  private launch: string | null = null;
  private readonly urls = new Map<string, string>();
  private readonly openListeners = new Set<(path: string) => void>();
  private readonly dropListeners = new Set<
    (paths: string[], at: { x: number; y: number }) => void
  >();
  /** Files on the pretend disk, for picture imports. */
  readonly files = new Map<string, Uint8Array>();
  /** When each pretend file last changed, as a count of changes (stage AF). */
  readonly modified = new Map<string, number>();
  private changes = 0;
  /** How long a pretend conversion takes (stage Z); tests make it longer to press Cancel. */
  conversionMs = 300;
  /**
   * Pretends Windows' media encoders are missing (Windows N without the Media Feature Pack): a
   * sound goes in as it came, and a video that needs converting is refused with what to install.
   */
  encodersMissing = false;
  private readonly conversions = new Map<string, () => void>();
  private readonly finishers = new Map<string, () => void>();

  constructor(readonly documents = 'C:\\Users\\Author\\Documents') {}

  get backend(): ProjectBackend {
    if (!this.open) throw new Error('No project is open. Open or create one first.');
    return this.open.folder.device(DEVICE);
  }

  /** The open project, for tests. */
  get current(): MemoryProject | null {
    return this.open;
  }

  async deviceId(): Promise<string> {
    return DEVICE;
  }

  async projectsFolder(): Promise<string> {
    return joinPath(this.documents, 'Haoua Studio');
  }

  async freeProjectName(parent: string, name: string): Promise<FreeProjectName> {
    const clean = name.trim();
    const existing = this.find(joinPath(parent, clean));
    let free = clean;
    for (let number = 2; this.find(joinPath(parent, free)); number++) free = `${clean} ${number}`;
    return { free, existing: existing?.info.manifestPath ?? null };
  }

  async createProject(parent: string, name: string, schemaVersion: number): Promise<ProjectInfo> {
    const clean = name.trim();
    if (!clean || /[<>:"|?*\\/]/.test(clean) || /[. ]$/.test(clean)) {
      throw new Error(
        `"${name}" can't be used as a name. Avoid \\ / : * ? " < > | and names that end with a dot or space.`,
      );
    }
    if (this.find(joinPath(parent, clean))) {
      throw new Error(
        `A project named "${clean}" already exists in this folder. Choose another name or folder.`,
      );
    }
    const root = joinPath(parent, clean);
    const info: ProjectInfo = {
      root,
      manifestPath: joinPath(root, `${clean}.haoua`),
      manifest: {
        format: 'haoua-project',
        formatVersion: 1,
        projectId: `project${this.projects.length + 1}`.padEnd(12, '0'),
        name: clean,
        schemaVersion,
        createdAt: new Date().toISOString(),
        createdWith: 'Haoua Studio (browser)',
      },
    };
    const project = { info, folder: new MemoryProjectFolder(), assets: new Map() };
    this.projects.push(project);
    this.open = project;
    return info;
  }

  async openProject(manifestPath: string): Promise<ProjectInfo> {
    const project = this.projects.find((p) => samePath(p.info.manifestPath, manifestPath));
    if (!project) {
      throw new Error(
        `${manifestPath} is not a Haoua Studio project, or it is damaged. Open the .haoua file inside a project folder, or a .haouapkg export.`,
      );
    }
    this.open = project;
    return project.info;
  }

  async importPackage(packagePath: string, parent: string): Promise<ProjectInfo> {
    const saved = [...this.packages].find(([path]) => samePath(path, packagePath))?.[1];
    if (!saved) {
      throw new Error(
        `${packagePath} is not a Haoua Studio project, or it is damaged. Open the .haoua file inside a project folder, or a .haouapkg export.`,
      );
    }
    const base = saved.info.manifest.name;
    let name = base;
    for (let number = 2; this.find(joinPath(parent, name)); number++) name = `${base} (${number})`;
    const info = await this.createProject(parent, name, saved.info.manifest.schemaVersion);
    info.manifest.projectId = saved.info.manifest.projectId;
    this.open?.folder.snapshots.set(DEVICE, [saved.snapshot.slice()]);
    return info;
  }

  async closeProject(): Promise<void> {
    this.open = null;
  }

  assetUrl(key: string): string {
    const bytes = this.open?.assets.get(key);
    if (!bytes) return '';
    let url = this.urls.get(key);
    if (!url) {
      const ext = key.split('.').pop() ?? '';
      url = URL.createObjectURL(
        new Blob([bytes as Uint8Array<ArrayBuffer>], {
          type: MIME[ext] ?? 'application/octet-stream',
        }),
      );
      this.urls.set(key, url);
    }
    return url;
  }

  /** Set by the end-to-end tests, which serve the preview page from another origin. */
  readonly previewUrl: string | null = import.meta.env.VITE_HAOUA_PREVIEW_URL ?? null;

  previewAssets(keys: string[]): Record<string, Blob> {
    const files: Record<string, Blob> = {};
    for (const key of keys) {
      const bytes = this.open?.assets.get(key);
      const type = MIME[key.split('.').pop() ?? ''] ?? 'application/octet-stream';
      if (bytes) files[key] = new Blob([bytes as Uint8Array<ArrayBuffer>], { type });
    }
    return files;
  }

  /** The local error log's lines, as the app would write them (ADR 0028). */
  readonly problems: string[] = [];
  /** Tests switch updates on and offer a version. */
  updates: { enabled: boolean; available: AvailableUpdate | null } = {
    enabled: false,
    available: null,
  };

  async updateStatus(): Promise<UpdateStatus> {
    return { enabled: this.updates.enabled, version: '0.1.0' };
  }

  async checkForUpdate(): Promise<AvailableUpdate | null> {
    if (!this.updates.enabled) {
      throw new Error(
        'Updates are off in this version of Haoua Studio. Ask whoever gave you Haoua Studio for the newest installer.',
      );
    }
    return this.updates.available;
  }

  async installUpdate(): Promise<void> {
    this.problems.push('[test] install update');
  }

  logProblem(source: string, message: string, detail?: string): void {
    this.problems.push(`[${source}] ${message}${detail ? `\n    ${detail.split('\n')[0]}` : ''}`);
  }

  async diagnostics(): Promise<string> {
    return `Haoua Studio 0.1.0\nWindows: test\n\nRecent problems:\n${this.problems.join('\n') || 'none'}\n`;
  }

  async readAssetBytes(key: string): Promise<Uint8Array> {
    const bytes = this.open?.assets.get(key);
    if (!bytes) throw new Error('That file is not in the project.');
    return bytes.slice();
  }

  async importAssetBytes(bytes: Uint8Array, name: string): Promise<ImportedAsset> {
    const project = this.open;
    if (!project) throw new Error('No project is open. Open or create one first.');
    const ext = extension(name) === 'jpeg' ? 'jpg' : extension(name);
    const mime = MIME[ext];
    if (!mime) throw new Error(`Haoua Studio can't use .${ext} files yet.`);
    const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
    const sha256 = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    const key = `${sha256}.${ext}`;
    project.assets.set(key, bytes.slice());
    return { key, sha256, ext, mime, bytes: bytes.length, name: fileName(name) };
  }

  async importAsset(source: string): Promise<ImportedAsset> {
    const bytes = [...this.files].find(([path]) => samePath(path, source))?.[1];
    if (!bytes)
      throw new Error(
        `Haoua Studio could not open ${source}. It isn’t there any more. It may have been moved, renamed or deleted.`,
      );
    return this.importAssetBytes(bytes, source);
  }

  async pickPictures(): Promise<string[]> {
    const answer = this.dialogAnswers.shift();
    return answer ? answer.split('|') : [];
  }

  onFilesDropped(listener: (paths: string[], at: { x: number; y: number }) => void): () => void {
    this.dropListeners.add(listener);
    return () => this.dropListeners.delete(listener);
  }

  async pickAudioFile(): Promise<string | null> {
    return this.dialogAnswers.shift() ?? null;
  }

  async pickVideoFile(): Promise<string | null> {
    return this.dialogAnswers.shift() ?? null;
  }

  async pickFontFile(): Promise<string | null> {
    return this.dialogAnswers.shift() ?? null;
  }

  /**
   * Stage AQ: the fonts "installed" on the test computer, each with the scripts it has letters
   * for (`latin`, `arabic`) and its faces. Tests add more with `installFont`.
   */
  readonly installedFontList = new Map<
    string,
    { scripts: string[]; faces: Array<{ style: string; weight: number; italic?: boolean }> }
  >([
    [
      'Arial',
      {
        scripts: ['latin', 'arabic'],
        faces: [
          { style: 'Regular', weight: 400 },
          { style: 'Bold', weight: 700 },
          { style: 'Italic', weight: 400, italic: true },
          { style: 'Bold Italic', weight: 700, italic: true },
        ],
      },
    ],
    ['Georgia', { scripts: ['latin'], faces: [{ style: 'Regular', weight: 400 }] }],
    [
      'Sakkal Majalla',
      { scripts: ['latin', 'arabic'], faces: [{ style: 'Regular', weight: 400 }] },
    ],
  ]);
  /** How many times the font menu asked for this computer's fonts. */
  installedFontLists = 0;

  installFont(family: string, scripts: string[]): void {
    this.installedFontList.set(family, { scripts, faces: [{ style: 'Regular', weight: 400 }] });
  }

  async installedFonts(letters: Record<string, string>): Promise<InstalledFont[]> {
    this.installedFontLists += 1;
    const scriptOf = (letter: string) =>
      /\p{Script=Arabic}/u.test(letter)
        ? 'arabic'
        : /\p{Script=Latin}/u.test(letter)
          ? 'latin'
          : '';
    return [...this.installedFontList]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([family, font]) => ({
        family,
        faces: font.faces.length,
        missing: Object.entries(letters)
          .filter(([, text]) =>
            [...text].some((letter) => {
              const script = scriptOf(letter);
              return script !== '' && !font.scripts.includes(script);
            }),
          )
          .map(([language]) => language),
      }));
  }

  async importInstalledFont(family: string): Promise<ImportedFont> {
    const font = this.installedFontList.get(family);
    if (!font) throw new Error(`This computer has no font called ${family}.`);
    const faces: ImportedFont['faces'] = [];
    for (const face of font.faces) {
      // Stand-in bytes, one file a face: the tests check what the course keeps, not the letters.
      const bytes = new TextEncoder().encode(`wOF2 ${family} ${face.style}`);
      faces.push({
        asset: await this.importAssetBytes(bytes, `${family} ${face.style}.woff2`),
        style: face.style,
        weight: face.weight,
        italic: face.italic ?? false,
      });
    }
    return { family, faces };
  }

  /** A font file's family is its file name, with one regular face; "not a font" is refused. */
  async importFontFile(path: string): Promise<ImportedFont[]> {
    const bytes = [...this.files].find(([each]) => samePath(each, path))?.[1];
    if (!bytes) throw new Error(`Haoua Studio could not open ${path}.`);
    if (new TextDecoder().decode(bytes).includes('not a font')) {
      throw new Error(
        'This file isn’t a font Haoua can read. Choose a .ttf, .otf, .ttc, .woff or .woff2 file.',
      );
    }
    const family = fileName(path).replace(/\.[^.]+$/, '');
    const asset = await this.importAssetBytes(bytes, `${family} Regular.woff2`);
    return [{ family, faces: [{ asset, style: 'Regular', weight: 400, italic: false }] }];
  }

  /**
   * A stand-in for Haoua's FFmpeg (stage Z): an MP4 video is kept; MOV, AVI, WMV and MKV
   * "convert" to MP4 and sounds to M4A (AAC), with progress, over `conversionMs`. The bytes stay as
   * they were (the tests' files are already playable), and a sound keeps its own type so the
   * browser can play it; only the name changes.
   */
  convertMedia(
    request: MediaRequest,
    onProgress: (fraction: number) => void,
  ): { job: string; done: Promise<ConvertedMedia> } {
    const job = `job${this.conversions.size + 1}${Date.now()}`;
    // A file already in the project (decision 58) is named by the author's name for it.
    const named = request.asset ? (request.name ?? request.asset) : request.source;
    const ext = extension(named);
    const stem = fileName(named, true);
    const done = (async (): Promise<ConvertedMedia> => {
      const bytes = request.asset
        ? this.open?.assets.get(request.asset)
        : [...this.files].find(([path]) => samePath(path, request.source))?.[1];
      if (!bytes) throw new Error(`Haoua Studio could not open ${named}.`);
      const video = request.kind === 'video';
      if (video && (ext === 'mp4' || ext === 'm4v')) {
        return {
          ...(await this.importAssetBytes(bytes, request.source)),
          durationMs: 0,
          converted: false,
        };
      }
      const accepted = video ? ['mov', 'avi', 'wmv', 'mkv'] : ['wav', 'mp3', 'm4a'];
      if (!accepted.includes(ext)) {
        throw new Error(
          "Haoua Studio couldn't read this file. It may be damaged, or not a video or sound file.",
        );
      }
      if (this.encodersMissing && video) {
        // As the app says it (crates/media, INSTALL_MEDIA_FEATURE_PACK).
        throw new Error(
          "Windows' media encoders aren't installed on this computer, so Haoua Studio can't convert video or sound. This happens on Windows N editions. To add them, open Settings › System › Optional features (Settings › Apps › Optional features on Windows 10), choose Add a feature or View features, install the Media Feature Pack, then restart the computer.",
        );
      }
      if (this.encodersMissing) {
        return {
          ...(await this.importAssetBytes(bytes, named)),
          durationMs: 0,
          converted: false,
          encodersMissing: true,
        };
      }
      await new Promise<void>((resolve, reject) => {
        const started = Date.now();
        const finish = () => {
          clearInterval(timer);
          this.conversions.delete(job);
          this.finishers.delete(job);
          onProgress(1);
          resolve();
        };
        const timer = setInterval(() => {
          const fraction = Math.min(1, (Date.now() - started) / this.conversionMs);
          onProgress(fraction);
          if (fraction >= 1) finish();
        }, 50);
        this.finishers.set(job, finish);
        this.conversions.set(job, () => {
          clearInterval(timer);
          this.conversions.delete(job);
          this.finishers.delete(job);
          reject(new MediaCancelled());
        });
      });
      const stored = await this.importAssetBytes(bytes, video ? `${stem}.mp4` : named);
      return {
        ...stored,
        name: `${stem}.${video ? 'mp4' : 'm4a'}`,
        durationMs: 0,
        converted: true,
        ...(request.kind === 'voice' ? { pauses: wavPauses(bytes) } : {}),
      };
    })();
    return { job, done };
  }

  async mediaEncodersAvailable(): Promise<boolean> {
    return !this.encodersMissing;
  }

  /** As FFmpeg's silencedetect would find them, in the tests' WAV files. */
  async findPauses(asset: string): Promise<Array<[number, number]>> {
    const bytes = this.open?.assets.get(asset);
    if (!bytes) throw new Error('That file isn’t in the project.');
    return wavPauses(bytes);
  }

  async cancelMedia(job: string): Promise<void> {
    this.conversions.get(job)?.();
  }

  /** Tests: finishes the pretend conversions running now, whatever their clock says. */
  finishConversions(): void {
    for (const finish of [...this.finishers.values()]) finish();
  }

  async pickOutlineFile(): Promise<string | null> {
    return this.dialogAnswers.shift() ?? null;
  }

  async readOutlineFile(path: string): Promise<string> {
    const bytes = [...this.files].find(([name]) => samePath(name, path))?.[1];
    if (!/\.json$/i.test(path)) {
      throw new Error(
        `Haoua Studio can’t read ${fileName(path)} as an outline. Choose the outline’s .json file.`,
      );
    }
    if (!bytes) {
      throw new Error(
        `Haoua Studio could not open ${fileName(path)}. It may have been moved, renamed or deleted.`,
      );
    }
    return new TextDecoder('utf-8').decode(bytes);
  }

  async pickCaptionFile(): Promise<string | null> {
    return this.dialogAnswers.shift() ?? null;
  }

  async readCaptionFile(path: string): Promise<string> {
    const bytes = [...this.files].find(([name]) => samePath(name, path))?.[1];
    if (!bytes || !/\.(vtt|srt)$/i.test(path)) {
      throw new Error(
        `Haoua Studio can’t read ${fileName(path)} as captions. Use a WebVTT (.vtt) or SubRip (.srt) file.`,
      );
    }
    return new TextDecoder('utf-8').decode(bytes);
  }

  async pickProjectFile(): Promise<string | null> {
    return this.dialogAnswers.shift() ?? null;
  }

  async pickFolder(): Promise<string | null> {
    return this.dialogAnswers.shift() ?? null;
  }

  async pickPackageFile(): Promise<string | null> {
    return this.dialogAnswers.shift() ?? null;
  }

  /** What tests published: the request, as the desktop would package it. */
  readonly published: PublishRequest[] = [];

  async publish(request: PublishRequest): Promise<Published> {
    if (!this.open) throw new Error('Open a project before publishing it.');
    this.published.push(request);
    const course = JSON.parse(request.courseJson) as { assets: unknown[] };
    const path = request.output.toLowerCase().endsWith('.zip')
      ? request.output
      : `${request.output}.zip`;
    return { path, files: 7 + course.assets.length, bytes: request.courseJson.length };
  }

  async pickSingleFileExport(): Promise<string | null> {
    return this.dialogAnswers.shift() ?? null;
  }

  async exportSingleFile(session: ProjectSession, output: string): Promise<string> {
    if (!this.open) throw new Error('Open a project before exporting it.');
    await session.flush();
    const path = singleFileName(output);
    this.exportPackage(this.open.info.manifestPath, path);
    return path;
  }

  async pickTranslationExport(): Promise<string | null> {
    return this.dialogAnswers.shift() ?? null;
  }

  /** Text files saved: outlines and guides, by path. */
  readonly texts = new Map<string, string>();

  async pickTextSave(): Promise<string | null> {
    return this.dialogAnswers.shift() ?? null;
  }

  async saveTextFile(path: string, contents: string, kind: TextKind): Promise<string> {
    const extension = { outline: '.json', guide: '.md', captions: '.srt' }[kind];
    const saved = path.toLowerCase().endsWith(extension) ? path : `${path}${extension}`;
    this.texts.set(saved, contents);
    return saved;
  }

  async pickRecordingListExport(): Promise<string | null> {
    return this.dialogAnswers.shift() ?? null;
  }

  async exportRecordingList(table: SheetTable, path: string): Promise<string> {
    return this.exportTranslationTable(table, path);
  }

  async pickRecordingsFolder(): Promise<string | null> {
    return this.dialogAnswers.shift() ?? null;
  }

  async listRecordings(folder: string, extensions: string[]): Promise<AudioFile[]> {
    return [...this.files.keys()]
      .filter((path) => samePath(parentFolder(path), folder))
      .filter((path) => extensions.includes(extension(path).toLowerCase()))
      .map((path) => ({
        path,
        name: fileName(path),
        size: this.files.get(path)?.length ?? 0,
        modified: this.modified.get(path) ?? 0,
      }))
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  }

  async pickScriptFile(): Promise<string | null> {
    return this.dialogAnswers.shift() ?? null;
  }

  /** Word scripts on the pretend disk, as `haoua-docx` would read them. */
  readonly scripts = new Map<string, WordDocument>();

  async readScript(path: string): Promise<WordDocument> {
    if (!path.toLowerCase().endsWith('.docx')) {
      throw new Error(
        'Choose a Word document (.docx). An older .doc file must be saved as .docx in Word first.',
      );
    }
    const script = [...this.scripts].find(([saved]) => samePath(saved, path))?.[1];
    if (!script) {
      throw new Error(
        'The file could not be read. It isn’t there any more. It may have been moved, renamed or deleted.',
      );
    }
    return structuredClone(script);
  }

  async pickTemplateSave(): Promise<string | null> {
    return this.dialogAnswers.shift() ?? null;
  }

  /** Where the script template was saved, for tests. */
  readonly templates: string[] = [];

  async saveScriptTemplate(path: string): Promise<string> {
    const saved = path.toLowerCase().endsWith('.dotx') ? path : `${path}.dotx`;
    this.templates.push(saved);
    return saved;
  }

  async pickTranslationImport(): Promise<string | null> {
    return this.dialogAnswers.shift() ?? null;
  }

  /** Workbooks on the pretend disk: tests edit one as a translator would, then import it. */
  readonly workbooks = new Map<string, SheetTable>();

  async exportTranslationTable(table: SheetTable, path: string): Promise<string> {
    const saved = path.toLowerCase().endsWith('.xlsx') ? path : `${path}.xlsx`;
    this.workbooks.set(saved, structuredClone(table));
    return saved;
  }

  async importTranslationTable(path: string): Promise<SheetTable> {
    if (!path.toLowerCase().endsWith('.xlsx')) throw new Error('Choose an Excel workbook (.xlsx).');
    const table = [...this.workbooks].find(([saved]) => samePath(saved, path))?.[1];
    if (!table) {
      throw new Error(
        'The file could not be read or written. It isn’t there any more. It may have been moved, renamed or deleted.',
      );
    }
    return structuredClone(table);
  }

  async launchPath(): Promise<string | null> {
    return this.launch;
  }

  onOpenRequested(listener: (path: string) => void): () => void {
    this.openListeners.add(listener);
    return () => this.openListeners.delete(listener);
  }

  onCloseRequested(): () => void {
    return () => {};
  }

  // Test helpers ------------------------------------------------------------------------------

  /** Queues the answers the next dialogs give, in order (null: cancelled). */
  answerDialogs(...answers: Array<string | null>): void {
    this.dialogAnswers.push(...answers);
  }

  /** Pretends Explorer launched Haoua with this file, or a second launch asked for it. */
  launchWith(path: string): void {
    this.launch = path;
    for (const listener of this.openListeners) listener(path);
  }

  /** Puts a file on the pretend disk; `base64` is its content. */
  addFile(path: string, base64: string): void {
    this.files.set(
      path,
      Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)),
    );
    this.modified.set(path, ++this.changes);
  }

  /** Pretends files were dropped on the window from Explorer at a point (CSS px). */
  dropFiles(paths: string[], at: { x: number; y: number }): void {
    for (const listener of this.dropListeners) listener(paths, at);
  }

  /** Writes a .haouapkg of a project that exists in memory, as Export as single file would. */
  exportPackage(manifestPath: string, packagePath: string): void {
    const project = this.projects.find((p) => samePath(p.info.manifestPath, manifestPath));
    if (!project) throw new Error(`No project at ${manifestPath}`);
    const doc = new Y.Doc();
    const updates = [...project.folder.snapshots.values(), ...project.folder.logs.values()].flat();
    for (const update of updates) Y.applyUpdate(doc, update);
    this.packages.set(packagePath, { info: project.info, snapshot: Y.encodeStateAsUpdate(doc) });
  }

  /** Client profiles on the pretend disk: kit.json and logo bytes by entry. */
  readonly kits = new Map<
    string,
    { kit: Record<string, unknown>; logos: Map<string, Uint8Array> }
  >();

  /** Tests: the AI assistant settings, and the apps set up so far. */
  readonly ai: AiSettings = { enabled: false, apps: {} };
  readonly aiSetUp: string[] = [];
  private aiAnswer: ((request: AiRequest) => Promise<AiAnswer>) | null = null;
  private aiNext = 0;

  async aiSettings(): Promise<AiSettings> {
    return structuredClone(this.ai);
  }

  async setAiEnabled(enabled: boolean): Promise<AiSettings> {
    this.ai.enabled = enabled;
    return structuredClone(this.ai);
  }

  async decideAiApp(name: string, allowed: boolean): Promise<AiSettings> {
    this.ai.apps[name] = allowed;
    return structuredClone(this.ai);
  }

  async removeAiApp(name: string): Promise<AiSettings> {
    delete this.ai.apps[name];
    return structuredClone(this.ai);
  }

  onAiRequest(answer: (request: AiRequest) => Promise<AiAnswer>): () => void {
    this.aiAnswer = answer;
    return () => {
      if (this.aiAnswer === answer) this.aiAnswer = null;
    };
  }

  async aiSetupText(): Promise<string> {
    return JSON.stringify(
      {
        mcpServers: {
          'haoua-studio': { command: 'C:\\Haoua Studio\\Haoua Studio.exe', args: ['--mcp'] },
        },
      },
      null,
      2,
    );
  }

  async setUpAiApp(app: 'claude' | 'lmstudio'): Promise<void> {
    this.aiSetUp.push(app);
  }

  /**
   * Tests: an AI app's request, as `--mcp` would pass it on: refused while the setting is
   * off, and "no window" before the editor answers requests.
   */
  async aiRequest(tool: string, args: Record<string, unknown>, client: string): Promise<AiAnswer> {
    if (!this.ai.enabled) {
      return { status: 'refused', text: 'Haoua Studio doesn’t let AI apps use it at the moment.' };
    }
    if (!this.aiAnswer) return { status: 'unavailable', text: 'No window.' };
    this.aiNext += 1;
    return this.aiAnswer({ id: this.aiNext, tool, arguments: args, client });
  }

  /** Tests: the "Brand kits" folder can't be renamed (open in another program). */
  folderLocked = false;

  async clientProfilesFolder(folder: string): Promise<ProfilesFolder> {
    const name = fileName(folder);
    const parent = parentFolder(folder);
    if (name !== 'Brand kits' && name !== 'Client profiles') return { folder, change: null };
    const now = joinPath(parent, 'Client profiles');
    const old = joinPath(parent, 'Brand kits');
    const holds = (dir: string) =>
      [...this.kits.keys()].some((path) => samePath(parentFolder(path), dir));
    if (holds(now)) return { folder: now, change: name === 'Brand kits' ? 'followed' : null };
    if (holds(old)) {
      if (this.folderLocked) return { folder: old, change: 'kept' };
      for (const [path, saved] of [...this.kits]) {
        if (!samePath(parentFolder(path), old)) continue;
        this.kits.delete(path);
        this.kits.set(joinPath(now, fileName(path)), saved);
      }
      return { folder: now, change: 'renamed' };
    }
    return { folder: now, change: null };
  }

  async listProfiles(folder: string): Promise<ProfileListing> {
    const kits = [...this.kits]
      .filter(([path]) => samePath(parentFolder(path), folder))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([path, saved]) => ({ path, kit: structuredClone(saved.kit) }));
    return { kits, problems: [] };
  }

  async saveProfile(request: SaveProfileRequest): Promise<string> {
    let path = request.replacing;
    if (!path) {
      path = joinPath(request.folder, `${request.fileName}.haouakit`);
      for (let number = 2; this.kits.has(path); number++) {
        path = joinPath(request.folder, `${request.fileName} (${number}).haouakit`);
      }
    }
    const old = this.kits.get(path);
    const logos = new Map<string, Uint8Array>();
    const map: Record<string, Record<string, string>> = {};
    for (const logo of request.logos) {
      const bytes = logo.source.startsWith('kit:')
        ? old?.logos.get(logo.source.slice(4))
        : logo.source.startsWith('asset:')
          ? this.open?.assets.get(logo.source.slice(6))
          : [...this.files].find(([file]) => samePath(file, logo.source))?.[1];
      if (!bytes) throw new Error(`Haoua Studio could not open ${logo.source}.`);
      const entry = `logos/${logo.slot}-${logo.language}.${extension(logo.source)}`;
      logos.set(entry, bytes.slice());
      map[logo.slot] = { ...map[logo.slot], [logo.language]: entry };
    }
    // Stage AQ: brand fonts beside the logos, under fonts/.
    for (const font of request.fonts ?? []) {
      const bytes = font.source.startsWith('kit:')
        ? old?.logos.get(font.source.slice(4))
        : this.open?.assets.get(font.source.slice(6));
      if (!bytes || !font.entry.endsWith('.woff2')) {
        throw new Error(`Haoua Studio could not open ${font.source}.`);
      }
      logos.set(`fonts/${font.entry}`, bytes.slice());
    }
    // ADR 0061, as the store does: what a newer Haoua put in the kit stays.
    if (old) {
      const oldMap = (old.kit.logos ?? {}) as Record<string, Record<string, string>>;
      const keptLogos: string[] = [];
      for (const [slot, entries] of Object.entries(oldMap)) {
        if (slot === 'client' || slot === 'ours' || map[slot]) continue;
        map[slot] = entries;
        keptLogos.push(...Object.values(entries));
      }
      for (const [entry, bytes] of old.logos) {
        const top = entry.split('/')[0];
        const unknown = (top !== 'logos' && top !== 'fonts') || keptLogos.includes(entry);
        if (unknown && !logos.has(entry)) logos.set(entry, bytes.slice());
      }
    }
    this.kits.set(path, {
      kit: { ...(request.kit as Record<string, unknown>), logos: map },
      logos,
    });
    return path;
  }

  async profileLogo(path: string, entry: string): Promise<Uint8Array> {
    const bytes = this.kits.get(path)?.logos.get(entry);
    if (!bytes) throw new Error(`${path} is not a client profile, or it is damaged.`);
    return bytes.slice();
  }

  async importProfileLogos(
    path: string,
  ): Promise<Array<{ slot: string; language: string; asset: ImportedAsset }>> {
    const saved = this.kits.get(path);
    if (!saved) throw new Error(`${path} is not a client profile, or it is damaged.`);
    const map = (saved.kit.logos ?? {}) as Record<string, Record<string, string>>;
    const out: Array<{ slot: string; language: string; asset: ImportedAsset }> = [];
    for (const [slot, languages] of Object.entries(map)) {
      for (const [language, entry] of Object.entries(languages)) {
        const bytes = saved.logos.get(entry);
        if (bytes) out.push({ slot, language, asset: await this.importAssetBytes(bytes, entry) });
      }
    }
    return out;
  }

  async importProfileFonts(path: string): Promise<Array<{ entry: string; asset: ImportedAsset }>> {
    const saved = this.kits.get(path);
    if (!saved) throw new Error(`${path} is not a client profile, or it is damaged.`);
    const out: Array<{ entry: string; asset: ImportedAsset }> = [];
    for (const [entry, bytes] of saved.logos) {
      if (entry.startsWith('fonts/'))
        out.push({ entry, asset: await this.importAssetBytes(bytes, entry) });
    }
    return out;
  }

  async copyProject(request: CopyProjectRequest): Promise<ProjectInfo> {
    const from = this.open;
    if (!from) throw new Error('No project is open. Open or create one first.');
    let name = request.name.trim();
    for (let number = 2; this.find(joinPath(request.parent, name)); number++) {
      name = `${request.name.trim()} (${number})`;
    }
    const info = await this.createProject(request.parent, name, request.schemaVersion);
    info.manifest.projectId = request.projectId;
    const copy = this.open as MemoryProject | null;
    copy?.folder.snapshots.set(DEVICE, [request.snapshot.slice()]);
    for (const [key, bytes] of from.assets) copy?.assets.set(key, bytes.slice());
    return info;
  }

  private find(root: string): MemoryProject | undefined {
    return this.projects.find((project) => samePath(project.info.root, root));
  }
}

/**
 * Session 3 on 0.8.6: the pauses in a 16-bit PCM WAV file, as build 3's silencedetect finds them
 * (at least 0.3 s quieter than -35 dB), for the tests' synthetic recordings. Measured in 10 ms
 * windows; anything that isn't such a file has none.
 */
export function wavPauses(bytes: Uint8Array): Array<[number, number]> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (bytes.length < 44 || text(0) !== 'RIFF' || text(8) !== 'WAVE') return [];
  let channels = 1;
  let rate = 0;
  let bits = 0;
  let data: [number, number] | null = null;
  for (let at = 12; at + 8 <= bytes.length; ) {
    const size = view.getUint32(at + 4, true);
    if (text(at) === 'fmt ') {
      channels = view.getUint16(at + 10, true);
      rate = view.getUint32(at + 12, true);
      bits = view.getUint16(at + 22, true);
    } else if (text(at) === 'data') data = [at + 8, Math.min(size, bytes.length - at - 8)];
    at += 8 + size + (size % 2);
  }
  if (!data || bits !== 16 || rate === 0) return [];
  const frame = channels * 2;
  const window = Math.max(1, Math.round(rate / 100));
  const frames = Math.floor(data[1] / frame);
  const threshold = 32768 * 10 ** (-35 / 20);
  const pauses: Array<[number, number]> = [];
  let quietFrom: number | null = null;
  const msAt = (index: number) => Math.round((index * 1000) / rate);
  for (let start = 0; start < frames; start += window) {
    let sum = 0;
    const end = Math.min(frames, start + window);
    for (let i = start; i < end; i++) {
      const value = view.getInt16(data[0] + i * frame, true);
      sum += value * value;
    }
    const quiet = Math.sqrt(sum / (end - start)) < threshold;
    if (quiet && quietFrom === null) quietFrom = start;
    if (!quiet && quietFrom !== null) {
      if (msAt(start - quietFrom) >= 300) pauses.push([msAt(quietFrom), msAt(start)]);
      quietFrom = null;
    }
  }
  if (quietFrom !== null && msAt(frames - quietFrom) >= 300) {
    pauses.push([msAt(quietFrom), msAt(frames)]);
  }
  return pauses;
}
