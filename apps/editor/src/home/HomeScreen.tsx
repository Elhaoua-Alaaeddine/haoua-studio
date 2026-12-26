import {
  BookOpenIcon,
  FilePlusIcon,
  FolderOpenIcon,
  LoaderCircleIcon,
  PaletteIcon,
  XIcon,
} from 'lucide-react';

import { HelpMenu } from '../app/HelpMenu';
import type { NewProjectExtras } from '../app/projects';
import { Button } from '../components/ui/button';
import { Message } from '../components/ui/info-tip';
import { t } from '../i18n';
import { useSlowBusy } from '../lib/progress';
import type { Platform } from '../platform/platform';
import { NewProjectDialog, type ProjectStart } from './NewProjectDialog';
import type { RecentProject } from './recent';

export interface HomeError {
  message: string;
  /** The recent entry that failed to open, so it can be removed from the list. */
  recent?: RecentProject;
}

interface HomeScreenProps {
  recent: RecentProject[];
  busy: boolean;
  error: HomeError | null;
  projectsFolder: string;
  onCreate(
    parent: string,
    name: string,
    start: ProjectStart,
    script?: string,
    extra?: NewProjectExtras,
  ): Promise<string | null>;
  onPickFolder(start: string): Promise<string | null>;
  onPickScript(): Promise<string | null>;
  onOpenFile(): void;
  onOpenRecent(project: RecentProject): void;
  /** Stage AJ: opens a project by its `.haoua` file (New project's name was taken). */
  onOpenProject(manifestPath: string): void;
  onForget(project: RecentProject): void;
  onOpenSample(): void;
  /** The Client profiles dialog (stage J2). */
  onOpenProfiles(): void;
  /** For the Help menu: updates and diagnostics (ADR 0028). */
  platform: Platform;
}

/** First screen: start a project, open one, or pick up a recent one. */
export function HomeScreen(props: HomeScreenProps) {
  const { recent, busy, error } = props;
  const slow = useSlowBusy(busy);
  return (
    <main className="mx-auto flex h-full max-w-3xl flex-col gap-8 px-8 py-12" aria-busy={busy}>
      <header className="flex items-start gap-4">
        <div className="flex flex-1 flex-col gap-1">
          <h1 className="font-semibold text-3xl">{t('app.name')}</h1>
          <p className="text-muted-foreground">{t('home.tagline')}</p>
        </div>
        <HelpMenu platform={props.platform} />
      </header>

      {/* Opening or creating takes a moment on a big project or a busy machine. */}
      <p role="status" className="flex min-h-5 items-center gap-2 text-muted-foreground text-sm">
        {slow && (
          <>
            <LoaderCircleIcon aria-hidden="true" className="size-4 animate-spin" />
            {t('home.opening')}
          </>
        )}
      </p>

      <div className="flex flex-wrap gap-3">
        <NewProjectDialog
          disabled={busy}
          defaultFolder={props.projectsFolder}
          onCreate={props.onCreate}
          onPickFolder={props.onPickFolder}
          onPickScript={props.onPickScript}
          onOpenExisting={props.onOpenProject}
          platform={props.platform}
        >
          <Button disabled={busy}>
            <FilePlusIcon aria-hidden="true" />
            {t('home.new')}
          </Button>
        </NewProjectDialog>
        <Button variant="outline" disabled={busy} onClick={props.onOpenFile}>
          <FolderOpenIcon aria-hidden="true" />
          {t('home.open')}
        </Button>
        <Button variant="outline" disabled={busy} onClick={props.onOpenSample}>
          <BookOpenIcon aria-hidden="true" />
          {t('home.openSample')}
        </Button>
        <Button variant="outline" disabled={busy} onClick={props.onOpenProfiles}>
          <PaletteIcon aria-hidden="true" />
          {t('home.profiles')}
        </Button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-4 rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm"
        >
          <p>
            <Message text={error.message} />
          </p>
          {error.recent && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => error.recent && props.onForget(error.recent)}
            >
              {t('home.forget')}
            </Button>
          )}
        </div>
      )}

      <section aria-labelledby="recent-heading" className="flex flex-col gap-3">
        <h2 id="recent-heading" className="font-medium text-lg">
          {t('home.recent')}
        </h2>
        {recent.length === 0 ? (
          <p className="rounded-md border border-dashed p-6 text-muted-foreground text-sm">
            <Message text={t('home.recentEmpty')} />
          </p>
        ) : (
          <ul className="flex flex-col divide-y rounded-md border">
            {recent.map((project) => (
              <li key={project.manifestPath} className="flex items-center gap-2 pe-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => props.onOpenRecent(project)}
                  className="flex min-w-0 flex-1 flex-col items-start gap-0.5 px-4 py-3 text-start outline-none hover:bg-accent focus-visible:bg-accent disabled:opacity-50"
                >
                  <span dir="auto" className="font-medium">
                    {project.name}
                  </span>
                  <span dir="ltr" className="w-full truncate text-muted-foreground text-xs">
                    {project.folder}
                  </span>
                </button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t('home.forgetNamed', { name: project.name })}
                  title={t('home.forget')}
                  onClick={() => props.onForget(project)}
                >
                  <XIcon aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
