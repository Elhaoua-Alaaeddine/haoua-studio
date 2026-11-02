import {
  ChevronDownIcon,
  FileArchiveIcon,
  FileAudioIcon,
  FileDownIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  LogOutIcon,
  PaletteIcon,
  SparklesIcon,
} from 'lucide-react';
import { useRef } from 'react';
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
  /** Opens the script import (stage K). */
  onImportScript(): void;
  /** Saves the recording list, or opens the recordings import (stage N). */
  onRecordings(which: 'list' | 'import'): void;
  /** Course outlines for AI assistants (stage O): export, import, or the authoring guide. */
  onOutline(which: 'export' | 'import' | 'guide'): void;
  /** Opens one of the client-profile dialogs (stage J2). */
  onProfiles(which: 'profiles' | 'apply' | 'copy'): void;
  onClose(): void;
}

/**
 * What is done to the project as a whole (user's choice, 22 Oct): import a Word script
 * (stage K), export it as one .haouapkg for email or backup (decision 6), or close it. "Make a
 * copy for a client" joins it in Phase 1.5.
 */
export function ProjectMenu({
  platform,
  session,
  name,
  notify,
  onImportScript,
  onRecordings,
  onOutline,
  onProfiles,
  onClose,
}: ProjectMenuProps) {
  // The import opens a dialog; focus going back to the menu button would close it again.
  const keepFocus = useRef(false);

  const saveTemplate = async () => {
    const folder = await platform.projectsFolder().catch(() => '');
    const output = await platform.pickTemplateSave(joinPath(folder, t('template.fileName')));
    if (!output) return;
    try {
      const path = await platform.saveScriptTemplate(output);
      notify(t('template.saved', { path }));
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), 'problem');
    }
  };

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
      <DropdownMenuContent
        align="end"
        onCloseAutoFocus={(event) => {
          if (!keepFocus.current) return;
          keepFocus.current = false;
          event.preventDefault();
        }}
      >
        <DropdownMenuItem
          onSelect={() => {
            keepFocus.current = true;
            onImportScript();
          }}
        >
          <FileTextIcon aria-hidden="true" />
          {t('import.menu')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void saveTemplate()}>
          <FileDownIcon aria-hidden="true" />
          {t('template.menu')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => onRecordings('list')}>
          <FileSpreadsheetIcon aria-hidden="true" />
          {t('recordings.listMenu')}
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => {
            keepFocus.current = true;
            onRecordings('import');
          }}
        >
          <FileAudioIcon aria-hidden="true" />
          {t('recordings.importMenu')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {(['guide', 'export', 'import'] as const).map((which) => (
          <DropdownMenuItem
            key={which}
            onSelect={() => {
              keepFocus.current = true;
              onOutline(which);
            }}
          >
            <SparklesIcon aria-hidden="true" />
            {t(`outline.menu.${which}`)}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        {(['apply', 'copy', 'profiles'] as const).map((which) => (
          <DropdownMenuItem
            key={which}
            onSelect={() => {
              keepFocus.current = true;
              onProfiles(which);
            }}
          >
            <PaletteIcon aria-hidden="true" />
            {t(`project.${which}Profile`)}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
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
