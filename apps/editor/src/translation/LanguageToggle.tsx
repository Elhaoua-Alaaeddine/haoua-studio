import {
  addedLanguages,
  allLanguageIds,
  type Course,
  courseVariants,
  fallbackLanguage,
  isAddedLanguage,
  isBaseLanguage,
  type Language,
  type LanguageId,
  languageOf,
} from '@haoua/course-format';
import { CheckIcon, ChevronDownIcon } from 'lucide-react';
import { Button } from '../components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu';
import { t } from '../i18n';
import { LANGUAGE_NAMES } from './gaps';

/** How each language names itself on the menu, as the player's switch does. */
const OWN_NAME: Record<Language, string> = { en: 'EN', ar: 'ع' };

/**
 * A language's or dialect's short name: EN, ع, ع-AE for a dialect of Arabic, and an added
 * language's code, UR, or its dialect's, UR-IN (ADR 0053).
 */
export function shortName(id: LanguageId): string {
  if (isBaseLanguage(id)) return OWN_NAME[id];
  const base = fallbackLanguage(id);
  if (!base) return id.toUpperCase();
  const region = id.split('-').slice(1).join('-').toUpperCase();
  return `${OWN_NAME[base]}-${region}`;
}

/** A language's or dialect's name for authors: English, Arabic, Emirati Arabic, Urdu. */
export function languageName(course: Course, id: LanguageId): string {
  if (isBaseLanguage(id)) return t(LANGUAGE_NAMES[id]);
  return (
    courseVariants(course).find((variant) => variant.id === id)?.name ??
    addedLanguages(course).find((language) => language.id === id)?.name ??
    id
  );
}

/** The `lang` of a language's own name on a menu: its code, for a language or a dialect. */
function langOf(course: Course, id: LanguageId): string | undefined {
  if (isBaseLanguage(id)) return id;
  const language = languageOf(course, id);
  return isAddedLanguage(course, language) ? undefined : (fallbackLanguage(id) ?? undefined);
}

interface LanguageMenuProps {
  course: Course;
  language: LanguageId;
  onChange(language: LanguageId): void;
}

/**
 * The language being edited (decided 16 Oct, F9 option A; a menu since dialects, ADR 0053):
 * each course language, English, Arabic and added ones, and their dialects. F8 goes to the next,
 * Shift+F8 back.
 */
export function LanguageMenu({ course, language, onChange }: LanguageMenuProps) {
  const name = languageName(course, language);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          lang={langOf(course, language)}
          aria-label={t('language.menu', { short: shortName(language), language: name })}
          title={t('language.menuHint')}
          className="min-w-12 gap-1 px-2 font-medium"
        >
          {shortName(language)}
          <ChevronDownIcon aria-hidden="true" className="size-3" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" aria-label={t('language.editing')}>
        {allLanguageIds(course).map((option) => (
          <DropdownMenuItem
            key={option}
            aria-current={option === language ? 'true' : undefined}
            onSelect={() => onChange(option)}
            // A dialect sits under its language.
            className={languageOf(course, option) === option ? undefined : 'ps-6'}
          >
            <CheckIcon
              aria-hidden="true"
              className={option === language ? 'size-4' : 'size-4 opacity-0'}
            />
            <span>{languageName(course, option)}</span>
            <span className="ms-auto text-muted-foreground text-xs">{shortName(option)}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
