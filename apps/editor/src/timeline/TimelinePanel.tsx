import type { CourseObject, CuePoint, Layer } from '@haoua/course-format';
import { PauseIcon, PlayIcon, PlusIcon, SquareIcon } from 'lucide-react';
import {
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Button } from '../components/ui/button';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { cn } from '../lib/utils';

/** Pixels per second of timeline. */
const SCALE = 80;
/** Snapping reaches this far, in pixels; Alt turns it off, as on the stage. */
const SNAP_PX = 8;
const STEP = 100;
const BIG_STEP = 1000;
const MIN = 100;

export function seconds(ms: number): string {
  return t('timeline.seconds', { value: (ms / 1000).toFixed(1) });
}

const px = (ms: number) => (ms / 1000) * SCALE;
const ms = (pixels: number) => Math.round(((pixels / SCALE) * 1000) / 10) * 10;

type Drag =
  | {
      kind: 'move' | 'start' | 'end';
      objectId: string;
      x: number;
      startMs: number;
      endMs: number;
      open: boolean;
    }
  | { kind: 'duration'; x: number; value: number }
  | { kind: 'cue'; cueId: string; x: number; value: number }
  | { kind: 'scrub' };

/** What a drag shows while it lasts, before it is committed. */
interface Live {
  objectId?: string;
  cueId?: string;
  startMs?: number;
  endMs?: number | null;
  durationMs?: number;
  atMs?: number;
}

function layerOf(slide: { base: Layer; layers: Layer[] }, layerId: string): Layer {
  return [slide.base, ...slide.layers].find((layer) => layer.id === layerId) ?? slide.base;
}

/**
 * The timeline (stage L, ADR 0018), as in Storyline: a row per object of the layer being
 * edited, top of the stack first, with a bar for when it shows and marks for its entrance and
 * exit; a playhead to scrub and play the slide on the stage; the timeline's end and its cue
 * points. Bars, their ends, the end and cue points can be dragged, snapping to each other and
 * the playhead (Alt for none), or moved with the arrow keys: 0.1 s, or 1 s with Shift.
 */
export function TimelinePanel() {
  const { current, course, slideId, layerId, selection, select, commit, playhead, setPlayhead } =
    useEditor();
  const slide = current.slides.find((candidate) => candidate.id === slideId);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [playing, setPlaying] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const frame = useRef<number | null>(null);
  const track = useRef<HTMLDivElement>(null);

  const layer = slide ? layerOf(slide, layerId) : null;
  const isBase = !!slide && layer?.id === slide.base.id;
  const durationMs =
    live?.durationMs ??
    (slide && layer ? (isBase ? slide.durationMs : (layer.durationMs ?? 5000)) : 5000);
  const cues: CuePoint[] = (layer?.cuePoints ?? []).map((cue) =>
    live?.cueId === cue.id && live.atMs !== undefined ? { ...cue, atMs: live.atMs } : cue,
  );

  // Playing moves the playhead in real time, from where it is, and stops at the end.
  // biome-ignore lint/correctness/useExhaustiveDependencies: starts from the playhead once, not on every frame
  useEffect(() => {
    if (!playing) return;
    const begin = performance.now() - (playhead ?? 0);
    const tick = (now: number) => {
      const at = now - begin;
      if (at >= durationMs) {
        setPlayhead(durationMs);
        setPlaying(false);
        return;
      }
      setPlayhead(at);
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, [playing, durationMs, setPlayhead]);

  if (!slide || !layer) return null;
  const rows = [...layer.objects].reverse();
  const width = px(durationMs) + 120;

  const timing = (object: CourseObject) =>
    live?.objectId === object.id
      ? {
          startMs: live.startMs ?? object.timeline.startMs,
          endMs: live.endMs === undefined ? object.timeline.endMs : live.endMs,
        }
      : object.timeline;

  const address = (objectId: string) => ({ slideId: slide.id, layerId: layer.id, objectId });

  /** Where a dragged time lands: the nearest other edge, cue point or the playhead. */
  const snap = (value: number, skip: string | null, alt: boolean) => {
    if (alt) return value;
    const targets = [
      0,
      durationMs,
      ...cues.map((cue) => cue.atMs),
      ...(playhead !== null ? [playhead] : []),
    ];
    for (const object of layer.objects) {
      if (object.id === skip) continue;
      targets.push(object.timeline.startMs, object.timeline.endMs ?? durationMs);
    }
    let best = value;
    let distance = SNAP_PX;
    for (const target of targets) {
      const away = Math.abs(px(target) - px(value));
      if (away < distance) {
        best = target;
        distance = away;
      }
    }
    return best;
  };

  const onPointerMove = (event: ReactPointerEvent) => {
    if (!drag) return;
    if (drag.kind === 'scrub') {
      const box = track.current?.getBoundingClientRect();
      if (box) setPlayhead(Math.max(0, Math.min(durationMs, ms(event.clientX - box.left))));
      return;
    }
    const delta = ms(event.clientX - drag.x);
    if (drag.kind === 'duration') {
      setLive({ durationMs: Math.max(MIN, drag.value + delta) });
    } else if (drag.kind === 'cue') {
      setLive({
        cueId: drag.cueId,
        atMs: Math.max(0, snap(drag.value + delta, null, event.altKey)),
      });
    } else {
      const length = drag.endMs - drag.startMs;
      if (drag.kind === 'move') {
        const start = Math.max(0, snap(drag.startMs + delta, drag.objectId, event.altKey));
        setLive({
          objectId: drag.objectId,
          startMs: start,
          endMs: drag.open ? null : start + length,
        });
      } else if (drag.kind === 'start') {
        const start = Math.max(
          0,
          Math.min(drag.endMs - MIN, snap(drag.startMs + delta, drag.objectId, event.altKey)),
        );
        setLive({ objectId: drag.objectId, startMs: start });
      } else {
        const end = Math.max(
          drag.startMs + MIN,
          snap(drag.endMs + delta, drag.objectId, event.altKey),
        );
        setLive({ objectId: drag.objectId, endMs: end });
      }
    }
  };

  const onPointerUp = () => {
    if (drag && live) {
      commit(() => {
        if (drag.kind === 'duration' && live.durationMs !== undefined) {
          course.setTimelineDuration(slide.id, layer.id, live.durationMs);
        } else if (drag.kind === 'cue' && live.atMs !== undefined) {
          course.updateCuePoint(slide.id, layer.id, drag.cueId, { atMs: live.atMs });
        } else if (drag.kind !== 'scrub' && drag.kind !== 'duration' && drag.kind !== 'cue') {
          const object = layer.objects.find((candidate) => candidate.id === drag.objectId);
          if (object) course.setTiming(address(object.id), timing(object));
        }
      });
    }
    setDrag(null);
    setLive(null);
  };

  const begin = (event: ReactPointerEvent, next: Drag) => {
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    setPlaying(false);
    setDrag(next);
  };

  /** Arrow keys: 0.1 s, or 1 s with Shift. */
  const step = (event: KeyboardEvent): number | null => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return null;
    event.preventDefault();
    const amount = event.shiftKey ? BIG_STEP : STEP;
    return event.key === 'ArrowRight' ? amount : -amount;
  };

  const keyBar =
    (object: CourseObject, part: 'move' | 'start' | 'end') => (event: KeyboardEvent) => {
      const { startMs, endMs } = object.timeline;
      if (part === 'end' && event.key === 'End') {
        event.preventDefault();
        commit(() => course.setTiming(address(object.id), { startMs, endMs: null }));
        return;
      }
      const by = step(event);
      if (by === null) return;
      const end = endMs ?? durationMs;
      commit(() => {
        if (part === 'move') {
          const start = Math.max(0, startMs + by);
          course.setTiming(address(object.id), {
            startMs: start,
            endMs: endMs === null ? null : start + (end - startMs),
          });
        } else if (part === 'start') {
          course.setTiming(address(object.id), {
            startMs: Math.max(0, Math.min(end - MIN, startMs + by)),
            endMs,
          });
        } else {
          course.setTiming(address(object.id), {
            startMs,
            endMs: Math.max(startMs + MIN, end + by),
          });
        }
      });
    };

  const addCue = () => {
    const id = commit(() => course.addCuePoint(slide.id, layer.id, playhead ?? 0));
    setRenaming(id);
  };

  return (
    <section
      aria-label={t('timeline.region')}
      className="flex min-w-0 flex-1 flex-col bg-background"
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div className="flex items-center gap-1 border-b px-2 py-1">
        <h2 className="px-1 font-medium text-sm">
          {t(isBase ? 'timeline.titleSlide' : 'timeline.titleLayer', { layer: layer.name })}
        </h2>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={t(playing ? 'timeline.pause' : 'timeline.play')}
          aria-pressed={playing}
          onClick={() => {
            if (!playing && (playhead === null || playhead >= durationMs)) setPlayhead(0);
            setPlaying((now) => !now);
          }}
        >
          {playing ? <PauseIcon aria-hidden="true" /> : <PlayIcon aria-hidden="true" />}
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={t('timeline.stop')}
          title={t('timeline.stopHint')}
          disabled={playhead === null}
          onClick={() => {
            setPlaying(false);
            setPlayhead(null);
          }}
        >
          <SquareIcon aria-hidden="true" />
        </Button>
        <span role="status" className="min-w-28 px-1 text-muted-foreground text-xs tabular-nums">
          {t('timeline.position', { at: seconds(playhead ?? 0), end: seconds(durationMs) })}
        </span>
        <Button size="sm" variant="ghost" onClick={addCue} title={t('timeline.addCueHint')}>
          <PlusIcon aria-hidden="true" />
          {t('timeline.addCue')}
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <div
          className="grid grid-cols-[10rem_auto]"
          style={{ minWidth: `calc(10rem + ${width}px)` }}
        >
          {/* The ruler: click or drag to move the playhead; cue points sit on it. */}
          <div className="sticky top-0 z-10 border-b bg-background" />
          <div
            ref={track}
            className="relative sticky top-0 z-10 h-7 cursor-pointer border-b bg-background"
            style={{ width }}
            onPointerDown={(event) => {
              const box = event.currentTarget.getBoundingClientRect();
              setPlayhead(Math.max(0, Math.min(durationMs, ms(event.clientX - box.left))));
              begin(event, { kind: 'scrub' });
            }}
          >
            {Array.from({ length: Math.floor(durationMs / 1000) + 2 }, (_, second) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: one tick per second
                key={second}
                aria-hidden="true"
                className="absolute top-0 h-2 border-s ps-0.5 text-[10px] text-muted-foreground"
                style={{ left: px(second * 1000) }}
              >
                {second}
              </span>
            ))}
            {cues.map((cue) => (
              <CueMarker
                key={cue.id}
                cue={cue}
                renaming={renaming === cue.id}
                onRename={(name) => {
                  setRenaming(null);
                  if (name !== null)
                    commit(() => course.updateCuePoint(slide.id, layer.id, cue.id, { name }));
                }}
                onStartRename={() => setRenaming(cue.id)}
                onDelete={() => commit(() => course.removeCuePoint(slide.id, layer.id, cue.id))}
                onKey={(event) => {
                  const by = step(event);
                  if (by !== null)
                    commit(() =>
                      course.updateCuePoint(slide.id, layer.id, cue.id, {
                        atMs: Math.max(0, cue.atMs + by),
                      }),
                    );
                }}
                onPointerDown={(event) =>
                  begin(event, { kind: 'cue', cueId: cue.id, x: event.clientX, value: cue.atMs })
                }
              />
            ))}
          </div>

          {rows.length === 0 && (
            <p className="col-span-2 px-3 py-2 text-muted-foreground text-sm">
              {t('timeline.empty')}
            </p>
          )}
          {rows.map((object) => {
            const { startMs, endMs } = timing(object);
            const end = endMs ?? durationMs;
            const picked = selection.includes(object.id);
            const entrance = object.animations.find((spec) => spec.kind === 'entrance');
            const exit = object.animations.find((spec) => spec.kind === 'exit');
            const until = endMs === null ? t('timeline.toTheEnd') : seconds(endMs);
            return (
              <div key={object.id} className="contents">
                <button
                  type="button"
                  className={cn(
                    'truncate border-b px-2 py-1 text-start text-xs hover:bg-accent',
                    picked && 'bg-accent font-medium',
                  )}
                  onClick={() => select([object.id])}
                >
                  {object.name}
                </button>
                <div className="relative h-7 border-b" style={{ width }}>
                  <div
                    role="slider"
                    tabIndex={0}
                    aria-label={t('timeline.bar', { name: object.name })}
                    aria-valuemin={0}
                    aria-valuemax={durationMs}
                    aria-valuenow={startMs}
                    aria-valuetext={t('timeline.barValue', { from: seconds(startMs), to: until })}
                    className={cn(
                      'absolute top-1 bottom-1 cursor-grab rounded-sm bg-primary/25 outline-none ring-primary focus-visible:ring-2',
                      picked && 'bg-primary/45',
                    )}
                    style={{ left: px(startMs), width: Math.max(4, px(end - startMs)) }}
                    onKeyDown={keyBar(object, 'move')}
                    onFocus={() => select([object.id])}
                    onPointerDown={(event) =>
                      begin(event, {
                        kind: 'move',
                        objectId: object.id,
                        x: event.clientX,
                        startMs,
                        endMs: end,
                        open: endMs === null,
                      })
                    }
                  >
                    {entrance && (
                      <span
                        aria-hidden="true"
                        title={t(`timeline.effect.${entrance.effect}`)}
                        className="absolute inset-y-0 start-0 w-2 bg-primary/70"
                        style={{ width: Math.min(px(entrance.durationMs), px(end - startMs)) }}
                      />
                    )}
                    {exit && endMs !== null && (
                      <span
                        aria-hidden="true"
                        title={t(`timeline.effect.${exit.effect}`)}
                        className="absolute inset-y-0 end-0 bg-primary/70"
                        style={{ width: Math.min(px(exit.durationMs), px(end - startMs)) }}
                      />
                    )}
                    {(['start', 'end'] as const).map((edge) => (
                      <span
                        key={edge}
                        role="slider"
                        tabIndex={0}
                        aria-label={t(
                          edge === 'start' ? 'timeline.appears' : 'timeline.disappears',
                          { name: object.name },
                        )}
                        aria-valuemin={0}
                        aria-valuemax={durationMs}
                        aria-valuenow={edge === 'start' ? startMs : end}
                        aria-valuetext={edge === 'start' ? seconds(startMs) : until}
                        className={cn(
                          'absolute inset-y-0 w-1.5 cursor-ew-resize bg-primary outline-none focus-visible:ring-2',
                          edge === 'start' ? 'start-0' : 'end-0',
                        )}
                        onKeyDown={(event) => {
                          event.stopPropagation();
                          keyBar(object, edge)(event);
                        }}
                        onPointerDown={(event) =>
                          begin(event, {
                            kind: edge,
                            objectId: object.id,
                            x: event.clientX,
                            startMs,
                            endMs: end,
                            open: endMs === null,
                          })
                        }
                      />
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {/* The playhead and the timeline's end, over every row. */}
        <div aria-hidden="true" className="pointer-events-none relative">
          {playhead !== null && (
            <div
              className="absolute -top-full w-px bg-red-600"
              style={{
                insetInlineStart: `calc(10rem + ${px(playhead)}px)`,
                height: 9999,
                top: -9999,
              }}
            />
          )}
        </div>
      </div>
      <div className="flex items-center gap-2 border-t px-2 py-1 text-xs">
        <span
          role="slider"
          tabIndex={0}
          aria-label={t('timeline.end')}
          aria-valuemin={MIN}
          aria-valuemax={600000}
          aria-valuenow={durationMs}
          aria-valuetext={seconds(durationMs)}
          className="cursor-ew-resize rounded border px-2 py-0.5 outline-none focus-visible:ring-2"
          onKeyDown={(event) => {
            const by = step(event);
            if (by !== null)
              commit(() => course.setTimelineDuration(slide.id, layer.id, durationMs + by));
          }}
          onPointerDown={(event) =>
            begin(event, { kind: 'duration', x: event.clientX, value: durationMs })
          }
        >
          {t('timeline.endLabel', { end: seconds(durationMs) })}
        </span>
        <span className="text-muted-foreground">{t('timeline.help')}</span>
      </div>
    </section>
  );
}

function CueMarker({
  cue,
  renaming,
  onRename,
  onStartRename,
  onDelete,
  onKey,
  onPointerDown,
}: {
  cue: CuePoint;
  renaming: boolean;
  onRename(name: string | null): void;
  onStartRename(): void;
  onDelete(): void;
  onKey(event: KeyboardEvent): void;
  onPointerDown(event: ReactPointerEvent): void;
}) {
  const [name, setName] = useState(cue.name);
  useEffect(() => setName(cue.name), [cue.name]);
  return (
    <div
      className="absolute top-0 flex h-7 -translate-x-1/2 flex-col items-center"
      style={{ left: px(cue.atMs) }}
    >
      {renaming ? (
        <input
          // biome-ignore lint/a11y/noAutofocus: a new cue point is named straight away
          autoFocus
          aria-label={t('timeline.cueName')}
          value={name}
          onPointerDown={(event) => event.stopPropagation()}
          onChange={(event) => setName(event.target.value)}
          onBlur={() => onRename(name)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') onRename(name);
            if (event.key === 'Escape') onRename(null);
          }}
          className="h-6 w-24 rounded border bg-background px-1 text-xs"
        />
      ) : (
        <span
          role="slider"
          tabIndex={0}
          aria-label={t('timeline.cue', { name: cue.name })}
          aria-valuemin={0}
          aria-valuemax={600000}
          aria-valuenow={cue.atMs}
          aria-valuetext={seconds(cue.atMs)}
          title={t('timeline.cueHint', { name: cue.name })}
          className="cursor-ew-resize rounded-sm bg-amber-500 px-1 text-[10px] text-white outline-none focus-visible:ring-2"
          onPointerDown={onPointerDown}
          onDoubleClick={onStartRename}
          onKeyDown={(event) => {
            if (event.key === 'F2') onStartRename();
            else if (event.key === 'Delete') onDelete();
            else onKey(event);
          }}
        >
          {cue.name}
        </span>
      )}
    </div>
  );
}
