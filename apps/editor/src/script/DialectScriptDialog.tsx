import { courseVariants } from '@haoua/course-format';
import { applyDialectScript, type DialectScriptPlan, planDialectScript } from '@haoua/schema';
import { useState } from 'react';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { NativeSelect } from '../components/ui/native-select';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { fileName } from '../platform/paths';

type Step =
  | { kind: 'choose' }
  | { kind: 'plan'; file: string; plan: DialectScriptPlan }
  | { kind: 'done'; parts: number; boxes: number; unmatched: string[] };

/**
 * Project › Import a dialect's script… (ADR 0053): a dialect's words for the slides the course
 * has, from its column in the course's script ("English | Arabic | Emirati") or a script of its
 * own, matched by the script's slide numbers. Codes never change; what can't be matched is
 * listed. One undo step.
 */
export function DialectScriptDialog({ onClose }: { onClose(): void }) {
  const { platform, course, current, commit, notify } = useEditor();
  const variants = courseVariants(current);
  const [variantId, setVariantId] = useState(variants[0]?.id ?? '');
  const [step, setStep] = useState<Step>({ kind: 'choose' });
  const variant = variants.find((each) => each.id === variantId);

  const choose = async () => {
    if (!variant) return;
    const file = await platform.pickScriptFile();
    if (!file) return;
    try {
      const document = await platform.readScript(file);
      const plan = planDialectScript(
        course,
        document,
        variant,
        current.settings.languageNames?.[variant.id],
      );
      setStep({ kind: 'plan', file, plan });
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), 'problem');
    }
  };

  const parts = (plan: DialectScriptPlan) =>
    plan.slides.reduce((sum, slide) => sum + slide.parts.length, 0);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t('dialectScript.title')}</DialogTitle>
          <DialogDescription>{t('dialectScript.help')}</DialogDescription>
        </DialogHeader>
        {step.kind === 'choose' && (
          <div className="grid gap-2">
            <label className="text-muted-foreground text-xs" htmlFor="dialect-script-which">
              {t('dialectScript.which')}
            </label>
            <NativeSelect
              id="dialect-script-which"
              value={variantId}
              onChange={(event) => setVariantId(event.target.value)}
            >
              {variants.map((each) => (
                <option key={each.id} value={each.id}>
                  {each.name}
                </option>
              ))}
            </NativeSelect>
          </div>
        )}
        {step.kind === 'plan' && (
          <div className="grid gap-2 text-sm" data-dialect-plan>
            <p>{t('dialectScript.from', { file: fileName(step.file) })}</p>
            <p role="status">
              {t('dialectScript.matched', {
                slides: step.plan.slides.length,
                parts: parts(step.plan),
              })}
            </p>
            <Unmatched lines={step.plan.unmatched} />
          </div>
        )}
        {step.kind === 'done' && (
          <div className="grid gap-2 text-sm">
            <p role="status">{t('dialectScript.done', { parts: step.parts, boxes: step.boxes })}</p>
            <Unmatched lines={step.unmatched} />
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t(step.kind === 'done' ? 'common.close' : 'common.cancel')}
          </Button>
          {step.kind === 'choose' && (
            <Button disabled={!variant} onClick={() => void choose()}>
              {t('dialectScript.choose')}
            </Button>
          )}
          {step.kind === 'plan' && (
            <Button
              disabled={parts(step.plan) === 0}
              onClick={() => {
                const plan = step.plan;
                const done = commit(() => applyDialectScript(course, plan, variantId));
                setStep({ kind: 'done', ...done, unmatched: plan.unmatched });
              }}
            >
              {t('dialectScript.import')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Unmatched({ lines }: { lines: readonly string[] }) {
  if (lines.length === 0) return null;
  return (
    <div className="grid gap-1">
      <h3 className="font-medium">{t('dialectScript.unmatched', { count: lines.length })}</h3>
      <ul className="grid max-h-48 list-disc gap-0.5 overflow-y-auto ps-5">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}
