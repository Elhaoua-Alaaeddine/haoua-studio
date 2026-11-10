import { LANGUAGES, type Language } from '@haoua/course-format';
import { t } from '../i18n';
import { cn } from '../lib/utils';
import { LANGUAGE_NAMES } from './gaps';

/** How each language names itself on the toggle, as the player's switch does. */
const OWN_NAME: Record<Language, string> = { en: 'EN', ar: 'ع' };

interface LanguageToggleProps {
  language: Language;
  onChange(language: Language): void;
}

/**
 * EN | ع: the language being edited (decided 16 Oct, F9 option A). F8 switches too; the
 * tooltip says so.
 */
export function LanguageToggle({ language, onChange }: LanguageToggleProps) {
  return (
    <fieldset className="flex items-center rounded-md border p-0.5">
      <legend className="sr-only">{t('language.editing')}</legend>
      {LANGUAGES.map((option) => (
        <button
          key={option}
          type="button"
          lang={option}
          aria-pressed={language === option}
          aria-label={t('language.editNamed', {
            short: OWN_NAME[option],
            language: t(LANGUAGE_NAMES[option]),
          })}
          title={t('language.editHint', { language: t(LANGUAGE_NAMES[option]) })}
          onClick={() => onChange(option)}
          className={cn(
            'h-7 min-w-9 rounded-sm px-2 font-medium text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
            language === option ? 'bg-primary text-primary-foreground' : 'hover:bg-accent',
          )}
        >
          {OWN_NAME[option]}
        </button>
      ))}
    </fieldset>
  );
}
