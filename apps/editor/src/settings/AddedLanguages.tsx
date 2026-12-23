import {
  type AddedLanguage,
  addedLanguages,
  DIGIT_SYSTEMS,
  type Language,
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
import { FileTypeIcon, PlusIcon, SearchIcon, Trash2Icon, XIcon } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { Button } from '../components/ui/button';
import { TextField } from '../components/ui/fields';
import { NativeSelect } from '../components/ui/native-select';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import {
  commonLanguages,
  DIGIT_EXAMPLES,
  type LanguageSuggestion,
  matchesSearch,
  suggestionFor,
} from './common-languages';

/** What the author is about to add, every field editable. */
interface Draft extends LanguageSuggestion {
  labels: Language;
  /** Stage AP: a font Haoua ships, filled in by its script; empty for the course font. */
  font: string;
}

const fromSuggestion = (suggestion: LanguageSuggestion): Draft => ({
  ...suggestion,
  labels: 'en',
  font: defaultFontFor(suggestion.tag) ?? '',
});

const EMPTY: Draft = {
  tag: '',
  name: '',
  learnerName: '',
  direction: 'ltr',
  digits: 'latn',
  fileWord: '',
  labels: 'en',
  font: '',
};

/**
 * Added languages (ADR 0053, stage AO), in Course settings › Languages and dialects: each
 * language beyond English and Arabic, with its name, its name for learners, direction, digits,
 * word in audio file names, the language of its player buttons and its font file; and adding
 * one, from a searchable list of common languages or typed in by hand.
 */
export function AddedLanguages({ taken }: { taken: string[] }) {
  const { current } = useEditor();
  const languages = addedLanguages(current);
  return (
    <div className="grid gap-3">
      {languages.length > 0 && (
        <ul aria-label={t('addedLanguage.list')} className="grid gap-3">
          {languages.map((language) => (
            <AddedLanguageRow key={language.id} language={language} />
          ))}
        </ul>
      )}
      <AddLanguage taken={taken} />
    </div>
  );
}

/** One added language, its settings changed in place. */
function AddedLanguageRow({ language }: { language: AddedLanguage }) {
  const { current, course, commit, notify } = useEditor();
  const names = current.settings.languageNames ?? {};
  const update = (patch: Parameters<typeof course.updateLanguage>[1]) => {
    try {
      commit(() => {
        course.updateLanguage(language.id, patch);
        // Nastaliq's taller lines: the language choice title grows to hold them (ADR 0059).
        if ('font' in patch) fitTitlesInEveryLanguage(course);
      });
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), 'problem');
    }
  };
  return (
    <li data-added-language={language.id} className="grid grid-cols-2 gap-2 border-t pt-3">
      <TextField
        label={t('addedLanguage.name')}
        value={language.name}
        onCommit={(name) => update({ name })}
      />
      <div className="grid gap-1">
        <span className="text-muted-foreground text-xs">{t('dialect.codeOf')}</span>
        <span className="text-sm" dir="ltr">
          {language.tag}
        </span>
      </div>
      <TextField
        label={t('dialect.learnerName')}
        value={names[language.id] ?? ''}
        placeholder={language.name}
        lang={language.tag}
        dir={language.direction}
        onCommit={(name) => commit(() => course.setLanguageName(language.id, name || null))}
      />
      <TextField
        label={t('dialect.fileWord')}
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
        tag={language.tag}
        direction={language.direction}
        value={language.font ?? ''}
        onChange={(font) => update({ font: font || null })}
      />
      <FontFileField language={language} />
      <Button
        size="sm"
        variant="outline"
        className="justify-self-start"
        aria-label={t('addedLanguage.removeNamed', { name: language.name })}
        onClick={() => {
          commit(() => removeLanguage(course, language.id));
          notify(t('addedLanguage.removed', { name: language.name }));
        }}
      >
        <Trash2Icon aria-hidden="true" />
        {t('dialect.remove')}
      </Button>
    </li>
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
  const id = useId();
  return (
    <>
      <div className="grid gap-1">
        <label className="text-muted-foreground text-xs" htmlFor={`${id}-direction`}>
          {t('addedLanguage.direction')}
        </label>
        <NativeSelect
          id={`${id}-direction`}
          value={direction}
          onChange={(event) => onChange({ direction: event.target.value as TextDirection })}
        >
          <option value="ltr">{t('addedLanguage.ltr')}</option>
          <option value="rtl">{t('addedLanguage.rtl')}</option>
        </NativeSelect>
      </div>
      <div className="grid gap-1">
        <label className="text-muted-foreground text-xs" htmlFor={`${id}-digits`}>
          {t('addedLanguage.digits')}
        </label>
        <NativeSelect
          id={`${id}-digits`}
          value={digits}
          onChange={(event) => onChange({ digits: event.target.value })}
        >
          {DIGIT_SYSTEMS.map((system) => (
            <option key={system} value={system}>
              {DIGIT_EXAMPLES[system]}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="grid gap-1">
        <label className="text-muted-foreground text-xs" htmlFor={`${id}-labels`}>
          {t('addedLanguage.labels')}
        </label>
        <NativeSelect
          id={`${id}-labels`}
          value={labels}
          onChange={(event) => onChange({ labels: event.target.value as Language })}
        >
          <option value="en">{t('language.en')}</option>
          <option value="ar">{t('language.ar')}</option>
        </NativeSelect>
      </div>
    </>
  );
}

/**
 * Stage AP (ADR 0054): the font Haoua ships that a language's text is drawn in: the Noto fonts
 * for its script, Urdu's Nastaliq first, or the course font for its layout.
 */
function FontChoice({
  tag,
  direction,
  value,
  onChange,
}: {
  tag: string;
  direction: TextDirection;
  value: string;
  onChange(font: string): void;
}) {
  const id = useId();
  const { current } = useEditor();
  const fonts = notoFontsFor(tag);
  const listed = value && !fonts.some((font) => font.family === value);
  return (
    <div className="col-span-2 grid gap-1">
      <label className="text-muted-foreground text-xs" htmlFor={id}>
        {t('addedLanguage.shippedFont')}
      </label>
      <NativeSelect id={id} value={value} onChange={(event) => onChange(event.target.value)}>
        {fonts.map((font) => (
          <option key={font.family} value={font.family}>
            {font.style === 'nastaliq'
              ? t('addedLanguage.fontNastaliq', { family: font.family })
              : font.style === 'plain'
                ? t('addedLanguage.fontPlain', { family: font.family })
                : font.family}
          </option>
        ))}
        {listed && <option value={value}>{value}</option>}
        <option value="">
          {t('addedLanguage.courseFont', { font: current.settings.fonts[slotFor(direction)] })}
        </option>
      </NativeSelect>
    </div>
  );
}

/** The font file a language's text shows in, instead of the font chosen above. */
function FontFileField({ language }: { language: AddedLanguage }) {
  const { current, course, commit, platform, notify } = useEditor();
  const file = current.settings.fontFiles?.[language.id];
  const name = file ? current.assets.find((asset) => asset.key === file.asset)?.name : undefined;
  const choose = async () => {
    const path = await platform.pickFontFile();
    if (!path) return;
    try {
      const imported = await platform.importAsset(path);
      commit(() =>
        course.transact(() => {
          course.registerAsset(imported);
          course.setFontFile(language.id, imported.key);
        }),
      );
      notify(t('addedLanguage.fontChosen', { name: imported.name, language: language.name }));
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), 'problem');
    }
  };
  return (
    <div className="col-span-2 grid gap-1">
      <span className="text-muted-foreground text-xs">{t('addedLanguage.font')}</span>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm" data-font-file>
          {name ?? t('addedLanguage.fontNone')}
        </span>
        <Button size="sm" variant="outline" onClick={() => void choose()}>
          <FileTypeIcon aria-hidden="true" />
          {file ? t('addedLanguage.fontChange') : t('addedLanguage.fontChoose')}
        </Button>
        {file && (
          <Button
            size="sm"
            variant="ghost"
            aria-label={t('addedLanguage.fontRemoveNamed', { language: language.name })}
            onClick={() => commit(() => course.setFontFile(language.id, null))}
          >
            <XIcon aria-hidden="true" />
            {t('addedLanguage.fontRemove')}
          </Button>
        )}
      </div>
      <p className="text-muted-foreground text-xs">{t('addedLanguage.fontHelp')}</p>
    </div>
  );
}

/** Adding a language: pick one from the list, or Other to type it in, then check and add. */
function AddLanguage({ taken }: { taken: string[] }) {
  const { course, commit, notify, setLanguage } = useEditor();
  const id = useId();
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const suggestions = useMemo(() => commonLanguages(taken), [taken]);
  const shown = suggestions.filter((language) => matchesSearch(language, search));

  const pick = (next: Draft) => {
    setDraft(next);
    setProblem(null);
  };
  const add = () => {
    if (!draft) return;
    try {
      const added = commit(() =>
        addLanguage(course, {
          tag: draft.tag,
          name: draft.name,
          direction: draft.direction,
          digits: draft.digits,
          fileWord: draft.fileWord,
          labels: draft.labels,
          learnerName: draft.learnerName,
          ...(draft.font ? { font: draft.font } : {}),
        }),
      );
      notify(t('addedLanguage.added', { name: draft.name.trim() }));
      setDraft(null);
      setSearch('');
      setProblem(null);
      setLanguage(added);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <fieldset className="grid gap-2 border-t pt-3" data-add-language>
      <legend className="pb-1 font-medium text-sm">{t('addedLanguage.add')}</legend>
      {!draft ? (
        <>
          <div className="relative grid gap-1">
            <label className="text-muted-foreground text-xs" htmlFor={`${id}-search`}>
              {t('addedLanguage.search')}
            </label>
            <SearchIcon
              aria-hidden="true"
              className="pointer-events-none absolute bottom-2 size-4 text-muted-foreground ltr:left-2 rtl:right-2"
            />
            <input
              id={`${id}-search`}
              type="search"
              value={search}
              placeholder={t('addedLanguage.searchPlaceholder')}
              aria-controls={`${id}-list`}
              onChange={(event) => setSearch(event.target.value)}
              className="h-8 rounded-md border bg-background ps-8 pe-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
          </div>
          <ul
            id={`${id}-list`}
            aria-label={t('addedLanguage.common')}
            className="grid max-h-48 grid-cols-2 gap-1 overflow-y-auto"
          >
            {shown.map((language) => (
              <li key={language.tag}>
                <Button
                  size="sm"
                  variant="ghost"
                  className="w-full justify-start"
                  onClick={() => pick(fromSuggestion(language))}
                >
                  <span>{language.name}</span>
                  {language.learnerName && language.learnerName !== language.name && (
                    <span
                      className="text-muted-foreground"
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
                onClick={() =>
                  pick(
                    search.trim() && /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(search.trim())
                      ? fromSuggestion(suggestionFor(search.trim()))
                      : { ...EMPTY, name: search.trim() },
                  )
                }
              >
                {t('addedLanguage.other')}
              </Button>
            </li>
          </ul>
        </>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <DraftInput
            label={t('addedLanguage.name')}
            value={draft.name}
            placeholder={t('addedLanguage.namePlaceholder')}
            onChange={(name) => setDraft({ ...draft, name })}
          />
          <DraftInput
            label={t('addedLanguage.code')}
            value={draft.tag}
            placeholder={t('addedLanguage.codePlaceholder')}
            dir="ltr"
            onChange={(tag) =>
              // The font follows the code while it is still the one the code chose.
              setDraft({
                ...draft,
                tag,
                font:
                  draft.font === (defaultFontFor(draft.tag) ?? '')
                    ? (defaultFontFor(tag) ?? '')
                    : draft.font,
              })
            }
          />
          <DraftInput
            label={t('dialect.learnerName')}
            value={draft.learnerName}
            lang={draft.tag || undefined}
            dir={draft.direction}
            onChange={(learnerName) => setDraft({ ...draft, learnerName })}
          />
          <DraftInput
            label={t('dialect.fileWord')}
            value={draft.fileWord}
            placeholder={t('addedLanguage.fileWordPlaceholder')}
            onChange={(fileWord) => setDraft({ ...draft, fileWord })}
          />
          <LanguageChoices
            direction={draft.direction}
            digits={draft.digits}
            labels={draft.labels}
            onChange={(patch) => setDraft({ ...draft, ...patch })}
          />
          <FontChoice
            tag={draft.tag}
            direction={draft.direction}
            value={draft.font}
            onChange={(font) => setDraft({ ...draft, font })}
          />
          <div className="col-span-2 flex gap-2">
            <Button size="sm" onClick={add}>
              <PlusIcon aria-hidden="true" />
              {t('addedLanguage.addButton')}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setDraft(null)}>
              {t('addedLanguage.back')}
            </Button>
          </div>
          <p className="col-span-2 text-muted-foreground text-xs">{t('addedLanguage.addHelp')}</p>
        </div>
      )}
      {problem && (
        <p role="alert" className="text-destructive text-sm">
          {problem}
        </p>
      )}
    </fieldset>
  );
}

/** A field of the new language, kept until Add. */
function DraftInput({
  label,
  value,
  placeholder,
  lang,
  dir,
  onChange,
}: {
  label: string;
  value: string;
  placeholder?: string;
  lang?: string | undefined;
  dir?: TextDirection;
  onChange(value: string): void;
}) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-muted-foreground text-xs">
        {label}
      </label>
      <input
        id={id}
        value={value}
        placeholder={placeholder}
        lang={lang}
        dir={dir ?? 'auto'}
        onChange={(event) => onChange(event.target.value)}
        className="h-8 rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      />
    </div>
  );
}
