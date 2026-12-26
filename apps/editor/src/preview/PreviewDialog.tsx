import {
  flowSlides,
  forLanguages,
  isBaseLanguage,
  LANGUAGES,
  type LanguageId,
  languageOf,
} from '@haoua/course-format';
import type { Score } from '@haoua/lms';
import { PREVIEW_RESUME_LIMIT, type PreviewMessage, type PreviewStart } from '@haoua/player';
import { HistoryIcon, PencilIcon, RotateCcwIcon, SkipBackIcon, XIcon } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button } from '../components/ui/button';
import { Message, SectionHeading } from '../components/ui/info-tip';
import { courseLanguageIds, textIn } from '../editor/edited-language';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { cn } from '../lib/utils';
import { languageName, shortName } from '../translation/LanguageToggle';
import { describeCall, elapsed } from './describe-call';

export interface PreviewFrom {
  /** The slide to start on; null for the first. */
  slideId: string | null;
  /** English, Arabic or an added language (ADR 0053): what the learner starts in. */
  language: LanguageId;
}

interface Run {
  /** A new number makes a new frame: every run is a fresh page and a fresh LMS session. */
  id: number;
  slideId: string | null;
  language: LanguageId | null;
  resume: string | null;
  startedAt: number;
}

interface LogEntry {
  at: number;
  method: string;
  text: string;
}

interface PreviewDialogProps {
  start: PreviewFrom;
  /** Closes the preview; with a slide, the author goes on to edit that slide. */
  onClose(edit?: { slideId: string; language: LanguageId }): void;
}

/**
 * The preview (stage F16): the course as learners get it, played by the published player in a
 * frame, from any slide and in either language, beside a log of what an LMS would receive.
 * The frame comes from an origin of its own and is fully sandboxed; the two talk only by
 * message. See ADR 0010.
 */
export function PreviewDialog({ start, onClose }: PreviewDialogProps) {
  // What learners get: company details written out.
  const { publishable, platform, editingLanguage } = useEditor();
  // Dialects and added languages (ADR 0053): the preview plays a package offering every
  // language, the one being edited in its flavour: a dialect in its language's place.
  const current = useMemo(() => {
    const own = languageOf(publishable, editingLanguage);
    return forLanguages(publishable, [
      editingLanguage,
      ...courseLanguageIds(publishable).filter((each) => each !== own),
    ]);
  }, [publishable, editingLanguage]);
  // The languages a learner can start in: the package's, else English and Arabic.
  const startLanguages: LanguageId[] = current.settings.packageLanguages?.map(
    (language) => language.id,
  ) ?? [...LANGUAGES];
  const frame = useRef<HTMLIFrameElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const logHeading = useId();
  const [run, setRun] = useState<Run>(() => ({
    id: 1,
    slideId: start.slideId,
    language: start.language,
    resume: null,
    startedAt: Date.now(),
  }));
  const [language, setLanguage] = useState(start.language);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [resume, setResume] = useState<string | null>(null);
  const [tooLong, setTooLong] = useState(false);
  const [status, setStatus] = useState<{ completion: string; success: string } | null>(null);
  const [score, setScore] = useState<Score | null>(null);
  const [shown, setShown] = useState<{ slideId: string; language: LanguageId } | null>(null);

  const restart = (from: 'here' | 'first' | 'resume', startLanguage = language) => {
    setLog([]);
    setStatus(null);
    setScore(null);
    setTooLong(false);
    setShown(null);
    setRun((before) => ({
      id: before.id + 1,
      slideId: from === 'here' ? start.slideId : null,
      // A returning learner gets the language they left in, as in an LMS.
      language: from === 'resume' ? null : startLanguage,
      resume: from === 'resume' ? resume : null,
      startedAt: Date.now(),
    }));
  };

  const startIn = (next: LanguageId) => {
    setLanguage(next);
    restart('here', next);
  };

  /** Hands the frame the course once its page has loaded, and moves focus into it. */
  const send = () => {
    const target = frame.current;
    if (!target?.contentWindow) return;
    // Phase 5: from a bank question, that question plays first, then the course.
    const banked = current.slides.find((s) => s.id === run.slideId && s.bankId);
    const unbanked = banked ? (({ bankId: _bank, ...rest }) => rest)(banked) : null;
    const course = unbanked
      ? { ...current, slides: [unbanked, ...current.slides.filter((s) => s.id !== unbanked.id)] }
      : current;
    const message: PreviewStart = {
      type: 'start',
      course,
      language: run.language,
      slideId: run.slideId,
      assets: platform.previewAssets(current.assets.map((asset) => asset.key)),
      resume: run.resume,
    };
    // The sandboxed page's origin is opaque, so no origin can be named here; only that page
    // is in the frame, and it accepts the course only from this window.
    target.contentWindow.postMessage(message, '*');
    target.focus();
  };

  useEffect(() => {
    const onMessage = (event: MessageEvent<PreviewMessage>) => {
      // Only the frame of this run (a page being replaced still says goodbye to its LMS),
      // and only while it is sandboxed: its origin is then opaque.
      if (event.source !== frame.current?.contentWindow) return;
      if (event.origin !== 'null') return;
      const message = event.data;
      if (message.type === 'call') {
        const { call } = message;
        setLog((entries) => [
          ...entries,
          { at: call.at, method: call.method, text: describeCall(call) },
        ]);
        setResume(message.resume);
        setTooLong(message.errors.length > 0);
        if (call.method === 'setScore') setScore(call.args[0] as Score);
        if (call.method === 'setCompletion') {
          setStatus({ completion: String(call.args[0]), success: String(call.args[1]) });
        }
      } else if (message.type === 'slide') {
        setShown({ slideId: message.slideId, language: message.languageId ?? message.language });
      } else if (message.type === 'openUrl') {
        setLog((entries) => [
          ...entries,
          { at: Date.now(), method: 'openUrl', text: t('preview.link', { url: message.url }) },
        ]);
      } else if (message.type === 'key') {
        if (message.key === 'close') onClose();
        else restart(message.key === 'restart' ? 'here' : 'first');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  });

  // The newest call stays in view.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when an entry is added
  useEffect(() => {
    const element = list.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [log.length]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'F5' || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    restart(event.shiftKey ? 'here' : 'first');
  };

  const shownSlide = shown ? current.slides.find((s) => s.id === shown.slideId) : undefined;
  // Phase 5: a drawn question is named by its place in its bank.
  const bank = current.banks?.find((candidate) => candidate.id === shownSlide?.bankId);
  const shownNumber: number | string =
    shownSlide && bank
      ? t('check.bankSlide', {
          n: current.slides.filter((s) => s.bankId === bank.id).indexOf(shownSlide) + 1,
          bank: textIn(bank.title, shown?.language ?? 'en', '') || bank.title.en || bank.title.ar,
        })
      : shownSlide
        ? flowSlides(current).indexOf(shownSlide) + 1
        : 0;

  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onKeyDown={onKeyDown}
          className="fixed inset-0 z-50 flex flex-col bg-background outline-none"
        >
          <header className="flex h-12 shrink-0 items-center gap-3 border-b px-3">
            <DialogPrimitive.Title className="font-semibold">
              {t('preview.title')}
            </DialogPrimitive.Title>
            {shownSlide && shown && (
              <span dir="auto" className="truncate text-muted-foreground text-sm">
                {t('preview.showing', {
                  number: shownNumber,
                  title:
                    textIn(shownSlide.title, shown.language, '') ||
                    shownSlide.title.en ||
                    shownSlide.title.ar ||
                    t('slides.untitled'),
                })}
              </span>
            )}
            <div className="ms-auto flex items-center gap-1">
              <fieldset className="me-2 flex items-center gap-2">
                <legend className="sr-only">{t('preview.startIn')}</legend>
                <span aria-hidden="true" className="text-muted-foreground text-sm">
                  {t('preview.startIn')}
                </span>
                <span className="flex items-center rounded-md border p-0.5">
                  {startLanguages.map((option) => (
                    <button
                      key={option}
                      type="button"
                      lang={isBaseLanguage(option) ? option : undefined}
                      aria-pressed={language === option}
                      aria-label={t('preview.startInNamed', {
                        short: shortName(option),
                        language: languageName(publishable, option),
                      })}
                      title={t('preview.startInLanguage', {
                        language: languageName(publishable, option),
                      })}
                      onClick={() => startIn(option)}
                      className={cn(
                        'h-7 min-w-9 rounded-sm px-2 font-medium text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
                        language === option
                          ? 'bg-primary text-primary-foreground'
                          : 'hover:bg-accent',
                      )}
                    >
                      {shortName(option)}
                    </button>
                  ))}
                </span>
              </fieldset>
              <Button
                size="sm"
                variant="ghost"
                title={t('preview.restartHint')}
                onClick={() => restart('here')}
              >
                <RotateCcwIcon aria-hidden="true" />
                {t('preview.restart')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                title={t('preview.fromStartHint')}
                onClick={() => restart('first')}
              >
                <SkipBackIcon aria-hidden="true" />
                {t('preview.fromStart')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={!resume}
                title={t('preview.resumeHint')}
                onClick={() => restart('resume')}
              >
                <HistoryIcon aria-hidden="true" />
                {t('preview.resume')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!shown}
                title={t('preview.editHint')}
                onClick={() => shown && onClose(shown)}
              >
                <PencilIcon aria-hidden="true" />
                {t('preview.edit')}
              </Button>
              <DialogPrimitive.Close asChild>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t('preview.close')}
                  title={t('preview.closeHint')}
                >
                  <XIcon aria-hidden="true" />
                </Button>
              </DialogPrimitive.Close>
            </div>
          </header>
          <div className="flex min-h-0 flex-1">
            {platform.previewUrl ? (
              // Scripts only: no same origin, no navigation, pop-ups or forms (ADR 0010).
              <iframe
                key={run.id}
                ref={frame}
                src={platform.previewUrl}
                title={t('preview.frame')}
                sandbox="allow-scripts"
                onLoad={send}
                className="min-w-0 flex-1 border-0 bg-[#111827]"
              />
            ) : (
              <p className="flex min-w-0 flex-1 items-center justify-center p-6 text-muted-foreground">
                <Message text={t('preview.unavailable')} />
              </p>
            )}
            <aside
              aria-labelledby={logHeading}
              className="flex w-80 shrink-0 flex-col border-s bg-muted/40"
            >
              <div className="flex flex-col gap-2 border-b p-3">
                <SectionHeading id={logHeading} tip={t('preview.logHelp')}>
                  {t('preview.log')}
                </SectionHeading>
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
                  <dt className="text-muted-foreground">{t('preview.status')}</dt>
                  <dd data-preview="status">
                    {status ? t('preview.statusValue', status) : t('preview.none')}
                  </dd>
                  <dt className="text-muted-foreground">{t('preview.score')}</dt>
                  <dd data-preview="score">
                    {score
                      ? t('preview.scoreValue', { raw: score.raw, max: score.max })
                      : t('preview.none')}
                  </dd>
                  <dt className="text-muted-foreground">{t('preview.resumeData')}</dt>
                  <dd data-preview="resume" title={t('preview.resumeLimitHelp')}>
                    {t('preview.resumeValue', {
                      count: (resume?.length ?? 0).toLocaleString('en'),
                      limit: PREVIEW_RESUME_LIMIT.toLocaleString('en'),
                    })}
                  </dd>
                </dl>
                {tooLong && (
                  <p role="alert" className="rounded-md bg-destructive/10 p-2 text-sm">
                    <Message text={t('preview.resumeTooLong')} />
                  </p>
                )}
              </div>
              {log.length === 0 ? (
                <p className="p-3 text-muted-foreground text-sm">{t('preview.empty')}</p>
              ) : (
                <ol ref={list} className="flex-1 overflow-y-auto p-2 text-xs">
                  {log.map((entry, index) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: entries are only ever appended
                    <li key={index} className="flex gap-2 rounded-sm px-1 py-0.5">
                      <span className="w-12 shrink-0 text-end text-muted-foreground tabular-nums">
                        {elapsed(entry.at, run.startedAt)}
                      </span>
                      <span className="min-w-0 break-words">
                        <code className="font-mono">{entry.method}</code>{' '}
                        <span dir="auto">{entry.text}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </aside>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
