import {
  allLanguageIds,
  baseOf,
  type Course,
  courseVariants,
  isBaseLanguage,
  type Language,
  type LanguageId,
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

/** A language's or dialect's short name: EN, ع, or ع-AE for a dialect (ADR 0053). */
export function shortName(id: LanguageId): string {
  if (isBaseLanguage(id)) return OWN_NAME[id];
  const region = id.split('-').slice(1).join('-').toUpperCase();
  return `${OWN_NAME[baseOf(id)]}-${region}`;
}

/** A language's or dialect's name for authors: English, Arabic, Emirati Arabic. */
export function languageName(course: Course, id: LanguageId): string {
  if (isBaseLanguage(id)) return t(LANGUAGE_NAMES[id]);
  return courseVariants(course).find((variant) => variant.id === id)?.name ?? id;
}

interface LanguageMenuProps {
  course: Course;
  language: LanguageId;
  onChange(language: LanguageId): void;
}

/**
 * The language being edited (decided 16 Oct, F9 option A; a menu since dialects, ADR 0053):
 * each course language and its dialects. F8 goes to the next, Shift+F8 back.
 */
export function LanguageMenu({ course, language, onChange }: LanguageMenuProps) {
  const name = languageName(course, language);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          lang={isBaseLanguage(language) ? language : undefined}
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
            className={isBaseLanguage(option) ? undefined : 'ps-6'}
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
