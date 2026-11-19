import { matchRecordings, type RecordingMatch, segmentsWithoutAudio } from '@haoua/schema';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { CheckboxField } from '../components/ui/fields';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { MediaProgress } from '../media/MediaProgress';
import { type ImportResult, importRecordings, LANGUAGE_WORD, NAMING } from './recordings';

type Step =
  | { kind: 'choosing' }
  | { kind: 'problem'; message: string }
  | { kind: 'plan'; folder: string; match: RecordingMatch }
  | { kind: 'working' }
  | { kind: 'report'; result: ImportResult };

const REASONS = {
  name: 'recordings.reason.name',
  segments: 'recordings.reason.segments',
  twice: 'recordings.reason.twice',
} as const;

/**
 * "Import recordings…" (stage N, ADR 0020): a folder of the studio's recordings, matched to
 * the script by file name. First what matched and what didn't; then, after the import, the
 * segments still without a recording in a language.
 */
export function RecordingsDialog({ onClose }: { onClose(): void }) {
  const { platform, course, current, commit, selectSlide, project } = useEditor();
  const [step, setStep] = useState<Step>({ kind: 'choosing' });
  const [timeText, setTimeText] = useState(true);
  const started = useRef(false);

  // The folder first, as the script import asks for its file; cancelling closes it.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      const start = project.info.root;
      const folder = await platform.pickRecordingsFolder(start);
      if (!folder) {
        onClose();
        return;
      }
      try {
        const files = await platform.listRecordings(folder, NAMING.extensions);
        setStep({ kind: 'plan', folder, match: matchRecordings(course, files) });
      } catch (error) {
        setStep({
          kind: 'problem',
          message: error instanceof Error ? error.message : String(error),
        });
      }
    })();
  }, [platform, course, project.info.root, onClose]);

  const slideNumber = (slideId: string) =>
    current.slides.findIndex((slide) => slide.id === slideId) + 1;

  // Re-read after the import, when the report shows.
  // biome-ignore lint/correctness/useExhaustiveDependencies: recomputed when the course changes
  const missing = useMemo(() => segmentsWithoutAudio(course), [course, current]);

  const run = async (match: RecordingMatch) => {
    setStep({ kind: 'working' });
    const result = await importRecordings(platform, course, match.matched, { timeText }, commit);
    setStep({ kind: 'report', result });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && step.kind !== 'working' && onClose()}>
      <DialogContent className="max-h-[90vh] sm:max-w-3xl grid-rows-[auto_minmax(0,1fr)_auto]">
        <DialogHeader>
          <DialogTitle>{t('recordings.importTitle')}</DialogTitle>
          <DialogDescription>
            {t('recordings.importHelp', { example: 'S04_03_en.wav, S04_02-03_ar.mp3, S04_en.m4a' })}
          </DialogDescription>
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
              {step.message}
            </p>
          )}
          {step.kind === 'plan' && (
            <div className="grid gap-4">
              <section aria-labelledby="recordings-matched" className="grid gap-1">
                <h3 id="recordings-matched" className="font-medium">
                  {t('recordings.matched', { count: step.match.matched.length })}
                </h3>
                <ul className="grid gap-0.5">
                  {step.match.matched.map((recording) => (
                    <li key={recording.path} className="flex gap-2">
                      <span dir="ltr" className="font-mono text-xs">
                        {recording.name}
                      </span>
                      <span className="text-muted-foreground">
                        {t('recordings.matchedItem', {
                          slide: slideNumber(recording.slideId),
                          codes: recording.codes.join(', '),
                          language: t(LANGUAGE_WORD[recording.language]),
                        })}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
              {step.match.unmatched.length > 0 && (
                <section aria-labelledby="recordings-unmatched" className="grid gap-1">
                  <h3 id="recordings-unmatched" className="font-medium">
                    {t('recordings.unmatched', { count: step.match.unmatched.length })}
                  </h3>
                  <ul className="grid gap-0.5">
                    {step.match.unmatched.map((file) => (
                      <li key={file.path} className="flex gap-2">
                        <span dir="ltr" className="font-mono text-xs">
                          {file.name}
                        </span>
                        <span className="text-muted-foreground">{t(REASONS[file.reason])}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <CheckboxField
                label={t('recordings.timeText')}
                checked={timeText}
                onChange={setTimeText}
              />
              <p className="text-muted-foreground text-xs">{t('recordings.timeTextHelp')}</p>
            </div>
          )}
          {step.kind === 'report' && (
            <div className="grid gap-4">
              <p role="status">
                {t('recordings.done', { count: step.result.placed, timed: step.result.timed })}
                {step.result.cancelled && ` ${t('recordings.cancelled')}`}
              </p>
              {step.result.unconverted && <p role="alert">{t('recordings.unconverted')}</p>}
              {step.result.problems.length > 0 && (
                <ul className="grid gap-0.5 text-destructive">
                  {step.result.problems.map((problem) => (
                    <li key={problem}>{problem}</li>
                  ))}
                </ul>
              )}
              <section aria-labelledby="recordings-missing" className="grid gap-1">
                <h3 id="recordings-missing" className="font-medium">
                  {missing.length
                    ? t('recordings.missing', { count: missing.length })
                    : t('recordings.noneMissing')}
                </h3>
                <ul className="grid gap-0.5">
                  {missing.map((gap) => (
                    <li key={`${gap.code}-${gap.language}`} className="flex items-center gap-2">
                      <span dir="ltr" className="font-mono text-xs">
                        {gap.code}
                      </span>
                      <span className="text-muted-foreground">
                        {t('recordings.missingItem', {
                          slide: slideNumber(gap.slideId),
                          language: t(LANGUAGE_WORD[gap.language]),
                        })}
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
            </div>
          )}
        </div>
        <DialogFooter>
          {step.kind === 'plan' ? (
            <>
              <Button variant="outline" onClick={onClose}>
                {t('common.cancel')}
              </Button>
              <Button
                disabled={step.match.matched.length === 0}
                onClick={() => void run(step.match)}
              >
                {t('recordings.import', { count: step.match.matched.length })}
              </Button>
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
