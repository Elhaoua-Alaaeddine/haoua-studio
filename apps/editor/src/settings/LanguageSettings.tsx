import {
  type AddedLanguage,
  addedLanguages,
  allLanguageIds,
  type CourseLanguages,
  courseLanguages,
  courseVariants,
  DIGIT_SYSTEMS,
  type Language,
  type LanguageId,
  type LanguageVariant,
  languageIdOf,
  slotFor,
  type TextDirection,
} from '@haoua/course-format';
import {
  addLanguage,
  defaultFontFor,
  fitTitlesInEveryLanguage,
  notoFontsFor,
  removeLanguage,
} from '@haoua/schema';
import { PlusIcon, SearchIcon, Trash2Icon, XIcon } from 'lucide-react';
import { type ReactNode, useId, useMemo, useState } from 'react';
import { Button } from '../components/ui/button';
import { TextField } from '../components/ui/fields';
import { Message, SectionHeading, WithTip } from '../components/ui/info-tip';
import { useEditor } from '../editor/editor-context';
import { FontMenu } from '../fonts/FontMenu';
import { t } from '../i18n';
import { SelectField } from '../quiz/quiz-fields';
import { LANGUAGE_NAMES } from '../translation/gaps';
import { languageName } from '../translation/LanguageToggle';
import {
  commonLanguages,
  DIGIT_EXAMPLES,
  type LanguageSuggestion,
  matchesSearch,
  regionalParent,
  suggestionFor,
} from './common-languages';

/** The names learners see and the audio file words a language has unless the author sets one. */
const BUILT_IN_NAME: Record<Language, string> = { en: 'English', ar: 'العربية' };
const BUILT_IN_WORD: Record<Language, string> = { en: 'ENG', ar: 'ARB' };

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Course settings › Languages (ADR 0062): English and Arabic, then every language added to the
 * course, in one list with one form to add one. A language "based on" another uses its words
 * until its own are typed, with its labels, fonts and direction; the course file keeps it as a
 * variant (ADR 0053), as courses have since 0.8.8. One based on none has its own of everything.
 */
export function LanguageSettings() {
  const { current, course, commit, setLanguage } = useEditor();
  const headingId = useId();
  const names = current.settings.languageNames ?? {};
  const words = current.settings.fileWords ?? {};
  const variants = courseVariants(current);
  return (
    <div className="grid gap-5">
      <SelectField
        label={t('settings.languages')}
        tip={t('settings.languagesHelp')}
        value={current.settings.languages ?? 'both'}
        onChange={(value) => {
          commit(() => course.updateSettings({ languages: value as CourseLanguages }));
          // A one-language course is edited in its language.
          if (value !== 'both') setLanguage(value);
        }}
        options={[
          ['both', t('settings.languagesBoth')],
          ['en', t('settings.languagesEnglish')],
          ['ar', t('settings.languagesArabic')],
        ]}
      />
      <section aria-labelledby={headingId} className="grid gap-3 border-t pt-4">
        <SectionHeading id={headingId}>{t('languages.list')}</SectionHeading>
        <ul aria-labelledby={headingId} className="grid gap-3">
          {courseLanguages(current).map((language) => (
            <LanguageRow key={language} id={language} name={t(LANGUAGE_NAMES[language])}>
              <LearnerName
                id={language}
                placeholder={BUILT_IN_NAME[language]}
                lang={language}
                value={names[language]}
              />
              <TextField
                label={t('languages.fileWord')}
                tip={t('languages.fileWordHelp')}
                value={words[language] ?? ''}
                placeholder={BUILT_IN_WORD[language]}
                onCommit={(word) => commit(() => course.setFileWord(language, word || null))}
              />
            </LanguageRow>
          ))}
          {variants
            .filter((variant) => variant.parent === 'en' || variant.parent === 'ar')
            .map((variant) => (
              <BasedLanguageRow key={variant.id} variant={variant} />
            ))}
          {addedLanguages(current).flatMap((language) => [
            <OwnLanguageRow key={language.id} language={language} />,
            ...variants
              .filter((variant) => variant.parent === language.id)
              .map((variant) => <BasedLanguageRow key={variant.id} variant={variant} />),
          ])}
        </ul>
      </section>
      <AddLanguage taken={allLanguageIds(current)} />
    </div>
  );
}

/** One language's settings: its name and code, what it is based on, and its fields. */
function LanguageRow({
  id,
  name,
  code,
  basedOn,
  onRemove,
  children,
}: {
  id: LanguageId;
  name: string;
  code?: string;
  basedOn?: string;
  onRemove?: () => void;
  children: ReactNode;
}) {
  return (
    <li data-course-language={id}>
      <fieldset aria-label={name} className="grid grid-cols-2 gap-2 rounded-md border p-3">
        <div className="col-span-2 flex items-center gap-2">
          <span className="font-medium text-sm">{name}</span>
          {code && (
            <span className="text-muted-foreground text-xs" dir="ltr">
              {code}
            </span>
          )}
          {basedOn && (
            <span className="text-muted-foreground text-xs">
              {t('languages.basedOnName', { language: basedOn })}
            </span>
          )}
          {onRemove && (
            <Button
              size="sm"
              variant="ghost"
              className="ms-auto h-7"
              aria-label={t('languages.removeNamed', { name })}
              onClick={onRemove}
            >
              <Trash2Icon aria-hidden="true" />
              {t('languages.remove')}
            </Button>
          )}
        </div>
        {children}
      </fieldset>
    </li>
  );
}

function LearnerName({
  id,
  value,
  placeholder,
  lang,
  dir,
}: {
  id: LanguageId;
  value: string | undefined;
  placeholder: string;
  lang: string;
  dir?: TextDirection;
}) {
  const { course, commit } = useEditor();
  return (
    <TextField
      label={t('languages.learnerName')}
      tip={t('languages.learnerNameHelp')}
      value={value ?? ''}
      placeholder={placeholder}
      lang={lang}
      {...(dir ? { dir } : {})}
      onCommit={(name) => commit(() => course.setLanguageName(id, name || null))}
    />
  );
}

/** A language based on another: its names and file word; the rest is the other language's. */
function BasedLanguageRow({ variant }: { variant: LanguageVariant }) {
  const { current, course, commit, notify } = useEditor();
  const update = (patch: Parameters<typeof course.updateVariant>[1]) => {
    try {
      commit(() => course.updateVariant(variant.id, patch));
    } catch (error) {
      notify(messageOf(error), 'problem');
    }
  };
  return (
    <LanguageRow
      id={variant.id}
      name={variant.name}
      code={variant.tag}
      basedOn={languageName(current, variant.parent)}
      onRemove={() => {
        commit(() => course.removeVariant(variant.id));
        notify(t('languages.removed', { name: variant.name }));
      }}
    >
      <TextField
        label={t('languages.name')}
        value={variant.name}
        onCommit={(name) => update({ name })}
      />
      <LearnerName
        id={variant.id}
        value={current.settings.languageNames?.[variant.id]}
        placeholder={variant.name}
        lang={variant.parent}
      />
      <TextField
        label={t('languages.fileWord')}
        tip={t('languages.fileWordHelp')}
        value={variant.fileWord}
        onCommit={(fileWord) => update({ fileWord })}
      />
    </LanguageRow>
  );
}

/** A language with its own of everything, its settings changed in place. */
function OwnLanguageRow({ language }: { language: AddedLanguage }) {
  const { current, course, commit, notify } = useEditor();
  const update = (patch: Parameters<typeof course.updateLanguage>[1]) => {
    try {
      commit(() => {
        course.updateLanguage(language.id, patch);
        // Nastaliq's taller lines: the language choice title grows to hold them (ADR 0059).
        if ('font' in patch) fitTitlesInEveryLanguage(course);
      });
    } catch (error) {
      notify(messageOf(error), 'problem');
    }
  };
  return (
    <LanguageRow
      id={language.id}
      name={language.name}
      code={language.tag}
      onRemove={() => {
        commit(() => removeLanguage(course, language.id));
        notify(t('languages.removed', { name: language.name }));
      }}
    >
      <TextField
        label={t('languages.name')}
        value={language.name}
        onCommit={(name) => update({ name })}
      />
      <LearnerName
        id={language.id}
        value={current.settings.languageNames?.[language.id]}
        placeholder={language.name}
        lang={language.tag}
        dir={language.direction}
      />
      <TextField
        label={t('languages.fileWord')}
        tip={t('languages.fileWordHelp')}
        value={language.fileWord}
        onCommit={(fileWord) => update({ fileWord })}
      />
      <LanguageChoices
        direction={language.direction}
        digits={language.digits}
        labels={language.labels}
        onChange={update}
      />
      <FontChoice
        language={language}
        value={language.font ?? ''}
        onChange={(font) => {
          update({ font: font || null });
          // A font picked in the menu takes the place of an older course's font file.
          if (current.settings.fontFiles?.[language.id]) {
            commit(() => course.setFontFile(language.id, null));
          }
        }}
      />
      {current.settings.fontFiles?.[language.id] && <FontFileField language={language} />}
    </LanguageRow>
  );
}

/** Direction, digits and the language of the player's buttons, as three lists. */
function LanguageChoices({
  direction,
  digits,
  labels,
  onChange,
}: {
  direction: TextDirection;
  digits: string;
  labels: Language;
  onChange(patch: { direction?: TextDirection; digits?: string; labels?: Language }): void;
}) {
  return (
    <>
      <SelectField
        label={t('languages.direction')}
        tip={t('languages.directionHelp')}
        value={direction}
        onChange={(value) => onChange({ direction: value as TextDirection })}
        options={[
          ['ltr', t('direction.ltr')],
          ['rtl', t('direction.rtl')],
        ]}
      />
      <SelectField
        label={t('languages.digits')}
        value={digits}
        onChange={(value) => onChange({ digits: value })}
        options={DIGIT_SYSTEMS.map((system) => [system, DIGIT_EXAMPLES[system] ?? system])}
      />
      <SelectField
        label={t('languages.labels')}
        tip={t('languages.labelsHelp')}
        value={labels}
        onChange={(value) => onChange({ labels: value as Language })}
        options={[
          ['en', t('language.en')],
          ['ar', t('language.ar')],
        ]}
      />
    </>
  );
}

/**
 * Stage AP (ADR 0054) and AQ (ADR 0060): the font a language's text is drawn in: the Noto fonts
 * for its script, Urdu's Nastaliq first, the course's own fonts, this computer's, a font file,
 * or the course font for its layout.
 */
function FontChoice({
  language,
  value,
  onChange,
}: {
  /** An added language, or one being added: its id, tag and direction. */
  language: Pick<AddedLanguage, 'id' | 'tag' | 'direction'>;
  value: string;
  onChange(font: string): void;
}) {
  const id = useId();
  const { current } = useEditor();
  const styles = new Map(notoFontsFor(language.tag).map((font) => [font.family, font.style]));
  const labelOf = (family: string) => {
    const style = styles.get(family);
    return style === 'nastaliq'
      ? t('languages.fontNastaliq', { family })
      : style === 'plain'
        ? t('languages.fontPlain', { family })
        : family;
  };
  return (
    <div className="grid gap-1">
      <WithTip about={t('languages.font')} tip={t('languages.fontHelp')}>
        <label className="text-muted-foreground text-xs" htmlFor={id}>
          {t('languages.font')}
        </label>
      </WithTip>
      <FontMenu
        id={id}
        language={language.id}
        tag={language.tag}
        value={value}
        labelOf={labelOf}
        none={t('languages.courseFont', {
          font: current.settings.fonts[slotFor(language.direction)],
        })}
        onChange={onChange}
      />
    </div>
  );
}

/**
 * An older course's font file for a language (ADR 0053), which its text shows in instead of the
 * font above until it is removed or another font is picked. New fonts come from the menu.
 */
function FontFileField({ language }: { language: AddedLanguage }) {
  const { current, course, commit } = useEditor();
  const file = current.settings.fontFiles?.[language.id];
  if (!file) return null;
  return (
    <div className="col-span-2 grid gap-1">
      <WithTip about={t('languages.fontFile')} tip={t('languages.fontFileHelp')}>
        <span className="text-muted-foreground text-xs">{t('languages.fontFile')}</span>
      </WithTip>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm" data-font-file>
          {current.assets.find((asset) => asset.key === file.asset)?.name ?? file.asset}
        </span>
        <Button
          size="sm"
          variant="ghost"
          aria-label={t('languages.fontFileRemoveNamed', { language: language.name })}
          onClick={() => commit(() => course.setFontFile(language.id, null))}
        >
          <XIcon aria-hidden="true" />
          {t('languages.remove')}
        </Button>
      </div>
    </div>
  );
}

/** What the author is about to add, every field editable. */
interface Draft extends LanguageSuggestion {
  /** The course language it is based on; empty for none. */
  basedOn: LanguageId | '';
  /** The author chose "Based on" themselves, so a change of code leaves it. */
  basedOnChosen: boolean;
  labels: Language;
  /** Stage AP: a font Haoua ships, filled in by its script; empty for the course font. */
  font: string;
}

const EMPTY: Draft = {
  tag: '',
  name: '',
  learnerName: '',
  direction: 'ltr',
  digits: 'latn',
  fileWord: '',
  basedOn: '',
  basedOnChosen: false,
  labels: 'en',
  font: '',
};

/**
 * Adding a language (ADR 0062): pick one from the list, regional ones included, or Custom… to
 * type its name and code. Picking a regional version of a course language fills in "Based on".
 */
function AddLanguage({ taken }: { taken: string[] }) {
  const { current, course, commit, notify, setLanguage } = useEditor();
  const id = useId();
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const suggestions = useMemo(() => commonLanguages(taken), [taken]);
  const shown = suggestions.filter((language) => matchesSearch(language, search));
  // What a language can be based on: the course's languages that aren't based on one themselves.
  const parents: LanguageId[] = [
    ...courseLanguages(current),
    ...addedLanguages(current).map((language) => language.id),
  ];

  const draftFrom = (suggestion: LanguageSuggestion): Draft => ({
    ...EMPTY,
    ...suggestion,
    basedOn: regionalParent(suggestion.tag, parents) ?? '',
    font: defaultFontFor(suggestion.tag) ?? '',
  });
  const pick = (next: Draft) => {
    setDraft(next);
    setProblem(null);
  };
  const change = (patch: Partial<Draft>) => draft && setDraft({ ...draft, ...patch });
  const add = () => {
    if (!draft) return;
    const { tag, name, fileWord, learnerName } = draft;
    try {
      const added = commit(() =>
        draft.basedOn
          ? course.addVariant({ parent: draft.basedOn, tag, name, fileWord, learnerName })
          : addLanguage(course, {
              tag,
              name,
              fileWord,
              learnerName,
              direction: draft.direction,
              digits: draft.digits,
              labels: draft.labels,
              ...(draft.font ? { font: draft.font } : {}),
            }),
      );
      notify(t('languages.added', { name: name.trim() }));
      setDraft(null);
      setSearch('');
      setProblem(null);
      setLanguage(added);
    } catch (error) {
      setProblem(messageOf(error));
    }
  };

  return (
    <section aria-labelledby={`${id}-title`} className="grid gap-3 border-t pt-4" data-add-language>
      <SectionHeading id={`${id}-title`}>{t('languages.add')}</SectionHeading>
      {!draft ? (
        <>
          <div className="relative">
            <SearchIcon
              aria-hidden="true"
              className="pointer-events-none absolute top-2 size-4 text-muted-foreground ltr:left-2 rtl:right-2"
            />
            <input
              type="search"
              value={search}
              aria-label={t('languages.search')}
              placeholder={t('languages.searchPlaceholder')}
              aria-controls={`${id}-list`}
              onChange={(event) => setSearch(event.target.value)}
              className="h-8 w-full rounded-md border bg-background ps-8 pe-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
          </div>
          <ul
            id={`${id}-list`}
            aria-label={t('languages.common')}
            className="grid max-h-48 grid-cols-2 gap-1 overflow-y-auto"
          >
            {shown.map((language) => (
              <li key={language.tag} className="min-w-0">
                <Button
                  size="sm"
                  variant="ghost"
                  className="w-full justify-start"
                  onClick={() => pick(draftFrom(language))}
                >
                  <span className="truncate">{language.name}</span>
                  {language.learnerName && language.learnerName !== language.name && (
                    <span
                      className="truncate text-muted-foreground"
                      lang={language.tag}
                      dir={language.direction}
                    >
                      {language.learnerName}
                    </span>
                  )}
                </Button>
              </li>
            ))}
            <li>
              <Button
                size="sm"
                variant="ghost"
                className="w-full justify-start"
                onClick={() => {
                  const typed = search.trim();
                  pick(
                    /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(typed)
                      ? draftFrom(suggestionFor(typed))
                      : { ...EMPTY, name: typed },
                  );
                }}
              >
                {t('languages.custom')}
              </Button>
            </li>
          </ul>
        </>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <DraftInput
            label={t('languages.name')}
            value={draft.name}
            placeholder={t('languages.namePlaceholder')}
            onChange={(name) => change({ name })}
          />
          <DraftInput
            label={t('languages.code')}
            tip={t('languages.codeHelp')}
            value={draft.tag}
            placeholder={t('languages.codePlaceholder')}
            dir="ltr"
            onChange={(tag) =>
              change({
                tag,
                // "Based on" and the font follow the code until the author chooses them.
                ...(draft.basedOnChosen ? {} : { basedOn: regionalParent(tag, parents) ?? '' }),
                ...(draft.font === (defaultFontFor(draft.tag) ?? '')
                  ? { font: defaultFontFor(tag) ?? '' }
                  : {}),
              })
            }
          />
          <SelectField
            label={t('languages.basedOn')}
            tip={t('languages.basedOnHelp')}
            value={draft.basedOn}
            onChange={(basedOn) => change({ basedOn, basedOnChosen: true })}
            options={[
              ['', t('languages.basedOnNone')],
              ...parents.map((parent): [string, string] => [parent, languageName(current, parent)]),
            ]}
          />
          <DraftInput
            label={t('languages.fileWord')}
            tip={t('languages.fileWordHelp')}
            value={draft.fileWord}
            placeholder={t('languages.fileWordPlaceholder')}
            onChange={(fileWord) => change({ fileWord })}
          />
          <DraftInput
            label={t('languages.learnerName')}
            tip={t('languages.learnerNameHelp')}
            value={draft.learnerName}
            lang={draft.tag || undefined}
            dir={draft.direction}
            onChange={(learnerName) => change({ learnerName })}
          />
          {!draft.basedOn && (
            <>
              <LanguageChoices
                direction={draft.direction}
                digits={draft.digits}
                labels={draft.labels}
                onChange={change}
              />
              <FontChoice
                language={{
                  id: draft.tag ? languageIdOf(draft.tag) : '',
                  tag: draft.tag,
                  direction: draft.direction,
                }}
                value={draft.font}
                onChange={(font) => change({ font })}
              />
            </>
          )}
          <div className="col-span-2 flex gap-2 pt-1">
            <Button size="sm" onClick={add}>
              <PlusIcon aria-hidden="true" />
              {t('languages.add')}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setDraft(null);
                setProblem(null);
              }}
            >
              {t('languages.back')}
            </Button>
          </div>
        </div>
      )}
      {problem && (
        <p role="alert" className="text-destructive text-sm">
          <Message text={problem} />
        </p>
      )}
    </section>
  );
}

/** A field of the new language, kept until Add. */
function DraftInput({
  label,
  tip,
  value,
  placeholder,
  lang,
  dir,
  onChange,
}: {
  label: string;
  tip?: string;
  value: string;
  placeholder?: string;
  lang?: string | undefined;
  dir?: TextDirection;
  onChange(value: string): void;
}) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <WithTip about={label} tip={tip}>
        <label htmlFor={id} className="text-muted-foreground text-xs">
          {label}
        </label>
      </WithTip>
      <input
        id={id}
        value={value}
        placeholder={placeholder}
        lang={lang}
        dir={dir ?? 'auto'}
        onChange={(event) => onChange(event.target.value)}
        className="h-8 min-w-0 rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      />
    </div>
  );
}
