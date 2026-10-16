import { XIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { OpenedProject } from '../app/projects';
import { Button } from '../components/ui/button';
import { t } from '../i18n';
import { SaveStatus } from './SaveStatus';

interface EditorScreenProps {
  project: OpenedProject;
  /** The last save failure, in words for the author; shown while saving keeps failing. */
  saveError: string | null;
  onClose(): void;
}

/** The open project. Saving is automatic; Ctrl+S and leaving the window save at once. */
export function EditorScreen({ project, saveError, onClose }: EditorScreenProps) {
  const { session, info } = project;
  const [notice, setNotice] = useState(project.notice);
  const [failing, setFailing] = useState(session.status === 'failed');
  useEffect(() => session.onStatus((status) => setFailing(status === 'failed')), [session]);

  useEffect(() => {
    const flush = () => void session.flush();
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        flush();
      }
    };
    window.addEventListener('blur', flush);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('blur', flush);
      window.removeEventListener('keydown', onKey);
    };
  }, [session]);

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b px-3">
        <h1 dir="auto" className="truncate font-semibold">
          {info.manifest.name}
        </h1>
        <SaveStatus session={session} />
        <div className="ms-auto flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={onClose}>
            {t('editor.closeProject')}
          </Button>
        </div>
      </header>
      {failing && saveError && (
        <div role="alert" className="border-b bg-destructive/10 px-4 py-2 text-sm">
          {saveError}
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 border-b bg-accent px-4 py-2 text-sm"
        >
          <span dir="auto">{notice}</span>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t('common.dismiss')}
            onClick={() => setNotice(null)}
          >
            <XIcon aria-hidden="true" />
          </Button>
        </div>
      )}
      <main className="flex flex-1 items-center justify-center text-muted-foreground">
        <p>{t('editor.comingSoon')}</p>
      </main>
    </div>
  );
}
