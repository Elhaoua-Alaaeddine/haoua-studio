import type { AudioFile } from '@haoua/schema';
import { newId, type SheetTable, type WordDocument, woffToFont } from '@haoua/schema';
import { Channel, convertFileSrc } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { open, save } from '@tauri-apps/plugin-dialog';
import { t } from '../i18n';
import type { ProjectSession } from '../project/session';
import {
  closeProject,
  createProject,
  ensureDeviceId,
  exportPackage,
  type ImportedAsset,
  importAsset,
  importPackage,
  openProject,
  TauriBackend,
} from '../project/tauri-backend';
import { inflate } from '../publish/font-letters';
import { invoke } from './invoke';
import { joinPath, singleFileName } from './paths';
import {
  type AiAnswer,
  type AiRequest,
  type AiSettings,
  type AvailableUpdate,
  type ConvertedMedia,
  type CopyProjectRequest,
  type FreeProjectName,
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

/** The desktop app: project files through the Tauri commands, Windows file dialogs. */
/** The save dialog's words and filter for each kind of text file. */
const TEXT_FILES = {
  outline: { title: 'outline.saveTitle', files: 'outline.files', extension: 'json' },
  guide: { title: 'guide.saveTitle', files: 'guide.files', extension: 'md' },
  captions: { title: 'captions.saveTitle', files: 'captions.files', extension: 'srt' },
} as const;

export class TauriPlatform implements Platform {
  readonly backend = new TauriBackend();

  /** The open project's folder, for asset URLs. */
  private root: string | null = null;

  deviceId = ensureDeviceId;
  importAsset = importAsset;

  createProject(parent: string, name: string, schemaVersion: number): Promise<ProjectInfo> {
    return this.opened(createProject(parent, name, schemaVersion));
  }

  freeProjectName(parent: string, name: string): Promise<FreeProjectName> {
    return invoke<FreeProjectName>('free_project_name', { parent, name });
  }

  openProject(manifestPath: string): Promise<ProjectInfo> {
    return this.opened(openProject(manifestPath));
  }

  importPackage(packagePath: string, parent: string): Promise<ProjectInfo> {
    return this.opened(importPackage(packagePath, parent));
  }

  copyProject(request: CopyProjectRequest): Promise<ProjectInfo> {
    // The course is the raw body; the rest rides in headers, percent-encoded.
    const header = (value: string | number) => encodeURIComponent(String(value));
    return this.opened(
      invoke<ProjectInfo>('copy_project', request.snapshot, {
        headers: {
          'x-parent': header(request.parent),
          'x-name': header(request.name),
          'x-project-id': header(request.projectId),
          'x-schema-version': header(request.schemaVersion),
          'x-created-at': header(request.createdAt),
          'x-session-id': header(newId()),
        },
      }),
    );
  }

  aiSettings(): Promise<AiSettings> {
    return invoke<AiSettings>('ai_settings');
  }

  setAiEnabled(enabled: boolean): Promise<AiSettings> {
    return invoke<AiSettings>('ai_set_enabled', { enabled });
  }

  decideAiApp(name: string, allowed: boolean): Promise<AiSettings> {
    return invoke<AiSettings>('ai_decide', { appName: name, allowed });
  }

  removeAiApp(name: string): Promise<AiSettings> {
    return invoke<AiSettings>('ai_remove', { appName: name });
  }

  onAiRequest(answer: (request: AiRequest) => Promise<AiAnswer>): () => void {
    const stop = listen<AiRequest>('ai-request', async (event) => {
      const reply = await answer(event.payload).catch(
        (problem: unknown): AiAnswer => ({ status: 'refused', text: String(problem) }),
      );
      await invoke('ai_respond', { id: event.payload.id, answer: reply });
    });
    void stop.then(() => invoke('ai_ready'));
    return () => void stop.then((unlisten) => unlisten());
  }

  aiSetupText(): Promise<string> {
    return invoke<string>('ai_setup_text');
  }

  setUpAiApp(app: 'claude' | 'lmstudio'): Promise<void> {
    return invoke<void>('ai_set_up', { appName: app });
  }

  clientProfilesFolder(folder: string): Promise<ProfilesFolder> {
    return invoke<ProfilesFolder>('client_profiles_folder', { folder });
  }

  listProfiles(folder: string): Promise<ProfileListing> {
    return invoke<ProfileListing>('list_client_profiles', { folder });
  }

  saveProfile(request: SaveProfileRequest): Promise<string> {
    return invoke<string>('save_client_profile', { ...request });
  }

  async profileLogo(path: string, entry: string): Promise<Uint8Array> {
    return new Uint8Array(await invoke<ArrayBuffer>('client_profile_logo', { path, entry }));
  }

  importProfileLogos(
    path: string,
  ): Promise<Array<{ slot: string; language: string; asset: ImportedAsset }>> {
    return invoke('import_client_profile_logos', { path });
  }

  importProfileFonts(path: string): Promise<Array<{ entry: string; asset: ImportedAsset }>> {
    return invoke('import_client_profile_fonts', { path });
  }

  async closeProject(): Promise<void> {
    await closeProject();
    this.root = null;
  }

  assetUrl(key: string): string {
    // Served by Tauri's asset protocol, which allows only the open project's assets folder.
    return this.root ? convertFileSrc(joinPath(this.root, 'assets', key)) : '';
  }

  /** The `haoua-preview` protocol (http://haoua-preview.localhost/ on Windows). */
  readonly previewUrl = convertFileSrc('index.html', 'haoua-preview');

  previewAssets(): Record<string, Blob> {
    // The preview protocol serves the open project's pictures itself.
    return {};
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

  updateStatus(): Promise<UpdateStatus> {
    return invoke('update_status');
  }

  checkForUpdate(): Promise<AvailableUpdate | null> {
    return invoke('check_for_update');
  }

  installUpdate(): Promise<void> {
    return invoke('install_update');
  }

  logProblem(source: string, message: string, detail?: string): void {
    void invoke('log_problem', { source, message, detail: detail ?? null }).catch(() => {});
  }

  diagnostics(): Promise<string> {
    return invoke('diagnostics');
  }

  async readAssetBytes(key: string): Promise<Uint8Array> {
    return new Uint8Array(await invoke<ArrayBuffer>('read_asset', { key }));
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

  async pickSingleFileExport(suggested: string): Promise<string | null> {
    const picked = await save({
      title: t('project.exportTitle'),
      defaultPath: suggested,
      filters: [{ name: t('project.exportFiles'), extensions: ['haouapkg'] }],
    });
    return picked ?? null;
  }

  async exportSingleFile(session: ProjectSession, output: string): Promise<string> {
    const path = singleFileName(output);
    await exportPackage(session, path);
    return path;
  }

  async pickPackageFile(suggested: string): Promise<string | null> {
    const picked = await save({
      title: t('publish.saveTitle'),
      defaultPath: suggested,
      filters: [{ name: t('publish.files'), extensions: ['zip'] }],
    });
    return picked ?? null;
  }

  publish(request: PublishRequest): Promise<Published> {
    return invoke<Published>('publish_package', { request });
  }

  async pickTranslationExport(suggested: string): Promise<string | null> {
    const picked = await save({
      title: t('translations.saveTitle'),
      defaultPath: suggested,
      filters: [{ name: t('translations.files'), extensions: ['xlsx'] }],
    });
    return picked ?? null;
  }

  async pickTextSave(suggested: string, kind: TextKind): Promise<string | null> {
    const picked = await save({
      title: t(TEXT_FILES[kind].title),
      defaultPath: suggested,
      filters: [{ name: t(TEXT_FILES[kind].files), extensions: [TEXT_FILES[kind].extension] }],
    });
    return picked ?? null;
  }

  saveTextFile(path: string, contents: string, kind: TextKind): Promise<string> {
    return invoke<string>('save_text_file', { path, contents, kind });
  }

  async pickOutlineFile(): Promise<string | null> {
    const picked = await open({
      title: t('outline.openTitle'),
      multiple: false,
      directory: false,
      filters: [{ name: t('outline.files'), extensions: ['json'] }],
    });
    return typeof picked === 'string' ? picked : null;
  }

  readOutlineFile(path: string): Promise<string> {
    return invoke<string>('read_outline_file', { path });
  }

  async pickRecordingListExport(suggested: string): Promise<string | null> {
    const picked = await save({
      title: t('recordings.saveListTitle'),
      defaultPath: suggested,
      filters: [{ name: t('translations.files'), extensions: ['xlsx'] }],
    });
    return picked ?? null;
  }

  exportRecordingList(table: SheetTable, path: string): Promise<string> {
    // The same Excel writer as the translation table; the table names its own sheet.
    return invoke<string>('export_translation_table', { table, path });
  }

  async pickRecordingsFolder(start: string): Promise<string | null> {
    const picked = await open({
      title: t('recordings.folderTitle'),
      directory: true,
      multiple: false,
      defaultPath: start,
    });
    return typeof picked === 'string' ? picked : null;
  }

  listRecordings(folder: string, extensions: string[]): Promise<AudioFile[]> {
    return invoke('list_recordings', { folder, extensions });
  }

  async pickAudioFile(): Promise<string | null> {
    const picked = await open({
      title: t('music.pickTitle'),
      multiple: false,
      directory: false,
      filters: [{ name: t('music.files'), extensions: ['mp3', 'm4a', 'wav'] }],
    });
    return typeof picked === 'string' ? picked : null;
  }

  async pickFontFile(): Promise<string | null> {
    const picked = await open({
      title: t('fontFile.pickTitle'),
      multiple: false,
      directory: false,
      filters: [
        {
          name: t('fontFile.files'),
          extensions: ['ttf', 'otf', 'ttc', 'otc', 'woff', 'woff2'],
        },
      ],
    });
    return typeof picked === 'string' ? picked : null;
  }

  installedFonts(letters: Record<string, string>): Promise<InstalledFont[]> {
    return invoke('installed_fonts', { letters });
  }

  importInstalledFont(family: string): Promise<ImportedFont> {
    return invoke('import_installed_font', { family });
  }

  async importFontFile(path: string): Promise<ImportedFont[]> {
    try {
      return await invoke<ImportedFont[]>('import_font_file', { path });
    } catch (error) {
      // A WOFF file: unpacked here, with the window's zlib, then read as the font it packs.
      if (error !== 'woff') throw error;
      const bytes = new Uint8Array(await invoke<ArrayBuffer>('read_font_file', { path }));
      const font = await woffToFont(bytes, inflate);
      if (!font) throw new Error(t('fontFile.unreadable'));
      return invoke<ImportedFont[]>('import_font_bytes', font);
    }
  }

  async pickVideoFile(): Promise<string | null> {
    const picked = await open({
      title: t('video.pickTitle'),
      multiple: false,
      directory: false,
      filters: [{ name: t('video.files'), extensions: ['mp4', 'm4v', 'mov', 'avi', 'wmv', 'mkv'] }],
    });
    return typeof picked === 'string' ? picked : null;
  }

  async pickCaptionFile(): Promise<string | null> {
    const picked = await open({
      title: t('video.pickCaptionsTitle'),
      multiple: false,
      directory: false,
      filters: [{ name: t('video.captionFiles'), extensions: ['vtt', 'srt'] }],
    });
    return typeof picked === 'string' ? picked : null;
  }

  convertMedia(
    request: MediaRequest,
    onProgress: (fraction: number) => void,
  ): { job: string; done: Promise<ConvertedMedia> } {
    const job = newId();
    const channel = new Channel<number>();
    channel.onmessage = onProgress;
    const done = invoke<ConvertedMedia>('convert_media', {
      request: { job, ...request },
      onProgress: channel,
    }).catch((error: unknown) => {
      if (String(error) === 'cancelled') throw new MediaCancelled();
      throw error instanceof Error ? error : new Error(String(error));
    });
    return { job, done };
  }

  findPauses(asset: string): Promise<Array<[number, number]>> {
    return invoke<Array<[number, number]>>('find_pauses', { asset });
  }

  async cancelMedia(job: string): Promise<void> {
    await invoke('cancel_media', { job });
  }

  mediaEncodersAvailable(): Promise<boolean> {
    return invoke<boolean>('media_encoders_available');
  }

  readCaptionFile(path: string): Promise<string> {
    return invoke<string>('read_caption_file', { path });
  }

  async pickScriptFile(): Promise<string | null> {
    const picked = await open({
      title: t('script.openTitle'),
      multiple: false,
      directory: false,
      filters: [{ name: t('script.files'), extensions: ['docx'] }],
    });
    return typeof picked === 'string' ? picked : null;
  }

  readScript(path: string): Promise<WordDocument> {
    return invoke<WordDocument>('read_script', { path });
  }

  async pickTemplateSave(suggested: string): Promise<string | null> {
    const picked = await save({
      title: t('template.saveTitle'),
      defaultPath: suggested,
      filters: [{ name: t('template.files'), extensions: ['dotx'] }],
    });
    return picked ?? null;
  }

  saveScriptTemplate(path: string): Promise<string> {
    return invoke<string>('save_script_template', { path });
  }

  async pickTranslationImport(): Promise<string | null> {
    const picked = await open({
      title: t('translations.openTitle'),
      multiple: false,
      directory: false,
      filters: [{ name: t('translations.files'), extensions: ['xlsx'] }],
    });
    return typeof picked === 'string' ? picked : null;
  }

  exportTranslationTable(table: SheetTable, path: string): Promise<string> {
    return invoke<string>('export_translation_table', { table, path });
  }

  importTranslationTable(path: string): Promise<SheetTable> {
    return invoke<SheetTable>('import_translation_table', { path });
  }

  async pickPictures(): Promise<string[]> {
    const picked = await open({
      title: t('pictures.pickTitle'),
      multiple: true,
      directory: false,
      filters: [
        { name: t('pictures.files'), extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'] },
      ],
    });
    if (!picked) return [];
    return Array.isArray(picked) ? picked : [picked];
  }

  onFilesDropped(listener: (paths: string[], at: { x: number; y: number }) => void): () => void {
    // Tauri hands over Explorer drops as paths, at a position in physical pixels.
    const stop = getCurrentWebview().onDragDropEvent((event) => {
      if (event.payload.type !== 'drop') return;
      const ratio = window.devicePixelRatio || 1;
      listener(event.payload.paths, {
        x: event.payload.position.x / ratio,
        y: event.payload.position.y / ratio,
      });
    });
    return () => void stop.then((unlisten) => unlisten());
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
