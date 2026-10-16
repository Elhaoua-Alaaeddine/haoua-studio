import { LANGUAGES, type Language, type TextDirection } from '@haoua/course-format';
import { SettingsIcon } from 'lucide-react';
import { useId } from 'react';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../components/ui/dialog';
import { NativeSelect } from '../components/ui/native-select';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';

const LANGUAGE_NAMES: Record<Language, Parameters<typeof t>[0]> = {
  en: 'language.en',
  ar: 'language.ar',
};

/** Course-wide settings. Every change applies at once and can be undone. */
export function CourseSettingsDialog() {
  const { current, course } = useEditor();
  const directionHelp = useId();
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost" title={t('settings.title')}>
          <SettingsIcon aria-hidden="true" />
          {t('settings.open')}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t('settings.title')}</DialogTitle>
          <DialogDescription>{t('settings.description')}</DialogDescription>
        </DialogHeader>

        <section className="grid gap-3" aria-labelledby="settings-direction">
          <h3 id="settings-direction" className="font-medium">
            {t('settings.direction')}
          </h3>
          <p id={directionHelp} className="text-muted-foreground text-sm">
            {t('settings.directionHelp')}
          </p>
          {LANGUAGES.map((language) => (
            <div key={language} className="flex items-center justify-between gap-4 text-sm">
              <label htmlFor={`${directionHelp}-${language}`}>{t(LANGUAGE_NAMES[language])}</label>
              <NativeSelect
                id={`${directionHelp}-${language}`}
                aria-describedby={directionHelp}
                value={current.settings.textDirection[language]}
                onChange={(event) =>
                  course.updateSettings({
                    textDirection: { [language]: event.target.value as TextDirection },
                  })
                }
              >
                <option value="ltr">{t('direction.ltr')}</option>
                <option value="rtl">{t('direction.rtl')}</option>
              </NativeSelect>
            </div>
          ))}
        </section>
      </DialogContent>
    </Dialog>
  );
}
