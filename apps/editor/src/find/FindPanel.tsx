import { courseLanguages, type Language } from '@haoua/course-format';
import { type FindMatch, findInCourse, replaceMatches, scriptsOf } from '@haoua/schema';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button } from '../components/ui/button';
import { CheckboxField } from '../components/ui/fields';
import { Message } from '../components/ui/info-tip';
import { editedSlide } from '../editor/edited-slide';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { LANGUAGE_NAMES } from '../translation/gaps';

/** Ctrl+F and Ctrl+H ask the panel to put the caret in its find or replace field. */
export const FIND_EVENT = 'haoua:find';
export type FindFocus = 'find' | 'replace';

type Scope = 'course' | 'slide';
type Languages = 'both' | Language;

/**
 * Find and replace (Phase 5, ADR 0041) in both languages, in a side panel tab: titles, slide
 * and layer text, alt text and answer choices, and the script, which is found but never
 * replaced. Arabic matches ignoring diacritics, tatweel and letter variants unless "Exact
 * Arabic" is on. A result takes you to its slide, object and language; Replace all is one undo
 * step.
 */
export function FindPanel() {
  const editor = useEditor();
  const { course, current, slideId } = editor;
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [scope, setScope] = useState<Scope>('course');
  const [languages, setLanguages] = useState<Languages>('both');
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [exactArabic, setExactArabic] = useState(false);
  const findRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const ids = { find: useId(), replace: useId(), results: useId() };

  useEffect(() => {
    const focus = (event: Event) => {
      const which = (event as CustomEvent<FindFocus>).detail;
      (which === 'replace' ? replaceRef : findRef).current?.focus();
      (which === 'replace' ? replaceRef : findRef).current?.select();
    };
    window.addEventListener(FIND_EVENT, focus);
    return () => window.removeEventListener(FIND_EVENT, focus);
  }, []);

  const shownSlide = editedSlide(current, slideId);
  const matches = useMemo(() => {
    const options = {
      languages:
        languages === 'both' ? courseLanguages(current) : ([languages] as readonly Language[]),
      matchCase,
      wholeWord,
      exactArabic,
      ...(scope === 'slide' && shownSlide ? { slideId: shownSlide.id } : {}),
    };
    return findInCourse(current, query, options, scriptsOf(course, current));
  }, [course, current, query, scope, languages, matchCase, wholeWord, exactArabic, shownSlide]);
  const replaceable = matches.filter((match) => match.replaceable);

  const go = (match: FindMatch) => {
    editor.setLanguage(match.language);
    if (!match.slideId) return;
    editor.selectSlide(match.slideId);
    const slide = current.slides.find((s) => s.id === match.slideId);
    if (match.layerId && match.layerId !== slide?.base.id) editor.selectLayer(match.layerId);
    if (match.objectId) editor.select([match.objectId]);
    if (match.field === 'choice') editor.setSideTab('quiz');
    if (match.field === 'script') editor.setSideTab('script');
  };

  const replace = (list: readonly FindMatch[]) => {
    const count = editor.commit(() => replaceMatches(course, current, list, replacement));
    editor.notify(t('find.replaced', { count }));
  };

  const bilingual = courseLanguages(current).length > 1;
  return (
    <section aria-label={t('find.title')} className="grid gap-3 p-3">
      <div className="grid gap-1">
        <label htmlFor={ids.find} className="text-muted-foreground text-xs">
          {t('find.find')}
        </label>
        <input
          id={ids.find}
          ref={findRef}
          dir="auto"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />
      </div>
      <div className="grid gap-1">
        <label htmlFor={ids.replace} className="text-muted-foreground text-xs">
          {t('find.replaceWith')}
        </label>
        <input
          id={ids.replace}
          ref={replaceRef}
          dir="auto"
          value={replacement}
          onChange={(event) => setReplacement(event.target.value)}
          className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1 text-muted-foreground text-xs">
          {t('find.scope')}
          <select
            value={scope}
            onChange={(event) => setScope(event.target.value as Scope)}
            className="h-8 rounded-md border bg-background px-1 text-foreground text-sm"
          >
            <option value="course">{t('find.wholeCourse')}</option>
            <option value="slide">{t('find.thisSlide')}</option>
          </select>
        </label>
        {bilingual && (
          <label className="grid gap-1 text-muted-foreground text-xs">
            {t('find.languages')}
            <select
              value={languages}
              onChange={(event) => setLanguages(event.target.value as Languages)}
              className="h-8 rounded-md border bg-background px-1 text-foreground text-sm"
            >
              <option value="both">{t('find.bothLanguages')}</option>
              <option value="en">{t(LANGUAGE_NAMES.en)}</option>
              <option value="ar">{t(LANGUAGE_NAMES.ar)}</option>
            </select>
          </label>
        )}
      </div>
      <fieldset className="grid gap-1 text-sm">
        <legend className="sr-only">{t('find.options')}</legend>
        {(
          [
            [matchCase, setMatchCase, 'find.matchCase'],
            [wholeWord, setWholeWord, 'find.wholeWord'],
            [exactArabic, setExactArabic, 'find.exactArabic'],
          ] as const
        ).map(([value, set, key]) => (
          <CheckboxField
            key={key}
            label={t(key)}
            tip={key === 'find.exactArabic' ? t('find.exactArabicHelp') : undefined}
            checked={value}
            onChange={set}
          />
        ))}
      </fieldset>
      <div className="flex items-center gap-2">
        <span role="status" className="text-muted-foreground text-xs">
          {query.trim() === ''
            ? ''
            : t('find.count', { count: matches.length, replaceable: replaceable.length })}
        </span>
        <Button
          size="sm"
          className="ms-auto"
          disabled={replaceable.length === 0}
          onClick={() => replace(replaceable)}
        >
          {t('find.replaceAll')}
        </Button>
      </div>
      <ul id={ids.results} aria-label={t('find.results')} className="grid gap-1">
        {matches.map((match) => (
          <li
            key={`${match.field}-${match.language}-${match.slideId}-${match.objectId ?? match.choiceId ?? match.segmentId}-${match.stretch}-${match.start}`}
            className="rounded-md border p-2 text-xs"
          >
            <button
              type="button"
              onClick={() => go(match)}
              className="grid w-full gap-1 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <span className="text-muted-foreground">{where(match, current.slides)}</span>
              <span dir="auto" lang={match.language}>
                {snippet(match)}
              </span>
            </button>
            {match.replaceable ? (
              <Button
                size="sm"
                variant="outline"
                className="mt-1 h-7"
                onClick={() => replace([match])}
              >
                {t('find.replace')}
              </Button>
            ) : (
              <p className="mt-1 text-muted-foreground">
                <Message text={t('find.scriptOnly')} />
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Where a match is, for people: "Slide 3 · Arabic · Body". */
function where(match: FindMatch, slides: { id: string }[]): string {
  const number = slides.findIndex((slide) => slide.id === match.slideId) + 1;
  const language = t(LANGUAGE_NAMES[match.language]);
  const field = t(`find.field.${match.field}`);
  return number > 0
    ? t('find.where', { slide: number, language, field })
    : t('find.whereCourse', { language, field });
}

/** The match in its words, with a little on each side and the match marked. */
function snippet(match: FindMatch) {
  const before = match.context.slice(Math.max(0, match.start - 30), match.start);
  const after = match.context.slice(match.end, match.end + 30);
  return (
    <>
      {match.start > 30 ? '…' : ''}
      {before}
      <mark className="rounded-sm bg-primary/20 text-foreground">
        {match.context.slice(match.start, match.end)}
      </mark>
      {after}
      {match.end + 30 < match.context.length ? '…' : ''}
    </>
  );
}
