import type { Caption, Language, LanguageId } from '@haoua/course-format';
import { captionProblems, captionsToSrt } from '@haoua/schema';
import { PauseIcon, PlayIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { Message } from '../components/ui/info-tip';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { joinPath } from '../platform/paths';
import { LANGUAGE_NAMES } from '../translation/gaps';

/** Seconds with tenths, as the fields show them. */
const seconds = (ms: number) => (ms / 1000).toFixed(1);

/**
 * A video's captions in one language, to fix their timing to the speech (stage AE follow-up,
 * 8 Dec 2026): each caption's start and end, set by typing or from where the video is paused,
 * and its words. "Play" plays just that caption. The captions save as a SubRip file for the
 * video team, who can time them in their own tools and send the file back to import.
 */
export function CaptionsDialog({
  title,
  onSave,
  language,
  languageId = language,
  languageNamed,
  captions,
  videoUrl,
  durationMs,
  name,
  offsetMs = 0,
  onClose,
}: {
  /** The dialog's title: a video's captions in a language, or a recording's. */
  title: string;
  /** Keeps the edited captions, in time order, as one undo step. */
  onSave(captions: Caption[]): void;
  /** The layout the captions read in: an added language's is that of its direction. */
  language: Language;
  /** Added languages (ADR 0053): the captions' own language and its name, when not the layout's. */
  languageId?: LanguageId;
  languageNamed?: string;
  captions: readonly Caption[];
  videoUrl: string | null;
  durationMs: number;
  /** The video's name, for the file's suggested name. */
  name: string;
  /**
   * Session 3 on 0.8.6: where the captions' 0 is in the file, for a part of a cut recording.
   */
  offsetMs?: number;
  onClose(): void;
}) {
  const { commit, notify, platform } = useEditor();
  const [rows, setRows] = useState<Caption[]>(() => captions.map((caption) => ({ ...caption })));
  const video = useRef<HTMLVideoElement>(null);
  const stopAt = useRef<number | null>(null);
  const [playing, setPlaying] = useState<number | null>(null);
  const languageName = languageNamed ?? t(LANGUAGE_NAMES[language]);
  const problems = captionProblems(rows, durationMs);

  // Playing one caption stops at its end.
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    const onTime = () => {
      if (stopAt.current !== null && element.currentTime * 1000 >= stopAt.current + offsetMs) {
        element.pause();
        stopAt.current = null;
        setPlaying(null);
      }
    };
    element.addEventListener('timeupdate', onTime);
    return () => element.removeEventListener('timeupdate', onTime);
  }, [offsetMs]);

  const change = (index: number, patch: Partial<Caption>) =>
    setRows((now) => now.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const now = () => Math.max(0, Math.round((video.current?.currentTime ?? 0) * 1000) - offsetMs);
  const play = (index: number) => {
    const element = video.current;
    const row = rows[index];
    if (!element || !row) return;
    if (playing === index) {
      element.pause();
      stopAt.current = null;
      setPlaying(null);
      return;
    }
    element.currentTime = (row.atMs + offsetMs) / 1000;
    stopAt.current = row.endMs;
    setPlaying(index);
    void element.play();
  };

  const save = () => {
    const sorted = [...rows].sort((a, b) => a.atMs - b.atMs);
    commit(() => onSave(sorted));
    notify(t('captions.saved', { language: languageName, count: sorted.length }));
    onClose();
  };

  const exportSrt = async () => {
    const folder = await platform.projectsFolder().catch(() => '');
    const safe = name.replace(/[\\/:*?"<>|]/g, '-').trim() || 'Video';
    const output = await platform.pickTextSave(
      joinPath(folder, `${safe}.${languageId}.srt`),
      'captions',
    );
    if (!output) return;
    try {
      const sorted = [...rows].sort((a, b) => a.atMs - b.atMs);
      const path = await platform.saveTextFile(output, captionsToSrt(sorted), 'captions');
      notify(t('captions.exported', { path }));
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), 'problem');
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle tip={t('captions.help')}>{title}</DialogTitle>
        </DialogHeader>
        <div className="grid min-h-0 content-start gap-3 overflow-y-auto text-sm">
          {videoUrl ? (
            // biome-ignore lint/a11y/useMediaCaption: the captions being edited are the track
            <video
              ref={video}
              src={offsetMs ? `${videoUrl}#t=${(offsetMs / 1000).toFixed(3)}` : videoUrl}
              controls
              preload="metadata"
              className="max-h-56 w-full rounded-md bg-black"
            />
          ) : (
            <p className="text-muted-foreground">{t('captions.noVideo')}</p>
          )}
          <ol className="grid gap-2">
            {rows.map((row, index) => {
              const label = (what: 'start' | 'end' | 'text') =>
                t(`captions.${what}Label`, { n: index + 1 });
              return (
                <li
                  // biome-ignore lint/suspicious/noArrayIndexKey: a caption's place is its identity here
                  key={index}
                  className="grid gap-1.5 rounded-md border p-2 sm:grid-cols-[auto_auto_minmax(0,1fr)]"
                  data-caption=""
                >
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={0}
                      step={0.1}
                      aria-label={label('start')}
                      className="h-8 w-20 rounded-md border bg-background px-2"
                      value={seconds(row.atMs)}
                      onChange={(event) =>
                        change(index, { atMs: Math.round(Number(event.target.value) * 1000) })
                      }
                    />
                    <span aria-hidden="true">{t('captions.until')}</span>
                    <input
                      type="number"
                      min={0}
                      step={0.1}
                      aria-label={label('end')}
                      className="h-8 w-20 rounded-md border bg-background px-2"
                      value={seconds(row.endMs)}
                      onChange={(event) =>
                        change(index, { endMs: Math.round(Number(event.target.value) * 1000) })
                      }
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      disabled={!videoUrl}
                      aria-label={t(playing === index ? 'captions.stop' : 'captions.play', {
                        n: index + 1,
                      })}
                      onClick={() => play(index)}
                    >
                      {playing === index ? (
                        <PauseIcon aria-hidden="true" />
                      ) : (
                        <PlayIcon aria-hidden="true" />
                      )}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!videoUrl}
                      aria-label={t('captions.startHereLabel', { n: index + 1 })}
                      onClick={() => change(index, { atMs: now() })}
                    >
                      {t('captions.startHere')}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!videoUrl}
                      aria-label={t('captions.endHereLabel', { n: index + 1 })}
                      onClick={() => change(index, { endMs: now() })}
                    >
                      {t('captions.endHere')}
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={t('captions.remove', { n: index + 1 })}
                      onClick={() => setRows((now) => now.filter((_, i) => i !== index))}
                    >
                      <Trash2Icon aria-hidden="true" />
                    </Button>
                  </div>
                  <textarea
                    aria-label={label('text')}
                    lang={languageId}
                    dir={language === 'ar' ? 'rtl' : 'ltr'}
                    rows={2}
                    className="min-h-14 w-full rounded-md border bg-background px-2 py-1"
                    value={row.lines.join('\n')}
                    onChange={(event) =>
                      change(index, {
                        lines: event.target.value.split('\n').slice(0, 2),
                      })
                    }
                  />
                </li>
              );
            })}
          </ol>
          <Button
            size="sm"
            variant="outline"
            className="justify-self-start"
            onClick={() =>
              setRows((now) => {
                const last = now.at(-1);
                const atMs = last ? last.endMs : 0;
                return [
                  ...now,
                  { atMs, endMs: Math.min(durationMs || atMs + 2000, atMs + 2000), lines: [''] },
                ];
              })
            }
          >
            <PlusIcon aria-hidden="true" />
            {t('captions.add')}
          </Button>
          {problems.length > 0 && (
            <ul role="alert" className="grid list-disc gap-1 ps-5 text-destructive">
              {problems.map((problem) => (
                <li key={`${problem.kind}-${problem.index}`}>
                  <Message text={t(`captions.problem.${problem.kind}`, { n: problem.index + 1 })} />
                </li>
              ))}
            </ul>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" className="me-auto" onClick={() => void exportSrt()}>
            {t('captions.export')}
          </Button>
          <Button variant="outline" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button disabled={problems.some((problem) => problem.blocks)} onClick={save}>
            {t('captions.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
