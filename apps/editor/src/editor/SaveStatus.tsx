import { useEffect, useState } from 'react';
import { t } from '../i18n';
import { cn } from '../lib/utils';
import type { ProjectSession, SaveStatus as Status } from '../project/session';

const LABELS: Record<Status, Parameters<typeof t>[0]> = {
  saved: 'editor.saved',
  waiting: 'editor.saving',
  failed: 'editor.saveFailed',
};

/** "All changes saved", "Saving…" or a warning: there is no save button (ADR 0005). */
export function SaveStatus({ session }: { session: ProjectSession }) {
  const [status, setStatus] = useState(session.status);
  useEffect(() => {
    setStatus(session.status);
    return session.onStatus(setStatus);
  }, [session]);
  return (
    <span
      role="status"
      className={cn(
        'shrink-0 whitespace-nowrap text-sm',
        status === 'failed' ? 'text-destructive' : 'text-muted-foreground',
      )}
    >
      {t(LABELS[status])}
    </span>
  );
}
