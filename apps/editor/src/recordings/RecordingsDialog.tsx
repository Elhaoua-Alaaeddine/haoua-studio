import { allLanguageIds, isBaseLanguage, type LanguageId } from '@haoua/course-format';
import {
  type AudioRow,
  oneLanguageSlides,
  orderRows,
  planAudioImport,
  segmentsWithoutAudio,
} from '@haoua/schema';
import { Undo2Icon, XIcon } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { CheckboxField } from '../components/ui/fields';
import { Message } from '../components/ui/info-tip';
import { NativeSelect } from '../components/ui/native-select';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { MediaProgress } from '../media/MediaProgress';
import { languageName } from '../translation/LanguageToggle';
import { type AudioImportResult, importAudio, NAMING } from './recordings';

type Step =
  | { kind: 'choosing' }
  | { kind: 'problem'; message: string }
  | { kind: 'review'; planned: AudioRow[]; rows: AudioRow[] }
  | { kind: 'working' }
  | { kind: 'report'; result: AudioImportResult };

/** What a row will do when the author clicks Place. */
export function rowAction(row: AudioRow): 'place' | 'replace' | 'unchanged' | 'removed' | 'assign' {
  if (row.removed || row.forScenarioVideo) return 'removed';
  if (!row.slideId || !row.language) return 'assign';
  if (row.existing) return row.existing.changed ? 'replace' : 'unchanged';
  return 'place';
}

/** Files removed from the import, or brought back, since the table opened. */
const removalsChanged = (planned: readonly AudioRow[], rows: readonly AudioRow[]) =>
  rows.some(
    (row) => !!row.removed !== !!planned.find((before) => before.path === row.path)?.removed,
  );

/**
 * "Import audio…" (stage AF, ADR 0046): the audio we already have, recorded from the reviewed
 * script before Haoua saw it and named loosely. A review table first: each file's slide,
 * language and order on the slide, as its name says, all editable; files it couldn't match, to
 * assign; slides with audio in only one language. Any file can be removed from the import, and
 * is remembered as removed; files for a scenario video aren't offered (Session 3). Nothing
 * changes until Place. Importing a folder again replaces only the files that changed.
 */
export function RecordingsDialog({ onClose }: { onClose(): void }) {
  const { platform, course, current, commit, selectSlide, project, notify } = useEditor();
  const [step, setStep] = useState<Step>({ kind: 'choosing' });
  const [timeText, setTimeText] = useState(true);
  const [showRemoved, setShowRemoved] = useState(false);
  const started = useRef(false);

  // The folder first; cancelling closes the dialog.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      const folder = await platform.pickRecordingsFolder(project.info.root);
      if (!folder) {
        onClose();
        return;
      }
      try {
        const files = await platform.listRecordings(folder, NAMING.extensions);
        const planned = planAudioImport(course, files);
        setStep({ kind: 'review', planned, rows: planned });
      } catch (error) {
        setStep({
          kind: 'problem',
          message: error instanceof Error ? error.message : String(error),
        });
      }
    })();
  }, [platform, course, project.info.root, onClose]);

  const slideName = (slideId: string) => {
    const index = current.slides.findIndex((slide) => slide.id === slideId);
    const slide = current.slides[index];
    const heading = course.scriptHeading(slideId);
    const title = slide?.title.en || slide?.title.ar || t('slides.untitled');
    return heading
      ? t('audio.slideWithHeading', { n: index + 1, title, heading })
      : t('audio.slide', { n: index + 1, title });
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: recomputed when the course changes
  const missing = useMemo(() => segmentsWithoutAudio(course), [course, current]);

  const change = (path: string, patch: Partial<AudioRow>) =>
    setStep((now) => {
      if (now.kind !== 'review') return now;
      const rows = now.rows.map((row) => {
        if (row.path !== path) return row;
        const next = { ...row, ...patch };
        // Another slide: it plays on that slide itself until the author picks one of its layers.
        if (patch.slideId !== undefined && patch.layerId === undefined) next.layerId = null;
        // A file moved to another slide, layer or language is a new one there.
        const moved =
          patch.slideId !== undefined ||
          patch.language !== undefined ||
          patch.layerId !== undefined;
        if (moved) {
          const { existing: _existing, codes: _codes, ...rest } = next;
          return {
            ...rest,
            how: next.slideId ? ('name' as const) : ('none' as const),
            forScenarioVideo: !!next.slideId && !course.inRecordingList(next.slideId),
          };
        }
        return next;
      });
      return { ...now, rows: patch.order !== undefined ? rows : orderRows(rows) };
    });

  const run = async (planned: AudioRow[], rows: AudioRow[]) => {
    const placing = rows.filter((row) => ['place', 'replace'].includes(rowAction(row))).length;
    setStep({ kind: 'working' });
    const result = await importAudio(platform, course, planned, rows, { timeText }, commit);
    if (placing === 0) {
      // Only files removed or brought back: remembered, nothing else to report.
      notify(t('audio.removalsSaved'));
      onClose();
      return;
    }
    setStep({ kind: 'report', result });
  };

  const languageOptions = (
    <>
      <option value="">{t('audio.noLanguage')}</option>
      <option value="en">{t('script.english')}</option>
      <option value="ar">{t('script.arabic')}</option>
      {/* Dialects and added languages (ADR 0053): their own recordings. */}
      {allLanguageIds(current)
        .filter((id) => !isBaseLanguage(id))
        .map((id) => (
          <option key={id} value={id}>
            {languageName(current, id)}
          </option>
        ))}
    </>
  );

  const rowFields = (row: AudioRow) => (
    <>
      <NativeSelect
        aria-label={t('audio.slideOf', { name: row.name })}
        className="h-8 text-xs"
        value={row.slideId ?? ''}
        onChange={(event) => change(row.path, { slideId: event.target.value || null })}
      >
        <option value="">{t('audio.noSlide')}</option>
        {/* A scenario video's voices are the video team's, unless the studio records them. */}
        {current.slides
          .filter((slide) => course.inRecordingList(slide.id))
          .map((slide) => (
            <option key={slide.id} value={slide.id}>
              {slideName(slide.id)}
            </option>
          ))}
      </NativeSelect>
      {(() => {
        // Stage AF: a reveal's own recording plays on its layer.
        const layers = current.slides.find((slide) => slide.id === row.slideId)?.layers ?? [];
        return layers.length ? (
          <NativeSelect
            aria-label={t('audio.layerOf', { name: row.name })}
            className="h-8 text-xs"
            value={row.layerId ?? ''}
            onChange={(event) => change(row.path, { layerId: event.target.value || null })}
          >
            <option value="">{t('audio.onSlide')}</option>
            {layers.map((layer) => (
              <option key={layer.id} value={layer.id}>
                {t('audio.onLayer', { layer: layer.name })}
              </option>
            ))}
          </NativeSelect>
        ) : (
          <span />
        );
      })()}
      <NativeSelect
        aria-label={t('audio.languageOf', { name: row.name })}
        className="h-8 text-xs"
        value={row.language ?? ''}
        onChange={(event) => change(row.path, { language: event.target.value || null })}
      >
        {languageOptions}
      </NativeSelect>
    </>
  );

  return (
    <Dialog open onOpenChange={(open) => !open && step.kind !== 'working' && onClose()}>
      <DialogContent className="max-h-[90vh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle tip={t('audio.help')}>{t('audio.title')}</DialogTitle>
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto text-sm">
          {step.kind === 'choosing' && (
            <p className="text-muted-foreground">{t('recordings.choosing')}</p>
          )}
          {step.kind === 'working' && (
            <div className="grid gap-3">
              <p role="status">{t('recordings.importing')}</p>
              <MediaProgress place="dialog" />
            </div>
          )}
          {step.kind === 'problem' && (
            <p role="alert" className="text-destructive">
              <Message text={step.message} />
            </p>
          )}
          {step.kind === 'review' && (
            <Review
              rows={step.rows}
              flags={oneLanguageSlides(course, step.rows)}
              slideName={slideName}
              rowFields={rowFields}
              onOrder={(path, order) => change(path, { order })}
              onRemove={(path, removed) => change(path, { removed })}
              showRemoved={showRemoved}
              onShowRemoved={setShowRemoved}
              timeText={timeText}
              onTimeText={setTimeText}
            />
          )}
          {step.kind === 'report' && (
            <div className="grid gap-4">
              <p role="status">
                {t('audio.done', {
                  placed: step.result.placed,
                  replaced: step.result.replaced.length,
                  timed: step.result.timed,
                })}
                {step.result.cancelled && ` ${t('recordings.cancelled')}`}
              </p>
              {step.result.unconverted && (
                <p role="alert">
                  <Message text={t('recordings.unconverted')} />
                </p>
              )}
              {/* Session 3 on 0.8.6 (ADR 0052): the marks that found a pause in the voice. */}
              {step.result.snapped + step.result.unsnapped > 0 && (
                <p data-audio-snapped>
                  <Message
                    text={t('audio.snapped', {
                      snapped: step.result.snapped,
                      count: step.result.snapped + step.result.unsnapped,
                    })}
                  />
                </p>
              )}
              {step.result.replaced.length > 0 && (
                <ul className="grid list-disc gap-0.5 ps-5">
                  {step.result.replaced.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              )}
              {step.result.appended.length > 0 && (
                <p>
                  <Message
                    text={t('audio.appended', {
                      slides: step.result.appended.map((id) => slideName(id)).join(', '),
                    })}
                  />
                </p>
              )}
              {step.result.problems.length > 0 && (
                <ul className="grid gap-0.5 text-destructive">
                  {step.result.problems.map((problem) => (
                    <li key={problem}>
                      <Message text={problem} />
                    </li>
                  ))}
                </ul>
              )}
              {missing.length > 0 && (
                <section aria-labelledby="audio-missing" className="grid gap-1">
                  <h3 id="audio-missing" className="font-medium">
                    {t('recordings.missing', { count: missing.length })}
                  </h3>
                  <ul className="grid gap-0.5">
                    {missing.slice(0, 40).map((gap) => (
                      <li key={`${gap.code}-${gap.language}`} className="flex items-center gap-2">
                        <span dir="ltr" className="font-mono text-xs">
                          {gap.code}
                        </span>
                        <span className="text-muted-foreground">
                          {languageName(current, gap.language)}
                        </span>
                        <Button
                          size="sm"
                          variant="link"
                          className="h-auto p-0"
                          onClick={() => {
                            selectSlide(gap.slideId);
                            onClose();
                          }}
                        >
                          {t('recordings.goTo')}
                        </Button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}
        </div>
        <DialogFooter>
          {step.kind === 'review' ? (
            <>
              <Button variant="outline" onClick={onClose}>
                {t('common.cancel')}
              </Button>
              {(() => {
                const count = step.rows.filter((row) =>
                  ['place', 'replace'].includes(rowAction(row)),
                ).length;
                const removals = removalsChanged(step.planned, step.rows);
                return (
                  <Button
                    disabled={count === 0 && !removals}
                    onClick={() => void run(step.planned, step.rows)}
                  >
                    {count === 0 && removals
                      ? t('audio.saveRemovals')
                      : t(`audio.place.${count === 1 ? 'one' : 'other'}` as const, { count })}
                  </Button>
                );
              })()}
            </>
          ) : (
            <Button disabled={step.kind === 'working'} onClick={onClose}>
              {t('common.close')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Review({
  rows,
  flags,
  slideName,
  rowFields,
  onOrder,
  onRemove,
  showRemoved,
  onShowRemoved,
  timeText,
  onTimeText,
}: {
  rows: AudioRow[];
  flags: Array<{ slideId: string; language: LanguageId }>;
  slideName(slideId: string): string;
  rowFields(row: AudioRow): ReactNode;
  onOrder(path: string, order: number): void;
  onRemove(path: string, removed: boolean): void;
  showRemoved: boolean;
  onShowRemoved(on: boolean): void;
  timeText: boolean;
  onTimeText(on: boolean): void;
}) {
  const { current } = useEditor();
  const matched = rows.filter((row) => !['assign', 'removed'].includes(rowAction(row)));
  const unmatched = rows.filter((row) => rowAction(row) === 'assign');
  const removed = rows.filter((row) => row.removed);
  // Session 3 finding 1: any file can be left out, on its row, also one still to assign.
  const removeButton = (row: AudioRow) => (
    <Button
      size="icon-sm"
      variant="ghost"
      aria-label={t('audio.removeFile', { name: row.name })}
      title={t('audio.removeFile', { name: row.name })}
      onClick={() => onRemove(row.path, true)}
    >
      <XIcon aria-hidden="true" />
    </Button>
  );
  const note = (row: AudioRow) => {
    switch (rowAction(row)) {
      case 'replace':
        return t('audio.changed');
      case 'unchanged':
        return t('audio.unchanged');
      default:
        return row.how === 'code'
          ? t('audio.byCode', { codes: (row.codes ?? []).join(', ') })
          : row.how === 'remembered'
            ? t('audio.remembered')
            : '';
    }
  };
  return (
    <div className="grid gap-4">
      {matched.length > 0 && (
        <table className="w-full border-collapse text-xs" data-audio-review="">
          <thead>
            <tr className="border-b text-start text-muted-foreground">
              <th className="py-1 pe-2 text-start font-normal">{t('audio.file')}</th>
              <th className="py-1 pe-2 text-start font-normal">{t('audio.slideColumn')}</th>
              <th className="py-1 pe-2 text-start font-normal">{t('audio.order')}</th>
              <th className="py-1 pe-2 text-start font-normal">{t('audio.note')}</th>
              <th className="py-1 font-normal">
                <span className="sr-only">{t('audio.removeColumn')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {matched.map((row) => (
              <tr key={row.path} className="border-b align-middle" data-audio-row={row.name}>
                <td className="py-1 pe-2">
                  <span dir="ltr" className="break-all font-mono">
                    {row.name}
                  </span>
                  {row.label && <span className="block text-muted-foreground">{row.label}</span>}
                </td>
                <td className="py-1 pe-2">
                  <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,9rem)_7rem] gap-1">
                    {rowFields(row)}
                  </div>
                </td>
                <td className="py-1 pe-2">
                  <input
                    type="number"
                    min={1}
                    aria-label={t('audio.orderOf', { name: row.name })}
                    className="h-8 w-14 rounded-md border bg-background px-2"
                    value={row.order}
                    onChange={(event) =>
                      onOrder(row.path, Math.max(1, Number(event.target.value) || 1))
                    }
                  />
                </td>
                <td className="py-1 pe-2 text-muted-foreground">{note(row)}</td>
                <td className="py-1">{removeButton(row)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {unmatched.length > 0 && (
        <section aria-labelledby="audio-unmatched" className="grid gap-2">
          <h3 id="audio-unmatched" className="font-medium">
            {t('audio.unmatched', { count: unmatched.length })}
          </h3>
          <ul className="grid gap-1.5">
            {unmatched.map((row) => (
              <li
                key={row.path}
                className="grid grid-cols-[minmax(0,1fr)_minmax(0,14rem)_minmax(0,9rem)_7rem_auto] items-center gap-2"
                data-audio-row={row.name}
              >
                <span dir="ltr" className="break-all font-mono text-xs">
                  {row.name}
                </span>
                {rowFields(row)}
                {removeButton(row)}
              </li>
            ))}
          </ul>
        </section>
      )}
      {flags.length > 0 && (
        <section aria-labelledby="audio-flags" className="grid gap-1">
          <h3 id="audio-flags" className="font-medium">
            {t('audio.oneLanguage')}
          </h3>
          <ul className="grid list-disc gap-0.5 ps-5">
            {flags.map((flag) => (
              <li key={flag.slideId}>
                {t('audio.onlyIn', {
                  slide: slideName(flag.slideId),
                  language: languageName(current, flag.language),
                })}
              </li>
            ))}
          </ul>
        </section>
      )}
      {removed.length > 0 && (
        <section aria-label={t('audio.removedTitle')} className="grid gap-2">
          <CheckboxField
            label={t('audio.showRemoved', { count: removed.length })}
            checked={showRemoved}
            onChange={onShowRemoved}
          />
          {showRemoved && (
            <ul className="grid gap-1">
              {removed.map((row) => (
                <li
                  key={row.path}
                  className="flex items-center gap-2 text-muted-foreground"
                  data-audio-removed={row.name}
                >
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span dir="ltr" className="break-all font-mono text-xs">
                      {row.name}
                    </span>
                    {/* Session 3 on 0.8.6: removed for a newer version of it. */}
                    {row.replacedBy && (
                      <span className="text-xs">
                        {t('audio.olderVersion', { name: row.replacedBy })}
                      </span>
                    )}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={t('audio.bringBackFile', { name: row.name })}
                    onClick={() => onRemove(row.path, false)}
                  >
                    <Undo2Icon aria-hidden="true" />
                    {t('audio.bringBack')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <CheckboxField
        label={t('recordings.timeText')}
        tip={t('audio.timeTextHelp')}
        checked={timeText}
        onChange={onTimeText}
      />
    </div>
  );
}
