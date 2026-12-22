import {
  addedLanguages,
  allLanguageIds,
  courseLanguages,
  courseVariants,
  type Language,
  type LanguageId,
} from '@haoua/course-format';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '../components/ui/button';
import { TextField } from '../components/ui/fields';
import { NativeSelect } from '../components/ui/native-select';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { LANGUAGE_NAMES } from '../translation/gaps';
import { languageName } from '../translation/LanguageToggle';
import { AddedLanguages } from './AddedLanguages';

/** The names learners see and the audio file words a language has unless the author sets one. */
const BUILT_IN_NAME: Record<Language, string> = { en: 'English', ar: 'العربية' };
const BUILT_IN_WORD: Record<Language, string> = { en: 'ENG', ar: 'ARB' };

/**
 * Languages and dialects (ADR 0053), in Course settings › General: each language's name for
 * learners and its word in audio file names; the added languages, each with its own words and
 * recordings (stage AO); and the course's dialects, each a variant of a course language with its
 * own code, name, name for learners and file word.
 */
export function DialectSettings() {
  const { current, course, commit, notify, setLanguage } = useEditor();
  const names = current.settings.languageNames ?? {};
  const words = current.settings.fileWords ?? {};
  const variants = courseVariants(current);
  const languages = courseLanguages(current);
  // A dialect can be of any course language, an added one too.
  const parents: LanguageId[] = [
    ...languages,
    ...addedLanguages(current).map((language) => language.id),
  ];
  const headingId = useId();
  const [draft, setDraft] = useState<{
    parent: LanguageId;
    name: string;
    tag: string;
    learnerName: string;
    fileWord: string;
  }>({
    parent: (languages.includes('ar') ? 'ar' : languages[0]) as Language,
    name: '',
    tag: '',
    learnerName: '',
    fileWord: '',
  });
  const [problem, setProblem] = useState<string | null>(null);

  const add = () => {
    try {
      const id = commit(() => course.addVariant(draft));
      notify(t('dialect.added', { name: draft.name.trim() }));
      setDraft({ ...draft, name: '', tag: '', learnerName: '', fileWord: '' });
      setProblem(null);
      setLanguage(id);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <section aria-labelledby={headingId} className="grid gap-3 rounded-md border p-3">
      <h3 id={headingId} className="font-medium text-sm">
        {t('dialect.title')}
      </h3>
      <p className="text-muted-foreground text-xs">{t('dialect.help')}</p>
      {languages.map((language) => (
        <div key={language} className="grid grid-cols-2 gap-2">
          <TextField
            label={t('dialect.learnerNameOf', { language: t(LANGUAGE_NAMES[language]) })}
            value={names[language] ?? ''}
            placeholder={BUILT_IN_NAME[language]}
            lang={language}
            onCommit={(name) => commit(() => course.setLanguageName(language, name || null))}
          />
          <TextField
            label={t('dialect.fileWordOf', { language: t(LANGUAGE_NAMES[language]) })}
            value={words[language] ?? ''}
            placeholder={BUILT_IN_WORD[language]}
            onCommit={(word) => commit(() => course.setFileWord(language, word || null))}
          />
        </div>
      ))}
      <AddedLanguages taken={allLanguageIds(current)} />
      {variants.length > 0 && (
        <ul aria-label={t('dialect.list')} className="grid gap-3">
          {variants.map((variant) => (
            <li
              key={variant.id}
              data-dialect={variant.id}
              className="grid grid-cols-2 gap-2 border-t pt-3"
            >
              <TextField
                label={t('dialect.name')}
                value={variant.name}
                onCommit={(name) => {
                  try {
                    commit(() => course.updateVariant(variant.id, { name }));
                  } catch (error) {
                    notify(error instanceof Error ? error.message : String(error), 'problem');
                  }
                }}
              />
              <div className="grid gap-1">
                <span className="text-muted-foreground text-xs">{t('dialect.codeOf')}</span>
                <span className="text-sm" dir="ltr">
                  {t('dialect.codeAndParent', {
                    tag: variant.tag,
                    language: languageName(current, variant.parent),
                  })}
                </span>
              </div>
              <TextField
                label={t('dialect.learnerName')}
                value={names[variant.id] ?? ''}
                placeholder={variant.name}
                lang={variant.parent}
                onCommit={(name) => commit(() => course.setLanguageName(variant.id, name || null))}
              />
              <TextField
                label={t('dialect.fileWord')}
                value={variant.fileWord}
                onCommit={(fileWord) => {
                  try {
                    commit(() => course.updateVariant(variant.id, { fileWord }));
                  } catch (error) {
                    notify(error instanceof Error ? error.message : String(error), 'problem');
                  }
                }}
              />
              <Button
                size="sm"
                variant="outline"
                className="justify-self-start"
                aria-label={t('dialect.removeNamed', { name: variant.name })}
                onClick={() => {
                  commit(() => course.removeVariant(variant.id));
                  notify(t('dialect.removed', { name: variant.name }));
                }}
              >
                <Trash2Icon aria-hidden="true" />
                {t('dialect.remove')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <fieldset className="grid grid-cols-2 gap-2 border-t pt-3">
        <legend className="col-span-2 pb-1 font-medium text-sm">{t('dialect.add')}</legend>
        <div className="grid gap-1">
          <label className="text-muted-foreground text-xs" htmlFor={`${headingId}-parent`}>
            {t('dialect.parent')}
          </label>
          <NativeSelect
            id={`${headingId}-parent`}
            value={draft.parent}
            onChange={(event) => setDraft({ ...draft, parent: event.target.value })}
          >
            {parents.map((language) => (
              <option key={language} value={language}>
                {languageName(current, language)}
              </option>
            ))}
          </NativeSelect>
        </div>
        <DraftField
          label={t('dialect.name')}
          value={draft.name}
          placeholder={t('dialect.namePlaceholder')}
          onChange={(name) => setDraft({ ...draft, name })}
        />
        <DraftField
          label={t('dialect.code')}
          value={draft.tag}
          placeholder={`${draft.parent}-AE`}
          onChange={(tag) => setDraft({ ...draft, tag })}
        />
        <DraftField
          label={t('dialect.fileWord')}
          value={draft.fileWord}
          placeholder={t('dialect.fileWordPlaceholder')}
          onChange={(fileWord) => setDraft({ ...draft, fileWord })}
        />
        <DraftField
          label={t('dialect.learnerName')}
          value={draft.learnerName}
          lang={draft.parent}
          onChange={(learnerName) => setDraft({ ...draft, learnerName })}
        />
        <Button size="sm" className="self-end justify-self-start" onClick={add}>
          <PlusIcon aria-hidden="true" />
          {t('dialect.addButton')}
        </Button>
        {problem && (
          <p role="alert" className="col-span-2 text-destructive text-sm">
            {problem}
          </p>
        )}
      </fieldset>
    </section>
  );
}

/** A field of the new dialect, kept until Add. */
function DraftField({
  label,
  value,
  placeholder,
  lang,
  onChange,
}: {
  label: string;
  value: string;
  placeholder?: string;
  lang?: string;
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
        dir={lang === 'ar' ? 'rtl' : lang ? 'ltr' : 'auto'}
        onChange={(event) => onChange(event.target.value)}
        className="h-8 rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      />
    </div>
  );
}
