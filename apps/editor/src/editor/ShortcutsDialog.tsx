import { KeyboardIcon } from 'lucide-react';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../components/ui/dialog';
import { t } from '../i18n';
import { SHORTCUT_LIST } from './shortcuts';

/** Every editor shortcut, by where it works. Read from the same table the keys use. */
export function ShortcutsDialog() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="icon-sm" variant="ghost" aria-label={t('keys.open')} title={t('keys.open')}>
          <KeyboardIcon aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('keys.title')}</DialogTitle>
          <DialogDescription>{t('keys.description')}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-5 sm:grid-cols-2">
          {SHORTCUT_LIST.map(({ area, items }) => (
            <section key={area} aria-label={t(area)}>
              <h3 className="mb-1.5 font-semibold text-sm">{t(area)}</h3>
              <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-sm">
                {items.map(([keys, what]) => (
                  <div key={what} className="contents">
                    <dt>{t(what)}</dt>
                    <dd dir="ltr" className="text-end font-mono text-muted-foreground text-xs">
                      {keys}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
