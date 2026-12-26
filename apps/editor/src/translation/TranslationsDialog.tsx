import {
  type Course,
  findAll,
  type Inline,
  LANGUAGES,
  type Language,
  type LanguageId,
  ownValue,
  parentLanguage,
  plainText,
  type RichText,
} from '@haoua/course-format';
import {
  applyTranslationImport,
  type FindMatch,
  type FormattingChange,
  findInCourse,
  type ImportPlan,
  planTranslationImport,
  replaceMatches,
  richTextHasContent,
  type TableLanguage,
  type TranslationChange,
  type TranslationRow,
  tableLanguages,
  translationRows,
  translationTable,
} from '@haoua/schema';
import { DownloadIcon, UploadIcon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../components/ui/dialog';
import { Message, SectionHeading } from '../components/ui/info-tip';
import { Input } from '../components/ui/input';
import { useEditor } from '../editor/editor-context';
import { variableLabel } from '../editor/variables';
import { t, tCount } from '../i18n';
import { useSlowBusy } from '../lib/progress';
import { cn } from '../lib/utils';
import { fileName, joinPath } from '../platform/paths';
import { LANGUAGE_NAMES } from './gaps';
import { languageName } from './LanguageToggle';
import { isTarget, onOpenTranslationTable, type TranslationTarget } from './open-at';
import { StageText } from './StageText';
import { describeRow, tableContext } from './table';

type View =
  | { kind: 'table' }
  | { kind: 'review'; plan: ImportPlan; file: string }
  | { kind: 'reapply'; changes: TranslationChange[] };

/**
 * The translation table (ADR 0013): every text learners see, English and Arabic side by side.
 * Titles, alt text and answers are edited here; text on the slide opens on the stage. Export
 * saves it for a translator as Excel; import shows what would change before it does.
 */
export function TranslationsDialog({ hidden = false }: { hidden?: boolean }) {
  const editor = useEditor();
  const { course, current, platform, notify } = editor;
  const [open, setOpen] = useState(false);
  const [missingOnly, setMissingOnly] = useState(false);
  // The row a Fix link asked for (stage AC): scrolled to and focused once the table shows.
  const [target, setTarget] = useState<TranslationTarget | null>(null);
  useEffect(
    () =>
      onOpenTranslationTable((wanted) => {
        setView({ kind: 'table' });
        setMissingOnly(false);
        setTarget(wanted);
        setOpen(true);
      }),
    [],
  );
  const [view, setView] = useState<View>({ kind: 'table' });
  const [busy, setBusy] = useState(false);
  const slow = useSlowBusy(busy);
  const [problem, setProblem] = useState<string | null>(null);
  const rows = useMemo(() => (open ? translationRows(current) : []), [open, current]);
  // Phase 5: find in the table, and replace in the rows it shows.
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const shown = (missingOnly ? rows.filter((row) => missing(row).length > 0) : rows).filter(
    (row) => query.trim() === '' || rowHas(row, query),
  );
  const replaceShown = () => {
    const keys = new Set(shown.map(placeOfRow));
    const matches = findInCourse(current, query, { languages: LANGUAGES }).filter((match) =>
      keys.has(placeOfMatch(match)),
    );
    const count = editor.commit(() => replaceMatches(course, current, matches, replacement));
    notify(t('find.replaced', { count }));
  };
  const targetKey = target ? rows.find((row) => isTarget(row, target))?.key : undefined;
  useEffect(() => {
    if (!open || !targetKey) return;
    const row = document.querySelector<HTMLElement>(`[data-translation-row="${targetKey}"]`);
    row?.scrollIntoView({ block: 'center' });
    const cell = row?.querySelector<HTMLElement>(
      `[data-language="${target?.language ?? 'ar'}"] input, [data-language="${target?.language ?? 'ar'}"] textarea, [data-language="${target?.language ?? 'ar'}"] button`,
    );
    cell?.focus();
  }, [open, targetKey, target]);

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setView({ kind: 'table' });
      setProblem(null);
      setTarget(null);
    }
  };

  const show = (row: TranslationRow, language: LanguageId) => {
    onOpenChange(false);
    if (!row.slideId) return;
    editor.selectSlide(row.slideId);
    const slide = current.slides.find((s) => s.id === row.slideId);
    if (row.layerId && row.layerId !== slide?.base.id) editor.selectLayer(row.layerId);
    if (row.objectId) editor.select([row.objectId]);
    editor.setLanguage(language);
  };

  const run = async (work: () => Promise<void>) => {
    setProblem(null);
    setBusy(true);
    try {
      await work();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const exportTable = () =>
    run(async () => {
      const folder = await platform.projectsFolder().catch(() => '');
      const title = current.title.en || current.title.ar || t('publish.untitled');
      const suggested = joinPath(folder, `${safeName(title)} (${t('translations.sheet')}).xlsx`);
      const path = await platform.pickTranslationExport(suggested);
      if (!path) return;
      const saved = await platform.exportTranslationTable(
        translationTable(rows, tableContext(current, editor.details)),
        path,
      );
      notify(t('translations.exported', { path: saved }));
    });

  const importTable = () =>
    run(async () => {
      const path = await platform.pickTranslationImport();
      if (!path) return;
      const table = await platform.importTranslationTable(path);
      const plan = planTranslationImport(current, table, tableContext(current, editor.details));
      if (plan === 'notExported') {
        setProblem(t('translations.notExported'));
        return;
      }
      setView({ kind: 'review', plan, file: fileName(path) });
    });

  const apply = (plan: ImportPlan) => {
    applyTranslationImport(course, plan.changes);
    notify(tCount('translations.imported', plan.changes.length));
    const reapply = plan.changes.filter((change) => change.loosesFontOrSize);
    if (reapply.length > 0) setView({ kind: 'reapply', changes: reapply });
    else onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost" title={t('translations.hint')} hidden={hidden}>
          {t('translations.open')}
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-6xl">
        {view.kind === 'table' && (
          <>
            <DialogHeader>
              <DialogTitle tip={t('translations.descriptionHelp')}>
                {t('translations.title')}
              </DialogTitle>
            </DialogHeader>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={missingOnly}
                  onChange={(event) => setMissingOnly(event.target.checked)}
                />
                {t('translations.missingOnly')}
              </label>
              <Input
                aria-label={t('translations.find')}
                placeholder={t('translations.find')}
                dir="auto"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="h-8 w-48"
              />
              <Input
                aria-label={t('translations.replaceWith')}
                placeholder={t('translations.replaceWith')}
                dir="auto"
                value={replacement}
                onChange={(event) => setReplacement(event.target.value)}
                className="h-8 w-40"
              />
              <Button
                size="sm"
                variant="outline"
                disabled={query.trim() === '' || shown.length === 0}
                onClick={replaceShown}
              >
                {t('translations.replaceShown')}
              </Button>
              <span className="text-muted-foreground text-xs" role="status">
                {slow
                  ? t('translations.working')
                  : t('translations.count', { shown: shown.length, total: rows.length })}
              </span>
              <div className="ms-auto flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void exportTable()}
                >
                  <DownloadIcon aria-hidden="true" />
                  {t('translations.export')}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void importTable()}
                >
                  <UploadIcon aria-hidden="true" />
                  {t('translations.import')}
                </Button>
              </div>
            </div>
            {problem && (
              <p role="alert" className="rounded-md bg-destructive/10 p-2 text-sm">
                <Message text={problem} />
              </p>
            )}
            <div className="min-h-0 flex-1 overflow-y-auto rounded-md border">
              {shown.length === 0 ? (
                <p className="p-4 text-muted-foreground text-sm">
                  {rows.length === 0
                    ? t('translations.empty')
                    : query.trim() !== ''
                      ? t('translations.noneFound')
                      : t('translations.noneMissing')}
                </p>
              ) : (
                <table className="w-full table-fixed border-collapse text-sm">
                  <thead className="sticky top-0 bg-muted text-start">
                    <tr>
                      <th scope="col" className="w-48 p-2 text-start font-medium">
                        {t('translations.where')}
                      </th>
                      {LANGUAGES.map((language) => (
                        <th key={language} scope="col" className="p-2 text-start font-medium">
                          {t(LANGUAGE_NAMES[language])}
                        </th>
                      ))}
                      {/* Dialects and added languages (ADR 0053): a column each. */}
                      {tableLanguages(current).map((variant) => (
                        <th key={variant.id} scope="col" className="p-2 text-start font-medium">
                          {variant.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((row) => (
                      <TableRow
                        key={row.key}
                        row={row}
                        variants={tableLanguages(current)}
                        onShow={show}
                        focused={row.key === targetKey}
                      />
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}

        {view.kind === 'review' && (
          <Review
            plan={view.plan}
            file={view.file}
            onBack={() => setView({ kind: 'table' })}
            onApply={() => apply(view.plan)}
          />
        )}

        {view.kind === 'reapply' && (
          <>
            <DialogHeader>
              <DialogTitle>{t('translations.title')}</DialogTitle>
              <DialogDescription>
                <Message text={t('translations.reapply')} />
              </DialogDescription>
            </DialogHeader>
            <ul className="grid gap-1 overflow-y-auto">
              {view.changes.map((change) => (
                <li
                  key={`${change.row.key}-${change.language}`}
                  className="flex items-center gap-2 rounded-md border px-2 py-1.5 text-sm"
                >
                  <span className="min-w-0 flex-1">
                    {whereIn(change.row, change.language, current)}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7"
                    onClick={() => show(change.row, change.language)}
                  >
                    {t('translations.show')}
                  </Button>
                </li>
              ))}
            </ul>
            <DialogFooter>
              <Button onClick={() => onOpenChange(false)}>{t('translations.done')}</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The languages a row lacks while the other has something. */
function missing(row: TranslationRow): Language[] {
  const has = (language: Language) =>
    row.rich ? richTextHasContent(row.value[language]) : row.value[language].trim() !== '';
  return LANGUAGES.filter((language) => !has(language) && LANGUAGES.some(has));
}

function TableRow({
  row,
  variants,
  onShow,
  focused = false,
}: {
  row: TranslationRow;
  variants: readonly TableLanguage[];
  onShow(row: TranslationRow, language: LanguageId): void;
  focused?: boolean;
}) {
  const where = describeRow(row);
  const lacking = missing(row);
  return (
    <tr
      className={focused ? 'border-t bg-accent/40 align-top' : 'border-t align-top'}
      data-translation-row={row.key}
      data-focused={focused || undefined}
    >
      <th scope="row" className="p-2 text-start font-normal text-muted-foreground">
        {where}
      </th>
      {LANGUAGES.map((language) => (
        <td
          key={language}
          data-language={language}
          className={lacking.includes(language) ? 'bg-warning/10 p-1.5' : 'p-1.5'}
          data-missing={lacking.includes(language) || undefined}
        >
          {row.rich ? (
            <button
              type="button"
              className="w-full rounded-md px-1.5 py-1 text-start hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
              onClick={() => onShow(row, language)}
            >
              <RichPreview rich={row.value[language]} language={language} />
              {/* After the text it shows (WCAG 2.5.3), what the button does. */}
              <span className="sr-only">
                {`: ${t('translations.editOnSlide', { language: t(LANGUAGE_NAMES[language]) })}: ${where}`}
              </span>
            </button>
          ) : (
            <PlainCell row={row} language={language} label={where} />
          )}
          {lacking.includes(language) && (
            <span className="ms-1.5 text-warning text-xs">{t('translations.missing')}</span>
          )}
        </td>
      ))}
      {/* Dialects (ADR 0053): its own words, or its language's in grey until it has some. An
          added language: its own words only, marked missing until it has them; on a button that
          chooses a language, that language's name in grey (ADR 0057); a slide's title named by
          its line in every language, that line in grey (ADR 0059). */}
      {variants.map((variant) => {
        const own = ownValue<RichText | string>(row.value, variant.id);
        const follows = variant.follows ?? (row.rich ? row.chooses : undefined) ?? null;
        // A slide named by its title in every language (ADR 0059): an added language's line.
        const line = variant.follows === null && !row.rich ? row.lines?.[variant.id] : undefined;
        const followed =
          line !== undefined
            ? line
            : follows === null
              ? undefined
              : (ownValue<RichText | string>(row.value, follows) ?? undefined);
        const empty = (value: RichText | string | undefined) =>
          value === undefined || (row.rich ? !richTextHasContent(value as RichText) : value === '');
        // A dialect never lacks words: it has its language's.
        const lacks =
          variant.follows === null && empty(own) && empty(followed) && row.lines === undefined;
        // An added language's empty cell on a language button: the name it shows, in grey.
        const named = variant.follows === null && empty(own) && !empty(followed);
        const grey = own === undefined || named;
        return (
          <td
            key={variant.id}
            data-language={variant.id}
            className={lacks ? 'bg-warning/10 p-1.5' : 'p-1.5'}
            data-missing={lacks || undefined}
          >
            {row.rich ? (
              <button
                type="button"
                data-own={!grey || undefined}
                className={cn(
                  'w-full rounded-md px-1.5 py-1 text-start hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring',
                  grey && 'text-muted-foreground',
                )}
                onClick={() => onShow(row, variant.id)}
              >
                <RichPreview
                  rich={
                    ((named ? followed : own) as RichText | undefined) ??
                    (followed as RichText | undefined) ??
                    []
                  }
                  language={variant.slot}
                  grey={grey}
                />
                <span className="sr-only">
                  {`: ${t('translations.editOnSlide', { language: variant.name })}: ${where}`}
                </span>
              </button>
            ) : (
              <PlainCell
                row={row}
                language={variant.id}
                own
                {...(followed === undefined ? {} : { followed: followed as string })}
                direction={variant.slot}
                name={variant.name}
                label={where}
              />
            )}
            {lacks && (
              <span className="ms-1.5 text-warning text-xs">{t('translations.missing')}</span>
            )}
          </td>
        );
      })}
    </tr>
  );
}

/** A title, alt text or answer, saved when the author leaves the field or presses Enter. */
function PlainCell({
  row,
  language,
  own = false,
  followed,
  direction = language === 'ar' ? 'ar' : 'en',
  name,
  label,
}: {
  row: TranslationRow & { rich: false };
  language: LanguageId;
  /** A dialect's or an added language's column: only its own words. */
  own?: boolean;
  /** For a dialect's column: its language's words, in grey while it has none. */
  followed?: string;
  /** The layout it reads in. */
  direction?: Language;
  name?: string;
  label: string;
}) {
  const { course } = useEditor();
  const value = own
    ? (ownValue<string>(row.value, language) ?? '')
    : row.value[language as Language];
  const [draft, setDraft] = useState(value);
  const [last, setLast] = useState(value);
  if (value !== last) {
    setLast(value);
    setDraft(value);
  }
  const commit = () => {
    if (draft === value) return;
    const { slideId, layerId, objectId, choiceId } = row;
    if (row.field === 'courseTitle') course.setCourseTitle(language, draft);
    else if (row.field === 'slideTitle' && slideId) course.setSlideTitle(slideId, language, draft);
    else if (row.field === 'choice' && slideId && choiceId) {
      course.setChoiceText(slideId, choiceId, language, draft);
    } else if (row.field === 'altText' && slideId && layerId && objectId) {
      course.setAltText({ slideId, layerId, objectId }, language, draft);
    }
  };
  return (
    <Input
      dir={direction === 'ar' ? 'rtl' : 'ltr'}
      lang={own ? language : direction}
      className="h-8"
      placeholder={followed}
      aria-label={t('translations.fieldIn', {
        where: label,
        language: name ?? t(LANGUAGE_NAMES[direction]),
      })}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') commit();
        else if (event.key === 'Escape') setDraft(value);
      }}
    />
  );
}

/** Rich text as it reads, with its bold, italic, underline and colour; variables by name. */
function RichPreview({
  rich,
  language,
  grey = false,
}: {
  rich: RichText;
  language: Language;
  /** A dialect's cell showing its language's words, in grey. */
  grey?: boolean;
}) {
  const { current, details } = useEditor();
  const lines: Inline[][] = [];
  const walk = (blocks: RichText) => {
    for (const block of blocks) {
      if (block.type === 'paragraph') lines.push(block.content);
      else for (const item of block.items) walk(item);
    }
  };
  walk(rich);
  return (
    <span
      lang={language}
      dir={language === 'ar' ? 'rtl' : 'ltr'}
      className={grey ? 'grid opacity-60' : 'grid'}
    >
      {lines.map((inlines, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: lines have no identity of their own
        <span key={index} className="min-h-5">
          {inlines.map((inline, at) =>
            inline.type === 'text' ? (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: runs have no identity of their own
                key={at}
                style={{
                  fontWeight: inline.marks?.bold ? 700 : undefined,
                  fontStyle: inline.marks?.italic ? 'italic' : undefined,
                  textDecoration: inline.marks?.underline ? 'underline' : undefined,
                  color: inline.marks?.color,
                }}
              >
                {inline.text}
              </span>
            ) : inline.type === 'variable' ? (
              <bdi
                // biome-ignore lint/suspicious/noArrayIndexKey: runs have no identity of their own
                key={at}
                className="rounded bg-violet-100 px-1 text-violet-800 dark:bg-violet-950 dark:text-violet-200"
              >
                {`{${variableLabel(current, inline.variableId, details)}}`}
              </bdi>
            ) : null,
          )}
        </span>
      ))}
    </span>
  );
}

function Review({
  plan,
  file,
  onBack,
  onApply,
}: {
  plan: ImportPlan;
  file: string;
  onBack(): void;
  onApply(): void;
}) {
  const { current } = useEditor();
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('translations.review')}</DialogTitle>
        <DialogDescription>{t('translations.reviewDescription', { file })}</DialogDescription>
      </DialogHeader>
      <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto">
        <section aria-label={t('translations.changes', { count: plan.changes.length })}>
          <h3 className="mb-1.5 font-semibold text-sm">
            {t('translations.changes', { count: plan.changes.length })}
          </h3>
          {plan.changes.length === 0 ? (
            <p className="text-muted-foreground text-sm">{t('translations.nothing')}</p>
          ) : (
            <table className="w-full table-fixed border-collapse text-sm">
              <thead className="text-start">
                <tr>
                  <th scope="col" className="w-56 p-1.5 text-start font-medium">
                    {t('translations.where')}
                  </th>
                  <th scope="col" className="p-1.5 text-start font-medium">
                    {t('translations.before')}
                  </th>
                  <th scope="col" className="p-1.5 text-start font-medium">
                    {t('translations.after')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {plan.changes.map((change) => (
                  <tr key={`${change.row.key}-${change.language}`} className="border-t align-top">
                    <th scope="row" className="p-1.5 text-start font-normal text-muted-foreground">
                      {whereIn(change.row, change.language, current)}
                    </th>
                    <td className="whitespace-pre-wrap p-1.5" dir="auto" lang={change.language}>
                      <ChangedText change={change} side="before" />
                    </td>
                    <td className="whitespace-pre-wrap p-1.5" dir="auto" lang={change.language}>
                      <ChangedText change={change} side="after" />
                      {change.formatting.length > 0 && (
                        <p className="mt-1 font-medium text-primary text-xs" data-formatting>
                          {t(
                            change.textChanged
                              ? 'translations.textAndFormatting'
                              : 'translations.formattingOnly',
                            { what: describeFormatting(change.formatting) },
                          )}
                        </p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        {plan.conflicts.length > 0 && (
          <LeftOut
            heading={t('translations.conflicts', { count: plan.conflicts.length })}
            help={t('translations.conflictsHelp')}
            items={plan.conflicts.map((c) => whereIn(c.row, c.language, current))}
          />
        )}
        {plan.dialectCells.length > 0 && (
          <LeftOut
            heading={t('translations.dialectCells', { count: plan.dialectCells.length })}
            help={t('translations.dialectCellsHelp')}
            items={plan.dialectCells.map((c) => whereIn(c.row, c.language, current))}
          />
        )}
        {plan.variableMismatches.length > 0 && (
          <LeftOut
            heading={t('translations.mismatches', { count: plan.variableMismatches.length })}
            help={t('translations.mismatchesHelp')}
            items={plan.variableMismatches.map(describeRow)}
          />
        )}
        {plan.gone.length > 0 && (
          <p className="text-muted-foreground text-sm">
            {t('translations.gone', { count: plan.gone.length })}
          </p>
        )}
      </div>
      <DialogFooter>
        <Button variant="ghost" onClick={onBack}>
          {t('translations.back')}
        </Button>
        <Button disabled={plan.changes.length === 0} onClick={onApply}>
          {tCount('translations.apply', plan.changes.length)}
        </Button>
      </DialogFooter>
    </>
  );
}

function LeftOut({ heading, help, items }: { heading: string; help: string; items: string[] }) {
  return (
    <section aria-label={heading}>
      <SectionHeading tip={help} className="mb-1.5">
        {heading}
      </SectionHeading>
      <ul className="grid gap-1">
        {items.map((item) => (
          <li key={item} className="rounded-md border px-2 py-1 text-sm">
            {item}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A file name Windows accepts. */
function safeName(title: string): string {
  return title.replace(/[\\/:*?"<>|]/g, '-').trim() || 'Course';
}

/** "Slide 2 · Body · Arabic". */
function whereIn(row: TranslationRow, language: LanguageId, course: Course): string {
  return t('translations.whereIn', {
    where: describeRow(row),
    language: languageName(course, language),
  });
}

/** One side of a change in the import summary: rich text as the stage draws it. */
function ChangedText({ change, side }: { change: TranslationChange; side: 'before' | 'after' }) {
  const { current } = useEditor();
  const plain = side === 'before' ? change.before : change.after;
  // A dialect's side without words of its own uses its language's (before 0.8.8).
  const empty = change.parent
    ? t('translations.usesParent', { language: languageName(current, change.parent) })
    : t('translations.emptyText');
  if (!change.row.rich) return <>{plain || empty}</>;
  const rich =
    side === 'before'
      ? (ownValue<RichText>(change.row.value, change.language) ?? [])
      : (change.value as RichText);
  if (!richTextHasContent(rich)) return <>{empty}</>;
  return <StageText rich={rich} language={parentLanguage(current, change.language)} />;
}

const FORMATTING_WORDS = {
  bold: { added: 'translations.boldAdded', removed: 'translations.boldRemoved' },
  italic: { added: 'translations.italicAdded', removed: 'translations.italicRemoved' },
  underline: { added: 'translations.underlineAdded', removed: 'translations.underlineRemoved' },
} as const;

/** "bold added, colour changed". */
function describeFormatting(changes: FormattingChange[]): string {
  return changes
    .map((change) =>
      change.mark === 'color'
        ? t('translations.colourChanged')
        : t(FORMATTING_WORDS[change.mark][change.change]),
    )
    .join(', ');
}

/** A row whose text, in either language, has `query` in it, matched as Find matches. */
function rowHas(row: TranslationRow, query: string): boolean {
  return LANGUAGES.some((language) => {
    const text = row.rich ? plainText(row.value[language]) : row.value[language];
    return findAll(query, text).length > 0;
  });
}

/** Where a row's text is, as a key a find match can be compared with. */
function placeOfRow(row: TranslationRow): string {
  return [row.field, row.slideId, row.layerId, row.objectId, row.choiceId, row.cellId].join('|');
}

function placeOfMatch(match: FindMatch): string {
  return [
    match.field,
    match.slideId,
    match.layerId,
    match.objectId,
    match.choiceId,
    match.cellId,
  ].join('|');
}
