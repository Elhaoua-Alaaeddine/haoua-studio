import {
  applyOutline,
  type OutlineQuestionType,
  planOutline,
  type QuestionChoice,
  questionOutline,
} from '@haoua/schema';
import { useEffect, useId, useState } from 'react';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { Message } from '../components/ui/info-tip';
import { NativeSelect } from '../components/ui/native-select';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { outlineAssets, outlineContext } from '../outline/outline';
import { QuestionSummary } from '../quiz/question-summary';

type Planned = Awaited<ReturnType<typeof planFor>>;

async function planFor(
  course: Parameters<typeof questionOutline>[0],
  slideId: string,
  choice: QuestionChoice,
) {
  const made = questionOutline(course, slideId, choice);
  if (!('outline' in made)) return { made, plan: null };
  return { made, plan: planOutline(made.outline, await outlineContext(course)) };
}

/**
 * Make a question (stage AD, ADR 0044): the slide's parts marked in the Script tab, previewed
 * as the question they make, in both languages, before it is built. The kind of question and,
 * for drag and drop or matching, where each item goes can be chosen here. Building is one undo
 * step, through the outline's checker, so every word is the script's.
 */
export function MakeQuestionDialog({ onClose }: { onClose(): void }) {
  const { course, slideId, current, commit, notify, setSideTab } = useEditor();
  const [choice, setChoice] = useState<QuestionChoice>({});
  const [planned, setPlanned] = useState<Planned | null>(null);
  const typeId = useId();

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-planned when the choice or course changes
  useEffect(() => {
    if (!slideId) return;
    let live = true;
    void planFor(course, slideId, choice).then((next) => {
      if (live) setPlanned(next);
    });
    return () => {
      live = false;
    };
  }, [course, slideId, choice, current]);

  if (!slideId || !planned) return null;
  const { made, plan } = planned;
  const question = plan?.slides[0]?.question;
  // The author ticks the right answer here; an outline's would be chosen in its review.
  const ready = !!question?.usable && !question.needsRight && plan?.problems.length === 0;

  const build = async () => {
    if (!plan || !ready) return;
    const assets = await outlineAssets(plan);
    commit(() => applyOutline(course, plan, assets));
    notify(t('makeQuestion.made'));
    setSideTab('quiz');
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle tip={t('makeQuestion.help')}>{t('makeQuestion.title')}</DialogTitle>
        </DialogHeader>
        <div className="grid min-h-0 content-start gap-4 overflow-y-auto text-sm">
          {'problem' in made ? (
            <p role="alert">
              <Message text={t(`makeQuestion.problem.${made.problem}`)} />
            </p>
          ) : (
            <>
              <div className="grid gap-1">
                <label htmlFor={typeId} className="font-medium">
                  {t('makeQuestion.type')}
                </label>
                <NativeSelect
                  id={typeId}
                  value={made.type}
                  onChange={(event) =>
                    setChoice({
                      type: event.target.value as OutlineQuestionType,
                      right: made.right,
                    })
                  }
                >
                  {made.types.map((type) => (
                    <option key={type} value={type}>
                      {t(`makeQuestion.kind.${type}`)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              {['multipleChoice', 'multipleResponse', 'trueFalse'].includes(made.type) && (
                <fieldset className="grid gap-1.5">
                  <legend className="mb-1 font-medium">{t('makeQuestion.right')}</legend>
                  {made.items.map((item, index) => {
                    const several = made.type === 'multipleResponse';
                    return (
                      <label
                        // biome-ignore lint/suspicious/noArrayIndexKey: an item's place is its identity
                        key={index}
                        className="flex items-center gap-2"
                      >
                        <input
                          type={several ? 'checkbox' : 'radio'}
                          name="right-answer"
                          className="size-4 accent-primary"
                          checked={made.right.includes(index)}
                          onChange={(event) => {
                            const right = several
                              ? event.target.checked
                                ? [...made.right, index].sort((a, b) => a - b)
                                : made.right.filter((each) => each !== index)
                              : [index];
                            setChoice({ type: made.type, right });
                          }}
                        />
                        <span dir="auto">{item}</span>
                      </label>
                    );
                  })}
                </fieldset>
              )}
              {(made.type === 'dragDrop' || made.type === 'matching') && (
                <fieldset className="grid gap-2">
                  <legend className="mb-1 font-medium">{t('makeQuestion.where')}</legend>
                  {made.items.map((item, index) => (
                    <div
                      // biome-ignore lint/suspicious/noArrayIndexKey: an item's place is its identity
                      key={index}
                      className="grid grid-cols-[minmax(0,1fr)_minmax(0,14rem)] items-center gap-2"
                    >
                      <span dir="auto">{item}</span>
                      <NativeSelect
                        aria-label={t('makeQuestion.whereLabel', { item })}
                        value={made.pairs[index] ?? ''}
                        onChange={(event) => {
                          const pairs = [...made.pairs];
                          pairs[index] =
                            event.target.value === '' ? null : Number(event.target.value);
                          setChoice({ type: made.type, pairs });
                        }}
                      >
                        {made.type === 'dragDrop' && (
                          <option value="">{t('makeQuestion.nowhere')}</option>
                        )}
                        {made.places.map((place, at) => (
                          // biome-ignore lint/suspicious/noArrayIndexKey: a place's position is its identity
                          <option key={at} value={at}>
                            {place}
                          </option>
                        ))}
                      </NativeSelect>
                    </div>
                  ))}
                </fieldset>
              )}
              {plan && plan.problems.length > 0 && (
                <ul role="alert" className="grid list-disc gap-1 ps-5 text-destructive">
                  {plan.problems.map((problem) => (
                    <li key={problem.text}>
                      <Message text={problem.text} />
                    </li>
                  ))}
                </ul>
              )}
              {plan && plan.misses.length > 0 && (
                <ul className="grid list-disc gap-1 ps-5">
                  {plan.misses.map((miss) => (
                    <li key={miss.text} dir="auto">
                      <Message text={miss.text} />
                    </li>
                  ))}
                </ul>
              )}
              {question && (
                <section className="grid gap-2">
                  <h3 className="font-medium">{t('makeQuestion.preview')}</h3>
                  <QuestionSummary question={question} />
                </section>
              )}
            </>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button disabled={!ready} onClick={() => void build()}>
            {t('makeQuestion.build')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
