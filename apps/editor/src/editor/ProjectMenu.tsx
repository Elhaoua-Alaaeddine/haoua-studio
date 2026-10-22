import { ChevronDownIcon, FileArchiveIcon, LogOutIcon } from 'lucide-react';
import { Button } from '../components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu';
import { t } from '../i18n';
import { withProgress } from '../lib/progress';
import { joinPath } from '../platform/paths';
import type { Platform } from '../platform/platform';
import type { ProjectSession } from '../project/session';

interface ProjectMenuProps {
  platform: Platform;
  session: ProjectSession;
  /** The project's name, for the suggested file name. */
  name: string;
  notify(text: string, kind?: 'info' | 'problem'): void;
  onClose(): void;
}

/**
 * What is done to the project as a whole (user's choice, 22 Oct): export it as one
 * .haouapkg for email or backup (decision 6), or close it. "Make a copy for a client" joins
 * it in Phase 1.5.
 */
export function ProjectMenu({ platform, session, name, notify, onClose }: ProjectMenuProps) {
  const exportFile = async () => {
    const folder = await platform.projectsFolder().catch(() => '');
    const safe = name.replace(/[\\/:*?"<>|]/g, '-').trim() || 'Course';
    const output = await platform.pickSingleFileExport(joinPath(folder, `${safe}.haouapkg`));
    if (!output) return;
    try {
      const path = await withProgress(notify, t('project.exporting'), () =>
        platform.exportSingleFile(session, output),
      );
      notify(t('project.exported', { path }));
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), 'problem');
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="ghost" title={t('project.menuHint')}>
          {t('project.menu')}
          <ChevronDownIcon aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => void exportFile()}>
          <FileArchiveIcon aria-hidden="true" />
          {t('project.export')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onClose}>
          <LogOutIcon aria-hidden="true" />
          {t('editor.closeProject')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
