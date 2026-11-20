import { useEffect, useState } from 'react';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { t } from '../i18n';
import { describeAction, describeCondition, describeTrigger, namesFor } from '../triggers/describe';
import { onPasteReport, type PasteOutcome } from './commands';
import { useEditor } from './editor-context';

/**
 * The paste report (stage W, ADR 0027): after a paste from another project, what was merged
 * or changed to fit this course; after any paste, the links that couldn't come along, which
 * were taken off, and files that couldn't be brought.
 */
export function PasteReportDialog() {
  const { current, language } = useEditor();
  const [outcome, setOutcome] = useState<PasteOutcome | null>(null);
  useEffect(() => onPasteReport(setOutcome), []);
  if (!outcome) return null;
  const { report, missingFiles, fromElsewhere } = outcome;
  const list = (names: readonly string[]) => names.join(', ');
  const merged: string[] = [
    ...(report.variablesAdded.length
      ? [t('paste.variablesAdded', { names: list(report.variablesAdded) })]
      : []),
    ...(report.variablesMatched.length
      ? [t('paste.variablesMatched', { names: list(report.variablesMatched) })]
      : []),
    ...(report.detailsAdded.length
      ? [t('paste.detailsAdded', { names: list(report.detailsAdded) })]
      : []),
    ...(report.detailsMatched.length
      ? [t('paste.detailsMatched', { names: list(report.detailsMatched) })]
      : []),
    ...report.renumbered.map((change) => t('paste.renumbered', change)),
  ];
  const dropped = report.dropped.map((item) => {
    const slide = current.slides.find((s) => s.id === item.slideId);
    const number = slide ? current.slides.indexOf(slide) + 1 : 0;
    if (!slide) return '';
    const names = namesFor(current, slide, item.layerId, language);
    const action = item.trigger.actions[item.index];
    const condition = item.trigger.conditions[item.index];
    const what =
      item.part === 'trigger'
        ? describeTrigger(item.trigger, names)
        : item.part === 'action' && action
          ? describeAction(action, names)
          : condition
            ? describeCondition(condition, names)
            : '';
    return t(`paste.dropped.${item.part}`, { slide: number, what });
  });
  return (
    <Dialog open onOpenChange={(open) => !open && setOutcome(null)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" data-paste-report="">
        <DialogHeader>
          <DialogTitle>{t('paste.title')}</DialogTitle>
          <DialogDescription>
            {t(fromElsewhere ? 'paste.fromElsewhere' : 'paste.here')}
          </DialogDescription>
        </DialogHeader>
        {merged.length > 0 && (
          <section className="grid gap-1">
            <h3 className="font-medium text-sm">{t('paste.mergedTitle')}</h3>
            <ul className="list-disc ps-5 text-sm">
              {merged.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
        )}
        {dropped.length > 0 && (
          <section className="grid gap-1" data-dropped="">
            <h3 className="font-medium text-sm">{t('paste.droppedTitle')}</h3>
            <ul className="list-disc ps-5 text-sm">
              {dropped.map((line, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: the same line can repeat
                <li key={index}>{line}</li>
              ))}
            </ul>
            <p className="text-muted-foreground text-xs">{t('paste.droppedHelp')}</p>
          </section>
        )}
        {missingFiles.length > 0 && (
          <section className="grid gap-1">
            <h3 className="font-medium text-sm">{t('paste.filesTitle')}</h3>
            <p className="text-sm">{list(missingFiles)}</p>
            <p className="text-muted-foreground text-xs">{t('paste.filesHelp')}</p>
          </section>
        )}
        <DialogFooter>
          <Button onClick={() => setOutcome(null)}>{t('common.close')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
