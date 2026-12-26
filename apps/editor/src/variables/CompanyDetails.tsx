import { LANGUAGES, type Language } from '@haoua/course-format';
import { convertPlaceholders, type Detail, LOCAL_ORIGIN } from '@haoua/schema';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { Button } from '../components/ui/button';
import { InfoTip, Message } from '../components/ui/info-tip';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { LANGUAGE_NAMES } from '../translation/gaps';

const FIELD =
  'h-8 w-full rounded-md border border-input bg-background px-2 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive';

/**
 * Company details (stage J2, ADR 0015): the client's name, policy names, the IT support
 * email, in English and Arabic. Text refers to them like variables; titles and answers write
 * `{Name}`. A client profile fills them; here they are added and changed by hand. Adding or
 * renaming one turns `{Name}` already typed in the course's text into references to it.
 */
export function CompanyDetails() {
  const { course, details, commit, doc } = useDetailsEditor();
  const [focusId, setFocusId] = useState<string | null>(null);

  const add = () => {
    const names = new Set(details.map((detail) => detail.name));
    let number = details.length + 1;
    while (names.has(`Detail${number}`)) number++;
    const id = commit(() => course.addDetail(`Detail${number}`));
    setFocusId(id);
  };

  return (
    <section className="grid gap-3">
      {details.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          <Message text={t('details.empty')} />
        </p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-muted-foreground text-xs">
              <th className="pb-1 text-start font-medium">{t('details.name')}</th>
              {LANGUAGES.map((language) => (
                <th key={language} className="pb-1 text-start font-medium">
                  {t(LANGUAGE_NAMES[language])}
                </th>
              ))}
              <th>
                <span className="sr-only">{t('variables.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {details.map((detail) => (
              <DetailRow
                key={detail.id}
                detail={detail}
                autoFocus={focusId === detail.id}
                onRenamed={() => convertPlaceholders(doc, LOCAL_ORIGIN)}
              />
            ))}
          </tbody>
        </table>
      )}
      <div className="flex items-center gap-1">
        <Button size="sm" variant="outline" onClick={add}>
          <PlusIcon aria-hidden="true" />
          {t('details.add')}
        </Button>
        <InfoTip about={t('details.tab')} text={t('details.help')} />
      </div>
    </section>
  );
}

function useDetailsEditor() {
  const editor = useEditor();
  return { ...editor, doc: editor.course.doc };
}

function DetailRow({
  detail,
  autoFocus,
  onRenamed,
}: {
  detail: Detail;
  autoFocus: boolean;
  onRenamed(): void;
}) {
  const { course, commit } = useEditor();
  const [name, setName] = useState(detail.name);
  const [problem, setProblem] = useState<string | null>(null);
  const errorId = useId();
  useEffect(() => setName(detail.name), [detail.name]);

  const rename = () => {
    if (name === detail.name) return;
    try {
      commit(() => {
        course.renameDetail(detail.id, name.trim());
        onRenamed();
      });
      setProblem(null);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  };

  const setValue = (language: Language, text: string) => {
    if (text !== detail.value[language])
      commit(() => course.setDetailValue(detail.id, language, text));
  };

  return (
    <tr className="align-top">
      <td className="py-1 pe-2">
        <input
          // biome-ignore lint/a11y/noAutofocus: a just-added detail is named straight away
          autoFocus={autoFocus}
          aria-label={t('details.nameOf', { name: detail.name })}
          aria-invalid={!!problem}
          aria-describedby={problem ? errorId : undefined}
          dir="ltr"
          value={name}
          onChange={(event) => setName(event.target.value)}
          onBlur={rename}
          onKeyDown={(event) => {
            if (event.key === 'Enter') rename();
            if (event.key === 'Escape') {
              setName(detail.name);
              setProblem(null);
            }
          }}
          className={FIELD}
        />
        {problem && (
          <p id={errorId} role="alert" className="mt-1 text-destructive text-xs">
            <Message text={problem} />
          </p>
        )}
      </td>
      {LANGUAGES.map((language) => (
        <td key={language} className="py-1 pe-2">
          <input
            key={detail.value[language]}
            aria-label={t('details.valueOf', {
              name: detail.name,
              language: t(LANGUAGE_NAMES[language]),
            })}
            lang={language}
            dir={language === 'ar' ? 'rtl' : 'ltr'}
            defaultValue={detail.value[language]}
            onBlur={(event) => setValue(language, event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
            }}
            className={FIELD}
          />
        </td>
      ))}
      <td className="py-1">
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={t('details.delete', { name: detail.name })}
          onClick={() => commit(() => course.removeDetail(detail.id))}
        >
          <Trash2Icon aria-hidden="true" />
        </Button>
      </td>
    </tr>
  );
}
