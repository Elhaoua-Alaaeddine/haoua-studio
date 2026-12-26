import { useEffect, useId, useState } from 'react';
import { CopyButton } from '../components/CopyButton';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { CheckboxField } from '../components/ui/fields';
import { InfoTip, Message, SectionHeading } from '../components/ui/info-tip';
import { t } from '../i18n';
import type { AiSettings, Platform } from '../platform/platform';

/**
 * Help › AI assistants… (stage P, ADR 0037): whether AI apps on this PC may use Haoua, off
 * until the author turns it on after the confidentiality warning; setting Claude Desktop or LM
 * Studio up, or copying the setup for another app; and the apps the author answered, each with
 * Remove.
 */
export function AiAssistantsDialog({ platform, onClose }: { platform: Platform; onClose(): void }) {
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [warning, setWarning] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [setup, setSetup] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const switchId = useId();

  useEffect(() => {
    void platform.aiSettings().then(setSettings);
  }, [platform]);

  const run = async (action: () => Promise<unknown>, done?: string) => {
    try {
      await action();
      if (done) setMessage(done);
    } catch (problem) {
      setMessage(problem instanceof Error ? problem.message : String(problem));
    }
  };

  const turn = (enabled: boolean) =>
    run(async () => setSettings(await platform.setAiEnabled(enabled)));

  const apps = Object.entries(settings?.apps ?? {}).sort(([a], [b]) => a.localeCompare(b));

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle tip={t('ai.descriptionHelp')}>{t('ai.title')}</DialogTitle>
        </DialogHeader>

        <div className="flex items-center gap-1">
          <label htmlFor={switchId} className="flex items-center gap-2 font-medium text-sm">
            <input
              id={switchId}
              type="checkbox"
              role="switch"
              aria-checked={settings?.enabled ?? false}
              className="size-4 accent-primary"
              checked={settings?.enabled ?? false}
              disabled={!settings}
              onChange={(event) => {
                if (event.target.checked) {
                  setUnderstood(false);
                  setWarning(true);
                } else {
                  void turn(false);
                }
              }}
            />
            {t('ai.enable')}
          </label>
          <InfoTip about={t('ai.enable')} text={t('ai.enableHelp')} />
        </div>

        <section className="grid gap-2 border-t pt-3" aria-labelledby={`${switchId}-setup`}>
          <SectionHeading id={`${switchId}-setup`}>{t('ai.setupTitle')}</SectionHeading>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => void run(() => platform.setUpAiApp('claude'), t('ai.setupClaudeDone'))}
            >
              {t('ai.setupClaude')}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void run(() => platform.setUpAiApp('lmstudio'), t('ai.setupLmStudioDone'))
              }
            >
              {t('ai.setupLmStudio')}
            </Button>
            <CopyButton
              size="sm"
              variant="outline"
              // Shown as well, to copy by hand when the clipboard can't be used.
              text={async () => {
                const text = await platform.aiSetupText();
                setSetup(text);
                return text;
              }}
            >
              {t('ai.setupCopy')}
            </CopyButton>
          </div>
          {setup && (
            <div className="grid gap-1 text-xs">
              <p>
                <Message text={t('ai.setupOther')} />
              </p>
              <pre dir="ltr" className="overflow-x-auto rounded-md bg-muted p-2">
                {setup}
              </pre>
            </div>
          )}
        </section>

        <section className="grid gap-2 border-t pt-3" aria-labelledby={`${switchId}-apps`}>
          <SectionHeading id={`${switchId}-apps`} tip={t('ai.appsHelp')}>
            {t('ai.appsTitle')}
          </SectionHeading>
          {apps.length === 0 ? (
            <p className="text-muted-foreground text-sm">{t('ai.appsEmpty')}</p>
          ) : (
            <ul className="grid gap-1" aria-label={t('ai.appsTitle')}>
              {apps.map(([name, allowed]) => (
                <li key={name} className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">{name}</span>
                  <span className="text-muted-foreground text-xs">
                    {t(allowed ? 'ai.appAllowed' : 'ai.appRefused')}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={t('ai.removeApp', { name })}
                    onClick={() =>
                      void run(async () => setSettings(await platform.removeAiApp(name)))
                    }
                  >
                    {t('ai.remove')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {message && (
          <p role="status" className="text-sm">
            <Message text={message} />
          </p>
        )}

        <DialogFooter>
          <Button onClick={onClose}>{t('common.close')}</Button>
        </DialogFooter>

        {warning && (
          <Dialog open onOpenChange={(open) => !open && setWarning(false)}>
            <DialogContent className="sm:max-w-lg">
              <DialogHeader>
                <DialogTitle>{t('ai.warningTitle')}</DialogTitle>
                <DialogDescription>
                  <Message text={t('ai.warningReads')} />
                </DialogDescription>
              </DialogHeader>
              <ul className="grid list-disc gap-1 ps-5 text-sm">
                <li>
                  <Message text={t('ai.warningApproved')} />
                </li>
                <li>
                  <Message text={t('ai.warningPlaceholders')} />
                </li>
                <li>
                  <Message text={t('ai.warningLocal')} />
                </li>
              </ul>
              <p className="text-sm">{t('ai.warningSafe')}</p>
              <CheckboxField
                label={t('ai.warningUnderstood')}
                checked={understood}
                onChange={setUnderstood}
              />
              <DialogFooter>
                <Button variant="outline" onClick={() => setWarning(false)}>
                  {t('common.cancel')}
                </Button>
                <Button
                  disabled={!understood}
                  onClick={() => {
                    setWarning(false);
                    void turn(true);
                  }}
                >
                  {t('ai.turnOn')}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </DialogContent>
    </Dialog>
  );
}
