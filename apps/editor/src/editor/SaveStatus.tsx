import { useEffect, useState } from 'react';
import { t } from '../i18n';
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
      className={status === 'failed' ? 'text-destructive text-sm' : 'text-muted-foreground text-sm'}
    >
      {t(LABELS[status])}
    </span>
  );
}
