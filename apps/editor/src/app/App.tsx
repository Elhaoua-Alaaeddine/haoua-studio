import { useCallback, useEffect, useRef, useState } from 'react';
import { EditorScreen } from '../editor/EditorScreen';
import { type HomeError, HomeScreen } from '../home/HomeScreen';
import { forgetProject, loadRecent, type RecentProject, rememberProject } from '../home/recent';
import type { Platform } from '../platform/platform';
import { ClientProfilesDialog } from '../profiles/ClientProfilesDialog';
import type { ListedProfile } from '../profiles/profiles';
import {
  closeOpenedProject,
  copyForClient,
  createNewProject,
  type OpenedProject,
  openProjectFile,
  openSampleProject,
} from './projects';

/** Set once the first launch has opened the sample course, so it happens only once. */
const SAMPLE_SHOWN = 'haoua.sampleShown';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

interface AppProps {
  platform: Platform;
  storage: Store;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function App({ platform, storage }: AppProps) {
  const [project, setProject] = useState<OpenedProject | null>(null);
  const [recent, setRecent] = useState(() => loadRecent(storage));
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<HomeError | null>(null);
  const [projectsFolder, setProjectsFolder] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [profiles, setProfiles] = useState(false);
  const projectRef = useRef<OpenedProject | null>(null);
  projectRef.current = project;

  /**
   * Closes what is open, then opens something else. A failure is shown on the home screen,
   * unless `inline` (the New project dialog shows its own), and returned.
   */
  const open = useCallback(
    async (
      load: () => Promise<OpenedProject>,
      { from, inline = false }: { from?: RecentProject; inline?: boolean } = {},
    ): Promise<string | null> => {
      setBusy(true);
      setError(null);
      try {
        const current = projectRef.current;
        if (current) {
          await closeOpenedProject(platform, current);
          setProject(null);
        }
        const opened = await load();
        setRecent(rememberProject(storage, opened.info));
        setProject(opened);
        return null;
      } catch (problem) {
        const message = messageOf(problem);
        if (!inline) setError(from ? { message, recent: from } : { message });
        return message;
      } finally {
        setBusy(false);
      }
    },
    [platform, storage],
  );

  /** "Make a copy for a client": the copy replaces this project in the window. */
  const copy = useCallback(
    async (request: { profile: ListedProfile; parent: string; name: string }) => {
      const from = projectRef.current;
      if (!from) return null;
      setBusy(true);
      try {
        const opened = await copyForClient(platform, from, request, setSaveError);
        setRecent(rememberProject(storage, opened.info));
        setProject(opened);
        return null;
      } catch (problem) {
        return messageOf(problem);
      } finally {
        setBusy(false);
      }
    },
    [platform, storage],
  );

  const openPath = useCallback(
    (path: string, from?: RecentProject) =>
      open(() => openProjectFile(platform, path, setSaveError), from ? { from } : {}),
    [open, platform],
  );

  // Start-up: the device ID first (saving needs it), then a file from Explorer, or the
  // sample on the very first launch.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      try {
        await platform.deviceId();
        setProjectsFolder(await platform.projectsFolder());
      } catch (problem) {
        setError({ message: messageOf(problem) });
        setBusy(false);
        return;
      }
      const launched = await platform.launchPath();
      if (launched) {
        await openPath(launched);
      } else if (!storage.getItem(SAMPLE_SHOWN)) {
        storage.setItem(SAMPLE_SHOWN, '1');
        await open(() => openSampleProject(platform, setSaveError));
      } else {
        setBusy(false);
      }
    })();
  }, [platform, storage, open, openPath]);

  useEffect(() => platform.onOpenRequested((path) => void openPath(path)), [platform, openPath]);

  // Closing the window saves the last edits first.
  useEffect(
    () =>
      platform.onCloseRequested(async () => {
        const current = projectRef.current;
        if (current) await closeOpenedProject(platform, current);
      }),
    [platform],
  );

  const close = useCallback(async () => {
    const current = projectRef.current;
    if (!current) return;
    setBusy(true);
    await closeOpenedProject(platform, current);
    setProject(null);
    setRecent(loadRecent(storage));
    setBusy(false);
  }, [platform, storage]);

  if (project) {
    return (
      <EditorScreen
        key={project.info.manifestPath}
        project={project}
        platform={platform}
        saveError={saveError}
        onCopyForClient={copy}
        onClose={() => void close()}
      />
    );
  }
  return (
    <>
      <HomeScreen
        platform={platform}
        recent={recent}
        busy={busy}
        error={error}
        projectsFolder={projectsFolder}
        onCreate={(parent, name, start, script, extra) =>
          open(() => createNewProject(platform, parent, name, start, setSaveError, script, extra), {
            inline: true,
          })
        }
        onPickFolder={(start) => platform.pickFolder(start)}
        onPickScript={() => platform.pickScriptFile()}
        onOpenFile={async () => {
          const path = await platform.pickProjectFile();
          if (path) await openPath(path);
        }}
        onOpenRecent={(entry) => void openPath(entry.manifestPath, entry)}
        onForget={(entry) => {
          setRecent(forgetProject(storage, entry.manifestPath));
          setError(null);
        }}
        onOpenSample={() => void open(() => openSampleProject(platform, setSaveError))}
        onOpenProfiles={() => setProfiles(true)}
      />
      {profiles && (
        <ClientProfilesDialog
          platform={platform}
          course={null}
          onClose={() => setProfiles(false)}
        />
      )}
    </>
  );
}
