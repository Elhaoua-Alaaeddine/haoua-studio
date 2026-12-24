import type { CustomFont, LanguageId } from '@haoua/course-format';
import { languageLetters } from '@haoua/schema';
import { useEffect, useMemo, useState } from 'react';
import { NativeSelect } from '../components/ui/native-select';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import type { InstalledFont, Platform } from '../platform/platform';
import { useFontFileCoverage } from '../publish/font-letters';
import { languageName } from '../translation/LanguageToggle';
import {
  addImportedFont,
  courseFontList,
  customFontOf,
  groupFonts,
  type ListedFont,
  regularFace,
} from './course-fonts';

/** The last list of this computer's fonts, by the letters asked about: shown while asking again. */
const lastInstalled = new Map<string, InstalledFont[]>();

/**
 * This computer's fonts (stage AQ), each with the languages in `letters` it lacks: the last list
 * at once, then a fresh one, since the author may install a font while Haoua is open. Null until
 * the first list comes; an empty list if it can't be read.
 */
export function useInstalledFonts(
  platform: Platform,
  letters: Readonly<Record<string, string>>,
): InstalledFont[] | null {
  const key = JSON.stringify(letters);
  const [fonts, setFonts] = useState<{ key: string; list: InstalledFont[] } | null>(null);
  useEffect(() => {
    let cancelled = false;
    platform
      .installedFonts(JSON.parse(key) as Record<string, string>)
      .catch(() => [] as InstalledFont[])
      .then((list) => {
        lastInstalled.set(key, list);
        if (!cancelled) setFonts({ key, list });
      });
    return () => {
      cancelled = true;
    };
  }, [platform, key]);
  return fonts?.key === key ? fonts.list : (lastInstalled.get(key) ?? null);
}

export interface FontMenuProps {
  /** The language whose letters sort the fonts: the one being edited or set. */
  language: LanguageId;
  /** A language being added, not in the course yet: its tag, for the fonts Haoua ships for it. */
  tag?: string;
  /** The family chosen, or '' for `none`. */
  value: string;
  onChange(family: string): void;
  /** The first option, for no font of its own: "Course font". */
  none?: string;
  /** How a font Haoua ships is named in this menu, where it needs more than its family. */
  labelOf?(family: string): string;
  /** More fonts to list with the course's (a client profile's own), by family. */
  more?: readonly CustomFont[];
  /**
   * A font copied from this computer or a file. Without it, the font becomes one of the
   * course's; a client profile keeps it in the profile instead.
   */
  onImported?(font: CustomFont): void;
  id?: string;
  'aria-label'?: string;
  title?: string;
  className?: string;
}

/** A course font's option is its family; these mark the others, which no family starts with. */
const INSTALLED = 'installed::';
const FILE = 'add-file::';

/**
 * Custom fonts (stage AQ, ADR 0060), as in Storyline: the course's fonts, then this computer's,
 * then those lacking the language's letters, then Add a font file…. A native list, so typing
 * a font's first letters finds it. Picking a font from this computer or a file copies it into
 * the course first.
 */
export function FontMenu({
  language,
  tag,
  value,
  onChange,
  none,
  labelOf,
  more = [],
  onImported,
  className,
  ...attributes
}: FontMenuProps) {
  const { current, course, commit, platform, notify, assetUrl } = useEditor();
  const [busy, setBusy] = useState(false);
  const letters = useMemo(() => languageLetters(current, language), [current, language]);
  const installed = useInstalledFonts(
    platform,
    useMemo(() => ({ [language]: letters }), [language, letters]),
  );
  const own = [...(current.settings.customFonts ?? []), ...more];
  const coverage = useFontFileCoverage(
    Object.fromEntries(
      own.map((font) => [font.family, { family: font.family, asset: regularFace(font).asset }]),
    ),
    assetUrl,
    true,
  );
  const courseFonts = courseFontList(current, language, coverage, tag);
  for (const font of more) {
    if (!courseFonts.some((each) => each.family.toLowerCase() === font.family.toLowerCase())) {
      courseFonts.push({ family: font.family, coverage: coverage?.get(font.family) ?? null });
    }
  }
  const groups = groupFonts(courseFonts, installed ?? [], language, letters);
  const listed = [...groups.course, ...groups.missing].some(
    (font) => !font.installed && font.family === value,
  );
  const shownLanguage = languageName(current, language);

  const added = (font: Parameters<typeof addImportedFont>[1]) => {
    if (onImported) {
      const kept = customFontOf(font);
      onImported(kept);
      return kept.family;
    }
    return commit(() => addImportedFont(course, font));
  };

  const pick = async (choice: string) => {
    if (choice === '') return onChange('');
    if (!choice.startsWith(INSTALLED) && choice !== FILE) return onChange(choice);
    setBusy(true);
    try {
      if (choice.startsWith(INSTALLED)) {
        const family = choice.slice(INSTALLED.length);
        notify(t('fonts.copying', { family }));
        const chosen = added(await platform.importInstalledFont(family));
        onChange(chosen);
        notify(t('fonts.copied', { family: chosen }));
      } else if (choice === FILE) {
        const path = await platform.pickFontFile();
        if (!path) return;
        const fonts = await platform.importFontFile(path);
        const families = fonts.map(added);
        if (families[0]) onChange(families[0]);
        notify(t('fonts.added', { families: families.join(', ') }));
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), 'problem');
    } finally {
      setBusy(false);
    }
  };

  const option = (font: ListedFont) => (
    <option
      key={`${font.installed ? INSTALLED : ''}${font.family}`}
      value={`${font.installed ? INSTALLED : ''}${font.family}`}
      style={{ fontFamily: `"${font.family}"` }}
    >
      {font.installed ? font.family : (labelOf?.(font.family) ?? font.family)}
    </option>
  );

  return (
    <NativeSelect
      {...attributes}
      className={className}
      value={value}
      disabled={busy}
      aria-busy={busy || undefined}
      onChange={(event) => void pick(event.target.value)}
      data-font-menu={language}
    >
      {none !== undefined && <option value="">{none}</option>}
      <optgroup label={t('fonts.courseFonts')}>
        {!listed && value !== '' && <option value={value}>{labelOf?.(value) ?? value}</option>}
        {groups.course.map(option)}
      </optgroup>
      <optgroup label={t('fonts.thisComputer')}>
        {installed === null ? (
          <option disabled value="">
            {t('fonts.looking')}
          </option>
        ) : (
          groups.computer.map(option)
        )}
      </optgroup>
      {groups.missing.length > 0 && (
        <optgroup label={t('fonts.missingLetters', { language: shownLanguage })}>
          {groups.missing.map(option)}
        </optgroup>
      )}
      <option value={FILE}>{t('fonts.addFile')}</option>
    </NativeSelect>
  );
}
