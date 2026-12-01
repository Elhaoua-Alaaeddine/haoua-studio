import { courseLanguages, LANGUAGES, type Language } from '@haoua/course-format';
import {
  applyOutline,
  type BuiltText,
  changedSlides,
  courseAfterOutline,
  type Found,
  messagesForAssistant,
  type OutlineMessage,
  type OutlinePlan,
  parseOutline,
  planOutline,
} from '@haoua/schema';
import { useEffect, useRef, useState } from 'react';
import { AiAssistantsDialog } from '../ai/AiAssistantsDialog';
import type { AppReview } from '../ai/review';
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
import { QuestionSummary } from '../quiz/question-summary';
import { fitButtons } from '../text/fit';
import { outlineAssets, outlineContext } from './outline';

type Step =
  | { kind: 'enter' }
  | { kind: 'checked'; plan: OutlinePlan }
  | { kind: 'review'; plan: OutlinePlan; built: BuiltText[] };

const LANGUAGE_WORD: Record<Language, Parameters<typeof t>[0]> = {
  en: 'script.english',
  ar: 'script.arabic',
};

/**
 * "Import outline…" (stage O, ADR 0016): the assistant's outline, pasted or from a file.
 * Haoua checks it first and lists every problem in words to paste back to the assistant; a
 * text not in the script is left out. Building is one undo step, then each on-screen text is
 * shown next to the script passage it came from, to accept or open on the slide.
 */
export function OutlineImportDialog({
  onClose,
  fromApp,
}: {
  onClose(): void;
  /**
   * Stage P: an AI app's outline, checked as soon as the dialog opens. The app is told what
   * the author built, or that they closed the review without building.
   */
  fromApp?: AppReview;
}) {
  const { course, current, commit, selectSlide, selectLayer, select, notify, platform, assetUrl } =
    useEditor();
  /** The app's own open dialog, like every other picker (stage AC). */
  const openFile = async () => {
    try {
      const path = await platform.pickOutlineFile();
      if (path) setText(await platform.readOutlineFile(path));
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), 'problem');
    }
  };
  const [text, setText] = useState(fromApp?.text ?? '');
  const [step, setStep] = useState<Step>({ kind: 'enter' });
  const [copied, setCopied] = useState(false);
  const [accepted, setAccepted] = useState<Set<string>>(new Set());
  /** Stage AD: questions whose right answer the author has confirmed, by slide ID. */
  const [confirmed, setConfirmed] = useState<Set<string>>(new Set());
  /** Help › AI assistants…, opened from here too (user, 23 Nov). */
  const [assistants, setAssistants] = useState(false);

  const check = async () => {
    setCopied(false);
    const parsed = parseOutline(text);
    if ('problem' in parsed) {
      setStep({
        kind: 'checked',
        plan: { slides: [], problems: [parsed.problem], misses: [], notes: [] },
      });
      return;
    }
    const plan = planOutline(parsed.outline, await outlineContext(course));
    setConfirmed(new Set());
    // Stage AC: the course as it would be once built, checked on a copy.
    const after =
      plan.problems.length === 0 ? courseAfterOutline(course, plan, await outlineAssets(plan)) : [];
    setStep({ kind: 'checked', plan: { ...plan, course: after } });
  };

  const build = async (plan: OutlinePlan) => {
    try {
      const assets = await outlineAssets(plan);
      const built = commit(() => {
        const made = applyOutline(course, plan, assets);
        // Button labels too long for their button, in either language, are made to fit.
        fitButtons(
          course,
          changedSlides(plan).map((slide) => slide.slideId),
          courseLanguages(current),
          assetUrl,
        );
        return made;
      });
      notify(t('outline.built', { count: changedSlides(plan).length }));
      setStep({ kind: 'review', plan, built });
      if (fromApp) {
        const left = plan.misses.map((miss) => `- ${miss.text}`);
        fromApp.finished(
          [
            t('ai.built', { count: changedSlides(plan).length }),
            ...(left.length ? ['', t('ai.builtLeftOut'), ...left] : []),
          ].join('\n'),
        );
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), 'problem');
    }
  };

  // An AI app's outline is checked at once (stage P).
  const checkedOnce = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the dialog opens
  useEffect(() => {
    if (fromApp && !checkedOnce.current) {
      checkedOnce.current = true;
      void check();
    }
  }, []);
  const close = () => {
    fromApp?.finished(t('ai.reviewClosed'));
    onClose();
  };

  const copyMessages = async (plan: OutlinePlan) => {
    await navigator.clipboard.writeText(messagesForAssistant(plan));
    setCopied(true);
  };

  const slideNumber = (slideId: string) => current.slides.findIndex((s) => s.id === slideId) + 1;
  const slideTitle = (slideId: string) => {
    const slide = current.slides.find((s) => s.id === slideId);
    return slide?.title.en || slide?.title.ar || '';
  };

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-h-[90vh] sm:max-w-4xl grid-rows-[auto_minmax(0,1fr)_auto]">
        <DialogHeader>
          <DialogTitle>
            {t(step.kind === 'review' ? 'outline.reviewTitle' : 'outline.importTitle')}
          </DialogTitle>
          <DialogDescription>
            {fromApp && step.kind !== 'review'
              ? t('ai.reviewFrom', { client: fromApp.client })
              : t(step.kind === 'review' ? 'outline.reviewHelp' : 'outline.importHelp')}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto text-sm">
          {step.kind === 'enter' && (
            <div className="grid gap-2">
              <textarea
                aria-label={t('outline.pasteLabel')}
                dir="ltr"
                className="min-h-64 w-full rounded-md border bg-background p-2 font-mono text-xs"
                placeholder={t('outline.pastePlaceholder')}
                value={text}
                onChange={(event) => setText(event.target.value)}
              />
              {!fromApp && (
                <Button
                  variant="link"
                  className="h-auto justify-self-start p-0"
                  onClick={() => setAssistants(true)}
                >
                  {t('outline.useAiApp')}
                </Button>
              )}
            </div>
          )}
          {step.kind === 'checked' && (
            <Checked
              plan={step.plan}
              confirmed={confirmed}
              onConfirm={(slideId, on) =>
                setConfirmed((now) => {
                  const next = new Set(now);
                  if (on) next.add(slideId);
                  else next.delete(slideId);
                  return next;
                })
              }
              slideNumber={slideNumber}
              slideTitle={slideTitle}
            />
          )}
          {step.kind === 'review' && (
            <Review
              built={step.built}
              plan={step.plan}
              accepted={accepted}
              onAccept={(key, on) =>
                setAccepted((now) => {
                  const next = new Set(now);
                  if (on) next.add(key);
                  else next.delete(key);
                  return next;
                })
              }
              slideNumber={slideNumber}
              slideTitle={slideTitle}
              onOpen={(item) => {
                selectSlide(item.slideId);
                selectLayer(item.layerId);
                if (item.objectId) select([item.objectId]);
                onClose();
              }}
            />
          )}
        </div>
        <DialogFooter>
          {step.kind === 'enter' && (
            <>
              <Button variant="outline" className="me-auto" onClick={() => void openFile()}>
                {t('outline.openFile')}
              </Button>
              <Button variant="outline" onClick={close}>
                {t('common.cancel')}
              </Button>
              <Button disabled={!text.trim()} onClick={() => void check()}>
                {t('outline.check')}
              </Button>
            </>
          )}
          {step.kind === 'checked' && (
            <>
              {(step.plan.problems.length > 0 ||
                step.plan.misses.length > 0 ||
                (step.plan.course?.length ?? 0) > 0) && (
                <Button
                  variant="outline"
                  className="me-auto"
                  onClick={() => void copyMessages(step.plan)}
                >
                  {copied ? t('outline.messagesCopied') : t('outline.copyMessages')}
                </Button>
              )}
              <Button variant="outline" onClick={() => setStep({ kind: 'enter' })}>
                {t('outline.back')}
              </Button>
              <Button
                disabled={
                  step.plan.problems.length > 0 ||
                  changedSlides(step.plan).length === 0 ||
                  toConfirm(step.plan).some((slide) => !confirmed.has(slide.slideId))
                }
                title={
                  toConfirm(step.plan).some((slide) => !confirmed.has(slide.slideId))
                    ? t('outline.confirmFirst')
                    : undefined
                }
                onClick={() => void build(step.plan)}
              >
                {t('outline.build', { count: changedSlides(step.plan).length })}
              </Button>
            </>
          )}
          {step.kind === 'review' && (
            <>
              <Button
                variant="outline"
                className="me-auto"
                onClick={() => setAccepted(new Set(step.built.map((_, index) => `${index}`)))}
              >
                {t('outline.acceptAll')}
              </Button>
              <span role="status" className="self-center text-muted-foreground text-xs">
                {t('outline.acceptedCount', { done: accepted.size, count: step.built.length })}
              </span>
              <Button onClick={close}>{t('common.close')}</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
      {assistants && (
        <AiAssistantsDialog platform={platform} onClose={() => setAssistants(false)} />
      )}
    </Dialog>
  );
}

function Messages({
  title,
  items,
  tone,
}: {
  title: string;
  items: OutlineMessage[];
  tone: 'problem' | 'miss' | 'note';
}) {
  if (!items.length) return null;
  return (
    <section className="grid gap-1">
      <h3 className={tone === 'problem' ? 'font-medium text-destructive' : 'font-medium'}>
        {title}
      </h3>
      <ul className="grid list-disc gap-1 ps-5">
        {items.map((item, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: messages have no other identity
          <li key={index} dir="auto">
            {item.text}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Stage AD: questions to build whose right answer the script doesn't state. */
function toConfirm(plan: OutlinePlan) {
  return plan.slides.filter((slide) => slide.question?.usable && slide.question.confirm);
}

function Checked({
  plan,
  confirmed,
  onConfirm,
  slideNumber,
  slideTitle,
}: {
  plan: OutlinePlan;
  confirmed: ReadonlySet<string>;
  onConfirm(slideId: string, on: boolean): void;
  slideNumber(slideId: string): number;
  slideTitle(slideId: string): string;
}) {
  const confirming = plan.problems.length === 0 ? toConfirm(plan) : [];
  return (
    <div className="grid gap-4">
      {plan.problems.length > 0 ? (
        <p role="alert">
          {t(`outline.blocked.${plan.problems.length === 1 ? 'one' : 'other'}` as const, {
            count: plan.problems.length,
          })}
        </p>
      ) : (
        <p role="status">{t('outline.ready', { count: changedSlides(plan).length })}</p>
      )}
      <Messages title={t('outline.problems')} items={plan.problems} tone="problem" />
      <Messages title={t('outline.misses')} items={plan.misses} tone="miss" />
      <Messages title={t('outline.notes')} items={plan.notes} tone="note" />
      <Messages title={t('outline.courseAfter')} items={plan.course ?? []} tone="miss" />
      {confirming.length > 0 && (
        <section className="grid gap-2">
          <h3 className="font-medium">{t('outline.confirmTitle')}</h3>
          <p className="text-muted-foreground">{t('outline.confirmHelp')}</p>
          {confirming.map((slide) =>
            slide.question ? (
              <div key={slide.slideId} className="grid gap-2 rounded-md border p-3">
                <h4 className="font-medium">
                  {t('outline.confirmSlide', {
                    number: slideNumber(slide.slideId),
                    title: slideTitle(slide.slideId),
                  })}
                </h4>
                <QuestionSummary question={slide.question} />
                <CheckboxField
                  label={t('outline.confirmLabel')}
                  checked={confirmed.has(slide.slideId)}
                  onChange={(on) => onConfirm(slide.slideId, on)}
                />
              </div>
            ) : null,
          )}
        </section>
      )}
    </div>
  );
}

/** The passage with the words used marked in it. */
function Passage({ found }: { found: Found }) {
  return (
    <span>
      {found.context.slice(0, found.start)}
      <mark className="rounded-sm bg-amber-200 px-0.5 text-inherit">{found.exact}</mark>
      {found.context.slice(found.end)}
    </span>
  );
}

function Review({
  built,
  plan,
  accepted,
  onAccept,
  onOpen,
  slideNumber,
  slideTitle,
}: {
  built: BuiltText[];
  plan: OutlinePlan;
  accepted: ReadonlySet<string>;
  onAccept(key: string, on: boolean): void;
  onOpen(item: BuiltText): void;
  slideNumber(slideId: string): number;
  slideTitle(slideId: string): string;
}) {
  const slides = [...new Set(built.map((item) => item.slideId))];
  return (
    <div className="grid gap-4">
      {slides.map((slideId) => (
        <section
          key={slideId}
          aria-label={t('outline.reviewSlide', { number: slideNumber(slideId) })}
          className="grid gap-2"
        >
          <h3 className="font-medium">
            {t('outline.reviewSlideTitle', {
              number: slideNumber(slideId),
              title: slideTitle(slideId),
            })}
          </h3>
          <ul className="grid gap-2">
            {built.map((item, index) => {
              if (item.slideId !== slideId) return null;
              const key = `${index}`;
              const used = LANGUAGES.every((language) => item.text.found[language]);
              return (
                <li key={key} className="grid gap-1 rounded-md border p-2">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-xs">{item.text.label}</span>
                    {!used && (
                      <span className="rounded-sm bg-destructive/10 px-1.5 text-destructive text-xs">
                        {t('outline.leftOut')}
                      </span>
                    )}
                    <span className="ms-auto flex items-center gap-2">
                      {used && (
                        <label className="flex items-center gap-1 text-xs">
                          <input
                            type="checkbox"
                            className="size-4 accent-primary"
                            checked={accepted.has(key)}
                            onChange={(event) => onAccept(key, event.target.checked)}
                          />
                          {t('outline.accept')}
                        </label>
                      )}
                      {item.objectId && (
                        <Button
                          size="sm"
                          variant="link"
                          className="h-auto p-0"
                          onClick={() => onOpen(item)}
                        >
                          {t('outline.openOnSlide')}
                        </Button>
                      )}
                    </span>
                  </div>
                  {LANGUAGES.map((language) => {
                    const found = item.text.found[language];
                    return (
                      <div
                        key={language}
                        className="grid gap-0.5"
                        lang={language}
                        dir={language === 'ar' ? 'rtl' : 'ltr'}
                      >
                        <span className="text-muted-foreground text-xs" dir="ltr" lang="en">
                          {t(LANGUAGE_WORD[language])}
                          {found ? ` · ${found.code ?? t('outline.slideTitle')}` : ''}
                        </span>
                        {found ? (
                          <Passage found={found} />
                        ) : (
                          <span>
                            <s className="text-muted-foreground">{item.text.typed[language]}</s>
                            {item.text.closest[language] && (
                              <span className="block text-xs">
                                {t('outline.closest', {
                                  passage: item.text.closest[language] ?? '',
                                })}
                              </span>
                            )}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <Messages title={t('outline.notes')} items={plan.notes} tone="note" />
    </div>
  );
}
