import { courseLanguages, LANGUAGES, type Language } from '@haoua/course-format';
import {
  applyOutline,
  approvedBeforeBuild,
  type BuiltText,
  changedSlides,
  courseAfterOutline,
  type Found,
  messagesForAssistant,
  type OutlineMessage,
  type OutlinePlan,
  outlineChangesCourse,
  type PlannedOutlineSlide,
  parseOutline,
  planOutline,
} from '@haoua/schema';
import { useEffect, useRef, useState } from 'react';
import { AiAssistantsDialog } from '../ai/AiAssistantsDialog';
import type { AppReview } from '../ai/review';
import { CopyButton } from '../components/CopyButton';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { Message, SectionHeading } from '../components/ui/info-tip';
import { useEditor } from '../editor/editor-context';
import { t, tCount } from '../i18n';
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
  const [accepted, setAccepted] = useState<Set<string>>(new Set());
  /** Session 3 (ADR 0048): the changes beyond the defaults the author has ticked, by key. */
  const [approved, setApproved] = useState<Set<string>>(new Set());
  /** Session 3: the right answers the author chose, by slide ID, where no one named them. */
  const [rights, setRights] = useState<Map<string, number[]>>(new Map());
  /** Session 3 (ADR 0049): differences from the script whose outline words the author chose. */
  const [ownWords, setOwnWords] = useState<Set<string>>(new Set());
  /** Help › AI assistants…, opened from here too (user, 23 Nov). */
  const [assistants, setAssistants] = useState(false);

  const check = async () => {
    const parsed = parseOutline(text);
    if ('problem' in parsed) {
      setStep({
        kind: 'checked',
        plan: {
          slides: [],
          problems: [parsed.problem],
          misses: [],
          notes: [],
          warnings: [],
          changes: [],
          differences: [],
          removed: [],
          order: null,
        },
      });
      return;
    }
    const plan = planOutline(parsed.outline, await outlineContext(course));
    setApproved(new Set());
    setRights(new Map());
    setOwnWords(new Set());
    // Stage AC: the course as it would be once built, checked on a copy.
    const after =
      plan.problems.length === 0
        ? courseAfterOutline(course, plan, await outlineAssets(plan, { current, assetUrl }))
        : [];
    setStep({ kind: 'checked', plan: { ...plan, course: after } });
  };

  const build = async (plan: OutlinePlan) => {
    try {
      // The right answers the author chose (Session 3).
      for (const slide of toChoose(plan)) {
        if (slide.question) slide.question.right = rights.get(slide.slideId) ?? [];
      }
      // The outline's words where the author chose them over the script's (ADR 0049).
      for (const difference of plan.differences) {
        difference.text.useOutline = {
          ...difference.text.useOutline,
          [difference.language]: ownWords.has(difference.key),
        };
      }
      const assets = await outlineAssets(plan, { current, assetUrl });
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
      notify(tCount('outline.built', buildCount(plan)));
      // Session 3 on 0.8.3: what the author approved before Build counts as accepted.
      setAccepted(
        new Set(
          [...approvedBeforeBuild(plan, built, approved, ownWords)].map((index) => `${index}`),
        ),
      );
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

  const slideNumber = (slideId: string) => current.slides.findIndex((s) => s.id === slideId) + 1;
  const slideTitle = (slideId: string) => {
    const slide = current.slides.find((s) => s.id === slideId);
    return slide?.title.en || slide?.title.ar || '';
  };

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-h-[90vh] sm:max-w-4xl grid-rows-[auto_minmax(0,1fr)_auto]">
        <DialogHeader>
          <DialogTitle
            tip={t(step.kind === 'review' ? 'outline.reviewHelp' : 'outline.importHelp')}
          >
            {t(step.kind === 'review' ? 'outline.reviewTitle' : 'outline.importTitle')}
          </DialogTitle>
          {fromApp && step.kind !== 'review' && (
            <DialogDescription>{t('ai.reviewFrom', { client: fromApp.client })}</DialogDescription>
          )}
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
              approved={approved}
              onApprove={(key, on) =>
                setApproved((now) => {
                  const next = new Set(now);
                  if (on) next.add(key);
                  else next.delete(key);
                  return next;
                })
              }
              rights={rights}
              onRight={(slideId, chosen) => setRights((now) => new Map(now).set(slideId, chosen))}
              ownWords={ownWords}
              onOwnWords={(key, on) =>
                setOwnWords((now) => {
                  const next = new Set(now);
                  if (on) next.add(key);
                  else next.delete(key);
                  return next;
                })
              }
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
                step.plan.changes.length > 0 ||
                step.plan.differences.length > 0 ||
                step.plan.warnings.length > 0 ||
                (step.plan.course?.length ?? 0) > 0) && (
                <CopyButton
                  variant="outline"
                  className="me-auto"
                  text={messagesForAssistant(step.plan)}
                >
                  {t('outline.copyMessages')}
                </CopyButton>
              )}
              <Button variant="outline" onClick={() => setStep({ kind: 'enter' })}>
                {t('outline.back')}
              </Button>
              <Button
                disabled={
                  step.plan.problems.length > 0 ||
                  !outlineChangesCourse(step.plan) ||
                  waiting(step.plan, approved, rights)
                }
                title={waiting(step.plan, approved, rights) ? t('outline.approveFirst') : undefined}
                onClick={() => void build(step.plan)}
              >
                {buildCount(step.plan) > 0
                  ? tCount('outline.build', buildCount(step.plan))
                  : t('outline.buildOrder')}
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
  tip,
  items,
  tone,
}: {
  title: string;
  tip?: string;
  items: OutlineMessage[];
  tone: 'problem' | 'miss' | 'note';
}) {
  if (!items.length) return null;
  return (
    <section className="grid gap-1">
      <SectionHeading tip={tip} className={tone === 'problem' ? 'text-destructive' : undefined}>
        {title}
      </SectionHeading>
      <ul className="grid list-disc gap-1 ps-5">
        {items.map((item, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: messages have no other identity
          <li key={index} dir="auto">
            <Message text={item.text} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Session 3: questions to build whose right answer no one named; the author chooses it. */
function toChoose(plan: OutlinePlan): PlannedOutlineSlide[] {
  return plan.slides.filter((slide) => slide.question?.usable && slide.question.needsRight);
}

/** Slides built or removed. */
function buildCount(plan: OutlinePlan): number {
  return changedSlides(plan).length + plan.removed.length;
}

/** Build waits until every change is ticked and every right answer chosen (Session 3). */
function waiting(
  plan: OutlinePlan,
  approved: ReadonlySet<string>,
  rights: ReadonlyMap<string, number[]>,
): boolean {
  return (
    plan.changes.some((change) => !approved.has(change.key)) ||
    toChoose(plan).some((slide) => !rights.get(slide.slideId)?.length)
  );
}

function Checked({
  plan,
  approved,
  onApprove,
  rights,
  onRight,
  ownWords,
  onOwnWords,
}: {
  plan: OutlinePlan;
  approved: ReadonlySet<string>;
  onApprove(key: string, on: boolean): void;
  rights: ReadonlyMap<string, number[]>;
  onRight(slideId: string, chosen: number[]): void;
  ownWords: ReadonlySet<string>;
  onOwnWords(key: string, on: boolean): void;
}) {
  const open = plan.problems.length === 0;
  const choosing = open ? toChoose(plan) : [];
  return (
    <div className="grid gap-4">
      {!open ? (
        <p role="alert">
          {t(`outline.blocked.${plan.problems.length === 1 ? 'one' : 'other'}` as const, {
            count: plan.problems.length,
          })}
        </p>
      ) : outlineChangesCourse(plan) ? (
        <p role="status">{tCount('outline.ready', buildCount(plan))}</p>
      ) : (
        // Session 3, finding 1: never "Ready to build 0 slides" and nothing else.
        <p role="status">
          <Message text={t(plan.misses.length ? 'outline.nothingBut' : 'outline.nothing')} />
        </p>
      )}
      <Messages title={t('outline.problems')} items={plan.problems} tone="problem" />
      <Messages title={t('outline.misses')} items={plan.misses} tone="miss" />
      <Messages title={t('outline.warnings')} items={plan.warnings} tone="miss" />
      <Messages title={t('outline.notes')} items={plan.notes} tone="note" />
      <Messages
        title={t('outline.courseAfter')}
        tip={t('outline.courseAfterHelp')}
        items={plan.course ?? []}
        tone="miss"
      />
      {open && plan.changes.length > 0 && (
        <section aria-labelledby="outline-changes" className="grid gap-2">
          <SectionHeading id="outline-changes" tip={t('outline.changesHelp')}>
            {t('outline.changesTitle', { count: plan.changes.length })}
          </SectionHeading>
          <ul className="grid gap-1.5">
            {plan.changes.map((change) => (
              <li key={change.key}>
                <label className="flex items-start gap-2 rounded-md border p-2">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 shrink-0 accent-primary"
                    checked={approved.has(change.key)}
                    onChange={(event) => onApprove(change.key, event.target.checked)}
                  />
                  <span className="grid gap-0.5">
                    <span className="font-medium">{change.title}</span>
                    <span dir="auto">{change.text}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      )}
      {open && plan.differences.length > 0 && (
        <section aria-labelledby="outline-differences" className="grid gap-2">
          <SectionHeading id="outline-differences" tip={t('outline.differencesHelp')}>
            {t('outline.differencesTitle', { count: plan.differences.length })}
          </SectionHeading>
          <ul className="grid gap-1.5">
            {plan.differences.map((difference) => (
              <li key={difference.key}>
                <fieldset className="grid gap-1 rounded-md border p-2">
                  <legend className="px-1 font-medium text-xs">{difference.where}</legend>
                  {(
                    [
                      ['script', 'outline.keepScript', difference.script],
                      ['outline', 'outline.useOutline', difference.outline],
                    ] as const
                  ).map(([which, label, words]) => (
                    <label key={which} className="flex items-start gap-2">
                      <input
                        type="radio"
                        name={difference.key}
                        className="mt-0.5 size-4 shrink-0 accent-primary"
                        checked={ownWords.has(difference.key) === (which === 'outline')}
                        onChange={() => onOwnWords(difference.key, which === 'outline')}
                      />
                      <span className="grid">
                        <span className="text-muted-foreground text-xs">{t(label)}</span>
                        <span
                          lang={difference.language}
                          dir={difference.language === 'ar' ? 'rtl' : 'ltr'}
                        >
                          {words}
                        </span>
                      </span>
                    </label>
                  ))}
                </fieldset>
              </li>
            ))}
          </ul>
        </section>
      )}
      {choosing.length > 0 && (
        <section aria-labelledby="outline-rights" className="grid gap-2">
          <SectionHeading id="outline-rights" tip={t('outline.chooseHelp')}>
            {t('outline.chooseTitle')}
          </SectionHeading>
          {choosing.map((slide) =>
            slide.question ? (
              <ChooseRight
                key={slide.slideId}
                slide={slide}
                chosen={rights.get(slide.slideId) ?? []}
                onChange={(chosen) => onRight(slide.slideId, chosen)}
              />
            ) : null,
          )}
        </section>
      )}
    </div>
  );
}

/** Session 3: the author picks the right answer of a question no one named one for. */
function ChooseRight({
  slide,
  chosen,
  onChange,
}: {
  slide: PlannedOutlineSlide;
  chosen: readonly number[];
  onChange(chosen: number[]): void;
}) {
  const question = slide.question;
  if (!question) return null;
  const several = question.type === 'multipleResponse';
  const words = (index: number, language: Language) => {
    const choice = question.choices[index];
    return choice ? (choice.found[language]?.exact ?? choice.typed[language]) : '';
  };
  return (
    <fieldset className="grid gap-2 rounded-md border p-3">
      <legend className="px-1 font-medium">
        {t('outline.chooseSlide', {
          number: slide.place,
          prompt: question.prompt.found.en?.exact ?? question.prompt.typed.en,
        })}
      </legend>
      {question.choices.map((choice, index) => (
        <label key={`${choice.index}-${choice.label}`} className="flex items-start gap-2">
          <input
            type={several ? 'checkbox' : 'radio'}
            name={`right-${slide.slideId}`}
            className="mt-0.5 size-4 shrink-0 accent-primary"
            checked={chosen.includes(index)}
            onChange={(event) =>
              onChange(
                several
                  ? event.target.checked
                    ? [...chosen, index].sort((a, b) => a - b)
                    : chosen.filter((each) => each !== index)
                  : [index],
              )
            }
          />
          <span className="grid">
            <span lang="en" dir="ltr">
              {words(index, 'en')}
            </span>
            <span lang="ar" dir="rtl" className="text-muted-foreground">
              {words(index, 'ar')}
            </span>
          </span>
        </label>
      ))}
    </fieldset>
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
              // Session 3: words not from the script, which the author approved.
              const own = !used && LANGUAGES.every((language) => item.text.typed[language].trim());
              return (
                <li key={key} className="grid gap-1 rounded-md border p-2">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-xs">{item.text.label}</span>
                    {!used && !own && (
                      <span className="rounded-sm bg-destructive/10 px-1.5 text-destructive text-xs">
                        {t('outline.leftOut')}
                      </span>
                    )}
                    {own && (
                      <span className="rounded-sm bg-amber-500/15 px-1.5 text-xs">
                        {t('outline.notFromScript')}
                      </span>
                    )}
                    <span className="ms-auto flex items-center gap-2">
                      {(used || own) && (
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
                            {item.text.typed[language].trim() ? (
                              // Built as written: the author approved it (Session 3).
                              <span>{item.text.typed[language]}</span>
                            ) : (
                              <s className="text-muted-foreground">{item.text.typed[language]}</s>
                            )}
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
