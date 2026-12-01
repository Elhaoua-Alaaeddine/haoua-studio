import {
  BotIcon,
  CircleHelpIcon,
  ClipboardCopyIcon,
  DownloadIcon,
  FileDownIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { AiAssistantsDialog } from '../ai/AiAssistantsDialog';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu';
import { t } from '../i18n';
import { joinPath } from '../platform/paths';
import type { AvailableUpdate, Platform, UpdateStatus } from '../platform/platform';

/** A newer version found at launch, once per run, so every screen's Help menu can say so. */
let found: Promise<AvailableUpdate | null> | null = null;

function lookOnce(platform: Platform, status: UpdateStatus): Promise<AvailableUpdate | null> {
  found ??= status.enabled ? platform.checkForUpdate().catch(() => null) : Promise.resolve(null);
  return found;
}

/** Forgets the launch check (tests). */
export function forgetUpdateCheck(): void {
  found = null;
}

type Message =
  | { kind: 'update'; update: AvailableUpdate }
  | { kind: 'text'; title: string; text: string };

/**
 * Help (rollout preparation, ADR 0028): the version, "Check for updates…", and "Copy
 * diagnostics" for a bug report. While updates are off, as in the first release, checking
 * says so and who to ask; once they are on, a newer version found at launch shows here.
 */
export function HelpMenu({ platform }: { platform: Platform }) {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [available, setAvailable] = useState<AvailableUpdate | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [installing, setInstalling] = useState(false);
  const [assistants, setAssistants] = useState(false);

  useEffect(() => {
    let live = true;
    void platform.updateStatus().then(async (current) => {
      if (!live) return;
      setStatus(current);
      const update = await lookOnce(platform, current);
      if (live) setAvailable(update);
    });
    return () => {
      live = false;
    };
  }, [platform]);

  const check = async () => {
    try {
      const update = await platform.checkForUpdate();
      if (update) {
        setAvailable(update);
        setMessage({ kind: 'update', update });
      } else {
        setMessage({
          kind: 'text',
          title: t('help.upToDateTitle'),
          text: t('help.upToDate', { version: status?.version ?? '' }),
        });
      }
    } catch (problem) {
      setMessage({
        kind: 'text',
        title: t('help.updatesTitle'),
        text: problem instanceof Error ? problem.message : String(problem),
      });
    }
  };

  const copyDiagnostics = async () => {
    try {
      await navigator.clipboard.writeText(await platform.diagnostics());
      setMessage({ kind: 'text', title: t('help.diagnosticsTitle'), text: t('help.copied') });
    } catch (problem) {
      setMessage({
        kind: 'text',
        title: t('help.diagnosticsTitle'),
        text: t('help.notCopied', {
          reason: problem instanceof Error ? problem.message : String(problem),
        }),
      });
    }
  };

  // Stage AD (ADR 0044): scripts need no markers; the marker template is here, for writers who
  // want them.
  const saveTemplate = async () => {
    const folder = await platform.projectsFolder().catch(() => '');
    const output = await platform.pickTemplateSave(joinPath(folder, t('template.fileName')));
    if (!output) return;
    try {
      const path = await platform.saveScriptTemplate(output);
      setMessage({
        kind: 'text',
        title: t('template.savedTitle'),
        text: t('template.saved', { path }),
      });
    } catch (problem) {
      setMessage({
        kind: 'text',
        title: t('template.savedTitle'),
        text: problem instanceof Error ? problem.message : String(problem),
      });
    }
  };

  const install = async () => {
    setInstalling(true);
    try {
      await platform.installUpdate();
    } catch (problem) {
      setInstalling(false);
      setMessage({
        kind: 'text',
        title: t('help.updatesTitle'),
        text: problem instanceof Error ? problem.message : String(problem),
      });
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="sm"
            variant="ghost"
            title={available ? t('help.updateWaiting', { version: available.version }) : undefined}
          >
            <CircleHelpIcon aria-hidden="true" />
            {t('help.menu')}
            {available && (
              <>
                <span aria-hidden="true" className="size-2 rounded-full bg-primary" />
                <span className="sr-only">{t('help.updateBadge')}</span>
              </>
            )}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" aria-label={t('help.menu')}>
          <DropdownMenuLabel className="font-normal text-muted-foreground text-xs">
            {t('help.version', { version: status?.version ?? '…' })}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() =>
              void (available ? setMessage({ kind: 'update', update: available }) : check())
            }
          >
            <DownloadIcon aria-hidden="true" />
            {available
              ? t('help.install', { version: available.version })
              : t('help.checkForUpdates')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void copyDiagnostics()}>
            <ClipboardCopyIcon aria-hidden="true" />
            {t('help.copyDiagnostics')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => void saveTemplate()}>
            <FileDownIcon aria-hidden="true" />
            {t('template.menu')}
          </DropdownMenuItem>
          {/* Stage P (ADR 0037). */}
          <DropdownMenuItem onSelect={() => setAssistants(true)}>
            <BotIcon aria-hidden="true" />
            {t('help.aiAssistants')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {assistants && (
        <AiAssistantsDialog platform={platform} onClose={() => setAssistants(false)} />
      )}
      {message && (
        <Dialog open onOpenChange={(open) => !open && !installing && setMessage(null)}>
          <DialogContent className="sm:max-w-lg" data-help-message="">
            {message.kind === 'update' ? (
              <>
                <DialogHeader>
                  <DialogTitle>
                    {t('help.updateTitle', { version: message.update.version })}
                  </DialogTitle>
                  <DialogDescription>{t('help.updateHelp')}</DialogDescription>
                </DialogHeader>
                {message.update.notes && (
                  <p className="whitespace-pre-wrap text-sm">{message.update.notes}</p>
                )}
                <DialogFooter>
                  <Button variant="outline" disabled={installing} onClick={() => setMessage(null)}>
                    {t('help.later')}
                  </Button>
                  <Button disabled={installing} onClick={() => void install()}>
                    {t(installing ? 'help.installing' : 'help.installNow')}
                  </Button>
                </DialogFooter>
              </>
            ) : (
              <>
                <DialogHeader>
                  <DialogTitle>{message.title}</DialogTitle>
                  <DialogDescription>{message.text}</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button onClick={() => setMessage(null)}>{t('common.close')}</Button>
                </DialogFooter>
              </>
            )}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
