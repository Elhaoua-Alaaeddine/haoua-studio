import type { LocalizedText } from '@haoua/course-format';
import {
  applyDialectScript,
  applyScriptPlan,
  NoScriptTableError,
  planDialectScript,
  planScriptImport,
  type ScriptIssue,
  type ScriptPlan,
  scriptLanguages,
  type WordDocument,
  withoutDialectColumns,
} from '@haoua/schema';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { Message } from '../components/ui/info-tip';
import { type SideTab, useEditor } from '../editor/editor-context';
import { t, tCount } from '../i18n';
import { withProgress } from '../lib/progress';
import { fileName } from '../platform/paths';

type Step =
  | { kind: 'reading' }
  | { kind: 'problem'; message: string }
  | { kind: 'plan'; path: string; plan: ScriptPlan }
  | { kind: 'report'; plan: ScriptPlan; slideIds: string[] };

function titleOf(title: LocalizedText): string {
  return title.en || title.ar;
}

/** One line per issue, in the author's words (stage K: flag, never guess). */
export function describeIssue(issue: ScriptIssue, plan: ScriptPlan): string {
  const slide = 'slide' in issue ? plan.slides[issue.slide - 1] : undefined;
  const at = {
    number: 'slide' in issue ? issue.slide : 0,
    title: slide ? titleOf(slide.title) : '',
  };
  const language =
    'language' in issue ? t(issue.language === 'en' ? 'script.english' : 'script.arabic') : '';
  switch (issue.kind) {
    case 'unpaired':
      return t('import.issue.unpaired', at);
    case 'pointsTogether':
      return t('import.issue.pointsTogether', at);
    case 'missingLanguage':
      return t('import.issue.missingLanguage', { ...at, language });
    case 'answerDisagrees':
      return t('import.issue.answerDisagrees', at);
    case 'answerMissing':
      return t('import.issue.answerMissing', { ...at, language });
    case 'choicesDiffer':
      return t('import.issue.choicesDiffer', at);
    case 'optionsDiffer':
      return t('import.issue.optionsDiffer', at);
    case 'passMarkDisagrees':
      return t('import.issue.passMarkDisagrees', at);
    case 'unknownPlaceholder':
      return t('import.issue.unknownPlaceholder', { ...at, name: `{${issue.name}}` });
    case 'unrecognisedRow':
      return t('import.issue.unrecognisedRow', { row: issue.row });
    case 'markersDiffer':
      return t('import.issue.markersDiffer', at);
    case 'unmarkedLines':
      return t('import.issue.unmarkedLines', at);
    case 'slidesDiffer':
      return t('import.issue.slidesDiffer', { en: issue.en, ar: issue.ar });
    case 'titleMissing':
      return t('import.issue.titleMissing', { ...at, language });
    case 'scenarioVideo':
      return t('import.issue.scenarioVideo', at);
    case 'questionNoAnswer':
      return t('import.issue.questionNoAnswer', at);
    case 'notInQuestion':
      return t(`import.issue.notInQuestion.${issue.count === 1 ? 'one' : 'other'}` as const, {
        ...at,
        count: issue.count,
      });
    case 'directionsRemoved':
      return t(`import.issue.directionsRemoved.${issue.count === 1 ? 'one' : 'other'}` as const, {
        ...at,
        count: issue.count,
      });
  }
}

/** Where Go to opens the slide: its quiz form for answers, its script otherwise. */
function tabFor(issue: ScriptIssue): SideTab {
  return issue.kind === 'answerDisagrees' ||
    issue.kind === 'answerMissing' ||
    issue.kind === 'choicesDiffer'
    ? 'quiz'
    : 'script';
}

/**
 * Importing a Word script (stage K): reads it, shows what it would add and what needs
 * attention, then adds it after the current slide in one undo step. Afterwards the same list
 * is the import report, with a Go to for each item.
 */
export function ScriptImportDialog({ path, onClose }: { path: string | null; onClose(): void }) {
  const { platform, course, current, slideId, selectSlide, setSideTab, commit, notify } =
    useEditor();
  const [step, setStep] = useState<Step>({ kind: 'reading' });
  const dialectSource = useRef<WordDocument | null>(null);

  const read = useCallback(
    async (chosen: string | null) => {
      const file = chosen ?? (await platform.pickScriptFile());
      if (!file) {
        onClose();
        return;
      }
      setStep({ kind: 'reading' });
      try {
        const document = await withProgress(notify, t('import.reading'), () =>
          platform.readScript(file),
        );
        const variables = new Map(
          current.variables.map((variable) => [variable.name, variable.id]),
        );
        // Dialects and added languages (ADR 0053): their columns are read after, into the
        // slides made.
        const split = withoutDialectColumns(
          document,
          scriptLanguages(current),
          current.settings.languageNames,
        );
        const plan = planScriptImport(split.document, {
          variableId: (name) => variables.get(name),
        });
        dialectSource.current = split.dialects.length ? document : null;
        setStep({ kind: 'plan', path: file, plan });
      } catch (error) {
        const message =
          error instanceof NoScriptTableError || error instanceof Error
            ? error.message
            : String(error);
        setStep({ kind: 'problem', message });
      }
    },
    [platform, notify, current, onClose],
  );

  // Once per opening, also where effects run twice (React's development checks): the file
  // dialog must not open again.
  const started = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: reads once, when the dialog opens
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void read(path);
  }, []);

  const importPlan = (plan: ScriptPlan) => {
    const slideIds = commit(() =>
      course.transact(() => {
        const made = applyScriptPlan(course, plan, slideId);
        // Dialects and added languages (ADR 0053): their columns' words, for the slides made.
        const source = dialectSource.current;
        if (source) {
          for (const variant of scriptLanguages(current)) {
            const words = planDialectScript(
              course,
              source,
              variant,
              current.settings.languageNames?.[variant.id],
            );
            if (words.column !== null) applyDialectScript(course, words, variant.id);
          }
        }
        return made;
      }),
    );
    if (slideIds[0]) selectSlide(slideIds[0]);
    notify(tCount('import.done', slideIds.length));
    setStep({ kind: 'report', plan, slideIds });
  };

  const goTo = (issue: ScriptIssue, slideIds: string[]) => {
    if ('slide' in issue) {
      const id = slideIds[issue.slide - 1];
      if (id) selectSlide(id);
    }
    setSideTab(
      issue.kind === 'passMarkDisagrees' || issue.kind === 'scenarioVideo'
        ? 'properties'
        : tabFor(issue),
    );
    onClose();
  };

  const counts = (plan: ScriptPlan) => {
    const of = (kind: string) => plan.slides.filter((slide) => slide.kind === kind).length;
    type Counted =
      | 'slides'
      | 'content'
      | 'questions'
      | 'scenarios'
      | 'scenarioVideos'
      | 'results'
      | 'parts';
    const count = (what: Counted, n: number) =>
      t(`import.count.${what}.${n === 1 ? 'one' : 'other'}` as const, { count: n });
    const kinds = (
      [
        ['content', of('content')],
        ['questions', of('question')],
        ['scenarios', of('scenario')],
        ['scenarioVideos', of('scenarioVideo')],
        ['results', of('result')],
      ] as const
    )
      .filter(([, n]) => n > 0)
      .map(([what, n]) => count(what, n));
    const listed =
      kinds.length > 1
        ? `${kinds.slice(0, -1).join(', ')} ${t('import.and')} ${kinds.at(-1)}`
        : (kinds[0] ?? '');
    return t('import.summary', {
      slides: count('slides', plan.slides.length),
      kinds: listed,
      parts: count(
        'parts',
        plan.slides.reduce((sum, slide) => sum + slide.segments.length, 0),
      ),
    });
  };

  const issues = (plan: ScriptPlan, slideIds: string[] | null) =>
    plan.issues.length === 0 ? (
      <p className="text-sm">{t('import.noIssues')}</p>
    ) : (
      <div className="grid gap-2">
        <h3 className="font-medium text-sm">
          {t('import.attention', { count: plan.issues.length })}
        </h3>
        <ul className="grid max-h-72 gap-1.5 overflow-y-auto">
          {plan.issues.map((issue, index) => (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: issues have no identity of their own
              key={index}
              className="flex items-start justify-between gap-3 text-sm"
            >
              <span dir="auto">
                <Message text={describeIssue(issue, plan)} />
              </span>
              {slideIds && 'slide' in issue && (
                <Button
                  size="sm"
                  variant="link"
                  className="h-auto shrink-0 p-0"
                  onClick={() => goTo(issue, slideIds)}
                >
                  {t('import.goTo')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      </div>
    );

  // Stage AD: how many questions came with their right answer, so the author knows what to check.
  const answers = (plan: ScriptPlan) => {
    const questions = plan.slides.filter((slide) => slide.kind === 'question' && slide.question);
    if (questions.length === 0) return null;
    const found = questions.filter(
      (slide) =>
        slide.question?.correct !== null ||
        slide.question?.correctAll?.length ||
        slide.question?.kind,
    ).length;
    return (
      <p className="text-sm">
        <Message
          text={t(`import.answers.${questions.length === 1 ? 'one' : 'other'}` as const, {
            found,
            count: questions.length,
          })}
        />
      </p>
    );
  };

  const after = current.slides.find((slide) => slide.id === slideId);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle tip={t(step.kind === 'report' ? 'import.reportHelp' : 'import.help')}>
            {t(step.kind === 'report' ? 'import.reportTitle' : 'import.title')}
          </DialogTitle>
          {step.kind === 'plan' && (
            <DialogDescription>{t('import.from', { file: fileName(step.path) })}</DialogDescription>
          )}
        </DialogHeader>
        {step.kind === 'reading' && (
          <p role="status" className="text-sm">
            {t('import.reading')}
          </p>
        )}
        {step.kind === 'problem' && (
          <p role="alert" className="text-destructive text-sm">
            <Message text={step.message} />
          </p>
        )}
        {(step.kind === 'plan' || step.kind === 'report') && (
          <div className="grid gap-4">
            <p className="text-sm">{counts(step.plan)}</p>
            {/* Session 3 on 0.8.6 (ADR 0052): no-break spaces between words made ordinary. */}
            {(step.plan.spaces ?? 0) > 0 && (
              <p className="text-sm">
                <Message text={tCount('import.spaces', step.plan.spaces ?? 0)} />
              </p>
            )}
            <p className="text-sm">
              <Message text={t(step.plan.marked ? 'import.marked' : 'import.shape')} />
            </p>
            {answers(step.plan)}
            {step.plan.passMark !== null && (
              <p className="text-sm">{t('import.passMark', { mark: step.plan.passMark })}</p>
            )}
            {issues(step.plan, step.kind === 'report' ? step.slideIds : null)}
            {step.kind === 'plan' && (
              <p className="text-muted-foreground text-sm">
                {after
                  ? t('import.where', {
                      title: after.title.en || after.title.ar || t('slides.untitled'),
                    })
                  : t('import.whereEnd')}
              </p>
            )}
          </div>
        )}
        <DialogFooter>
          {step.kind === 'problem' && (
            <Button variant="outline" onClick={() => void read(null)}>
              {t('import.another')}
            </Button>
          )}
          <Button variant={step.kind === 'plan' ? 'outline' : 'default'} onClick={onClose}>
            {t(step.kind === 'report' ? 'common.close' : 'common.cancel')}
          </Button>
          {step.kind === 'plan' && (
            <Button onClick={() => importPlan(step.plan)}>
              {tCount('import.import', step.plan.slides.length)}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
