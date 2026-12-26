import {
  type AudioClip,
  type CourseObject,
  type CuePoint,
  type Layer,
  parentLanguage,
  plainText,
  resolveLayerTiming,
  segmentStartMs,
} from '@haoua/course-format';
import { timedMoves } from '@haoua/player/render';
import {
  cutAt,
  joinWithNext,
  moveClipToLayer,
  nextPart,
  type Pause,
  proposedCuts,
  recordingParts,
  segmentText,
  splitClip,
} from '@haoua/schema';
import { FileAudioIcon, Link2Icon, PauseIcon, PlayIcon, PlusIcon, SquareIcon } from 'lucide-react';
import {
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Button } from '../components/ui/button';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from '../components/ui/context-menu';
import { InfoTip } from '../components/ui/info-tip';
import { useEditor } from '../editor/editor-context';
import { isSplitKey, isTyping, SPLIT_KEYS } from '../editor/shortcuts';
import { t } from '../i18n';
import { cn } from '../lib/utils';
import { CaptionsDialog } from '../properties/CaptionsDialog';
import { addRecordings, isSoundFile, replaceRecording } from '../recordings/recordings';
import { languageName } from '../translation/LanguageToggle';
import { MoveToLayerDialog, type OfferedCut, SplitDialog } from './CutDialogs';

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
  | { kind: 'clip'; clipId: string; x: number; value: number }
  | { kind: 'mark'; clipId: string; index: number; x: number; value: number }
  | { kind: 'scrub' };

/** What a drag shows while it lasts, before it is committed. */
interface Live {
  objectId?: string;
  cueId?: string;
  startMs?: number;
  endMs?: number | null;
  durationMs?: number;
  atMs?: number;
  clipId?: string;
  /** A segment mark being dragged, by its index in the clip. */
  markIndex?: number;
}

/** A clip as a drag shows it: moved, or with one of its segment marks moved. */
function liveClip(clip: AudioClip, live: Live): AudioClip {
  if (live.markIndex !== undefined && live.atMs !== undefined) {
    const at = live.atMs;
    const index = live.markIndex;
    return {
      ...clip,
      segments: clip.segments.map((segment, i) =>
        i === index ? { ...segment, atMs: at } : segment,
      ),
    };
  }
  return live.startMs !== undefined ? { ...clip, startMs: live.startMs } : clip;
}

/** How far a segment mark can go: between its neighbours, at least `MIN` from each. */
function markRange(clip: AudioClip, index: number): [number, number] {
  const before = clip.segments[index - 1]?.atMs ?? 0;
  const after = clip.segments[index + 1]?.atMs ?? clip.durationMs;
  return [before + MIN, after - MIN];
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
  const {
    current,
    course,
    slideId,
    layerId,
    selection,
    select,
    commit,
    playhead,
    setPlayhead,
    editingLanguage,
    assetUrl,
    platform,
    notify,
  } = useEditor();
  // Stage AF: the recording whose captions are being edited.
  const [captioning, setCaptioning] = useState<string | null>(null);
  // Session 3 on 0.8.6 (ADR 0052): a recording being cut at pauses, or a part being moved.
  const [splitting, setSplitting] = useState<{
    clipId: string;
    cuts: OfferedCut[];
    found: Pause[] | null;
  } | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  // Session 3 on 0.8.7: the recording last clicked or focused, which S and Ctrl+B split.
  const [selectedClip, setSelectedClip] = useState<string | null>(null);
  const slide = current.slides.find((candidate) => candidate.id === slideId);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [playing, setPlaying] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const frame = useRef<number | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const region = useRef<HTMLElement>(null);

  const stored = slide ? layerOf(slide, layerId) : null;
  const isBase = !!slide && stored?.id === slide.base.id;
  // As it plays in the language being edited: tied objects follow that language's audio.
  const layer =
    slide && stored
      ? resolveLayerTiming(stored, editingLanguage, isBase ? slide.durationMs : undefined)
      : null;
  const clips: AudioClip[] = (layer?.audio ?? [])
    // In a dialect, its own recordings (ADR 0053).
    .filter((clip) => clip.language === editingLanguage)
    .map((clip) => (live?.clipId === clip.id ? liveClip(clip, live) : clip));
  const durationMs = Math.max(
    live?.durationMs ?? layer?.durationMs ?? 5000,
    ...clips.map((clip) => clip.startMs + clip.durationMs),
  );
  const cues: CuePoint[] = (layer?.cuePoints ?? []).map((cue) =>
    live?.cueId === cue.id && live.atMs !== undefined ? { ...cue, atMs: live.atMs } : cue,
  );

  // Stage AF (ADR 0046): another file in a recording, keeping the slide's timing where it can.
  const replaceWith = async (clipId: string, path: string) => {
    const result = await replaceRecording(platform, course, clipId, path, commit);
    if (result.text) notify(result.text, result.problem ? 'problem' : 'info');
  };
  const replaceFrom = async (clipId: string) => {
    const path = await platform.pickAudioFile();
    if (path) await replaceWith(clipId, path);
  };

  // Cutting a recording (Session 3 on 0.8.6, ADR 0052). Its pauses were found when it was
  // imported; one imported before has them found now, and kept with the cut.
  const pausesOf = async (clipId: string): Promise<{ pauses: Pause[]; found: Pause[] | null }> => {
    const asset = current.assets.find((each) => each.key === course.clip(clipId).asset);
    if (asset?.pauses) return { pauses: asset.pauses, found: null };
    try {
      const found = await platform.findPauses(course.clip(clipId).asset);
      return { pauses: found, found };
    } catch {
      return { pauses: [], found: null };
    }
  };
  const keepPauses = (clipId: string, found: Pause[] | null) => {
    if (!found) return;
    const asset = current.assets.find((each) => each.key === course.clip(clipId).asset);
    if (asset) course.registerAsset({ ...asset, pauses: found.map(([a, b]) => [a, b]) });
  };
  const splitHere = async (clip: AudioClip) => {
    const at = (playhead ?? -1) - clip.startMs;
    if (at <= 0 || at >= clip.durationMs) {
      notify(t('audio.noPlayhead'), 'problem');
      return;
    }
    const { pauses, found } = await pausesOf(clip.id);
    const cut = cutAt(course.clip(clip.id), at, pauses);
    commit(() =>
      course.transact(() => {
        keepPauses(clip.id, found);
        splitClip(course, clip.id, [cut]);
      }),
    );
    notify(
      t('audio.splitHereDone', { name: clip.name, at: ((clip.startMs + cut) / 1000).toFixed(1) }),
    );
  };
  const splitAtPauses = async (clip: AudioClip) => {
    const { pauses, found } = await pausesOf(clip.id);
    const stored = course.clip(clip.id);
    const segments = course.segments(stored.slideId);
    const later = clip.segments.slice(1);
    const cuts = proposedCuts(stored, segments, pauses).map((atMs) => {
      // The words of the script part that starts nearest the cut.
      const nearest = [...later].sort(
        (a, b) => Math.abs(a.atMs - atMs) - Math.abs(b.atMs - atMs),
      )[0];
      const segment = segments.find((each) => each.code === nearest?.code);
      const text = segment ? plainText(segmentText(segment, clip.language)).trim() : '';
      return { atMs, words: text.length > 40 ? `${text.slice(0, 40)}…` : text };
    });
    setSplitting({ clipId: clip.id, cuts, found });
  };
  // Add audio… (Session 3 finding 4): the plain way in, with no matching or checks. On this
  // timeline, in the language being edited, at the playhead.
  const addAudio = async (paths: readonly string[]) => {
    if (!slide || !stored || paths.length === 0) return;
    const result = await addRecordings(
      platform,
      course,
      {
        slideId: slide.id,
        layerId: stored.id,
        language: editingLanguage,
        startMs: playhead ?? 0,
        languageName: languageName(current, editingLanguage),
      },
      paths,
      commit,
    );
    if (result.text) notify(result.text, result.problem ? 'problem' : 'info');
  };
  const addFrom = async () => {
    const path = await platform.pickAudioFile();
    if (path) await addAudio([path]);
  };
  // A sound file dropped from Explorer onto a recording replaces its audio; elsewhere on the
  // timeline, sound files are added at the playhead.
  const onDroppedOnClip = useRef<(paths: string[], at: { x: number; y: number }) => void>(() => {});
  onDroppedOnClip.current = (paths, at) => {
    const under = document.elementFromPoint(at.x, at.y);
    const target = under?.closest<HTMLElement>('[data-clip-id]');
    const sounds = paths.filter(isSoundFile);
    if (target?.dataset.clipId && sounds[0]) void replaceWith(target.dataset.clipId, sounds[0]);
    else if (under?.closest('[data-timeline-drop]') && sounds.length) void addAudio(sounds);
  };
  useEffect(
    () => platform.onFilesDropped((paths, at) => onDroppedOnClip.current(paths, at)),
    [platform],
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
    // The language's recordings play along, from the playhead (stage N).
    const from = playhead ?? 0;
    const sounds: HTMLAudioElement[] = [];
    const stops: ReturnType<typeof setTimeout>[] = [];
    const timers = clips.flatMap((clip) => {
      if (clip.startMs + clip.durationMs <= from) return [];
      const offset = Math.max(0, from - clip.startMs);
      const play = () => {
        const sound = new Audio(assetUrl(clip.asset));
        // A part of a cut recording plays its own stretch of the file (Session 3 on 0.8.6).
        sound.currentTime = ((clip.fromMs ?? 0) + offset) / 1000;
        sounds.push(sound);
        void sound.play().catch(() => {});
        if (clip.fromMs !== undefined) {
          stops.push(setTimeout(() => sound.pause(), clip.durationMs - offset));
        }
      };
      return [setTimeout(play, Math.max(0, clip.startMs - from))];
    });
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      for (const timer of [...timers, ...stops]) clearTimeout(timer);
      for (const sound of sounds) sound.pause();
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

  /**
   * New timing for an object, in the language being edited. One tied to a segment keeps
   * following it: its offset from the segment changes, so the other language moves with its
   * own recording.
   */
  const commitTiming = (object: CourseObject, range: CourseObject['timeline']) => {
    course.setTiming(address(object.id), range);
    const tied = object.startsWith;
    const heard = tied ? segmentStartMs(layer, tied.segment, editingLanguage) : null;
    if (tied && heard !== null) {
      course.setStartsWith(address(object.id), {
        segment: tied.segment,
        offsetMs: range.startMs - heard,
      });
    }
  };

  /** Sets where a clip's segment starts; the others keep theirs. */
  const setMark = (clip: AudioClip, index: number, atMs: number) => {
    const [low, high] = markRange(clip, index);
    const marks = clip.segments.slice(1).map((segment) => segment.atMs);
    marks[index - 1] = Math.max(low, Math.min(high, atMs));
    course.updateClip(clip.id, { marks });
  };

  /** Where a dragged time lands: the nearest other edge, cue point or the playhead. */
  const snap = (value: number, skip: string | null, alt: boolean) => {
    if (alt) return value;
    const targets = [
      0,
      durationMs,
      ...cues.map((cue) => cue.atMs),
      ...(playhead !== null ? [playhead] : []),
    ];
    for (const clip of clips) {
      targets.push(clip.startMs, clip.startMs + clip.durationMs);
      for (const segment of clip.segments) targets.push(clip.startMs + segment.atMs);
    }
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
    } else if (drag.kind === 'clip') {
      setLive({
        clipId: drag.clipId,
        startMs: Math.max(0, snap(drag.value + delta, null, event.altKey)),
      });
    } else if (drag.kind === 'mark') {
      const clip = clips.find((candidate) => candidate.id === drag.clipId);
      if (!clip) return;
      const [low, high] = markRange(clip, drag.index);
      setLive({
        clipId: drag.clipId,
        markIndex: drag.index,
        atMs: Math.max(low, Math.min(high, drag.value + delta)),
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
        } else if (drag.kind === 'clip' && live.startMs !== undefined) {
          course.updateClip(drag.clipId, { startMs: live.startMs });
        } else if (drag.kind === 'mark' && live.atMs !== undefined) {
          const clip = (layer.audio ?? []).find((candidate) => candidate.id === drag.clipId);
          if (clip) setMark(clip, drag.index, live.atMs);
        } else if (drag.kind === 'move' || drag.kind === 'start' || drag.kind === 'end') {
          const object = layer.objects.find((candidate) => candidate.id === drag.objectId);
          if (object) commitTiming(object, timing(object));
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
        commit(() => commitTiming(object, { startMs, endMs: null }));
        return;
      }
      const by = step(event);
      if (by === null) return;
      const end = endMs ?? durationMs;
      commit(() => {
        if (part === 'move') {
          const start = Math.max(0, startMs + by);
          commitTiming(object, {
            startMs: start,
            endMs: endMs === null ? null : start + (end - startMs),
          });
        } else if (part === 'start') {
          commitTiming(object, {
            startMs: Math.max(0, Math.min(end - MIN, startMs + by)),
            endMs,
          });
        } else {
          commitTiming(object, {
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

  // S or Ctrl+B with the timeline focused: the selected recording, else the one under the
  // playhead, is split at the playhead (Session 3 on 0.8.7). Text fields keep their S. With
  // nothing selected, only the recordings shown count (this layer, the language being edited);
  // if that still leaves more than one, nothing is split.
  const onTimelineKey = (event: KeyboardEvent) => {
    if (isTyping(event.target) || !isSplitKey(event)) return;
    event.preventDefault();
    const selected = clips.find((each) => each.id === selectedClip);
    if (selected) {
      void splitHere(selected);
      return;
    }
    const at = playhead ?? -1;
    const under = clips.filter((each) => at > each.startMs && at < each.startMs + each.durationMs);
    if (under.length === 1 && under[0]) void splitHere(under[0]);
    else notify(t(under.length ? 'audio.whichToSplit' : 'audio.noRecordingToSplit'), 'problem');
  };

  // Any click on the timeline (the ruler, an empty track, a recording) gives it the keyboard
  // straight away, so S and Ctrl+B work right after it (before 0.8.8). Dragging stops the
  // browser moving the focus itself, and the ruler and tracks can't take it, so it is moved
  // here, before the drag starts: to what was clicked if it takes the keyboard, else to the
  // timeline as a whole.
  const takeKeyboard = (event: ReactPointerEvent) => {
    const own = (event.target as HTMLElement).closest<HTMLElement>(
      'input, textarea, select, button, [contenteditable], [tabindex]',
    );
    const into = own && region.current?.contains(own) ? own : region.current;
    if (into && document.activeElement !== into) into.focus({ preventScroll: true });
  };

  return (
    <section
      ref={region}
      tabIndex={-1}
      aria-label={t('timeline.region')}
      data-timeline-drop=""
      className="flex min-w-0 flex-1 flex-col bg-background outline-none"
      onPointerDownCapture={takeKeyboard}
      onKeyDown={onTimelineKey}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      {/* A container: when the timeline is narrow, Cue point and Add audio… show as icons with
          their tooltips, so the title keeps room (Session 3). */}
      <div className="@container flex min-w-0 items-center gap-1 overflow-hidden border-b px-2 py-1">
        {/* Narrow, as at 150% beside five tabs: just "Timeline", the layer being picked beside it. */}
        {/* The short word is generated content, so the heading's text stays the full title. */}
        <h2
          className="min-w-0 truncate px-1 font-medium text-sm @max-[30rem]:before:content-[attr(data-short)]"
          data-short={t('timeline.region')}
          title={t(isBase ? 'timeline.titleSlide' : 'timeline.titleLayer', { layer: layer.name })}
        >
          <span className="@max-[30rem]:hidden">
            {t(isBase ? 'timeline.titleSlide' : 'timeline.titleLayer', { layer: layer.name })}
          </span>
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
          <span className="@max-[36rem]:sr-only">{t('timeline.addCue')}</span>
        </Button>
        <Button size="sm" variant="ghost" onClick={() => void addFrom()} title={t('audio.addHint')}>
          <FileAudioIcon aria-hidden="true" />
          <span className="@max-[36rem]:sr-only">{t('audio.add')}</span>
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

          {clips.length > 0 && (
            <div className="contents">
              <div className="truncate border-b px-2 py-1 font-medium text-xs">
                {t('timeline.audio', {
                  language: languageName(current, editingLanguage),
                })}
              </div>
              <div className="relative h-7 border-b" style={{ width }}>
                {clips.map((clip) => (
                  <ClipBar
                    key={clip.id}
                    clip={clip}
                    onReplace={() => void replaceFrom(clip.id)}
                    onCaptions={() => setCaptioning(clip.id)}
                    onRemove={() => commit(() => course.removeClip(clip.id))}
                    onSplitHere={() => void splitHere(clip)}
                    selected={clip.id === selectedClip}
                    onSelect={() => setSelectedClip(clip.id)}
                    onSplitPauses={() => void splitAtPauses(clip)}
                    onMove={() => setMoving(clip.id)}
                    canMove={slide.layers.length > 0}
                    onJoin={() => {
                      if (commit(() => joinWithNext(course, clip.id))) {
                        notify(t('audio.joined', { name: clip.name }));
                      }
                    }}
                    canJoin={!!nextPart(course, course.clip(clip.id))}
                    partLabel={(() => {
                      const parts = recordingParts(course, course.clip(clip.id));
                      const n = parts.findIndex((part) => part.id === clip.id) + 1;
                      return parts.length > 1
                        ? t('audio.part', { name: clip.name, n, count: parts.length })
                        : clip.name;
                    })()}
                    durationMs={durationMs}
                    onPointerDown={(event) =>
                      begin(event, {
                        kind: 'clip',
                        clipId: clip.id,
                        x: event.clientX,
                        value: clip.startMs,
                      })
                    }
                    onKey={(event) => {
                      if (event.key === 'Delete') {
                        event.preventDefault();
                        commit(() => course.removeClip(clip.id));
                        return;
                      }
                      const by = step(event);
                      if (by !== null)
                        commit(() =>
                          course.updateClip(clip.id, { startMs: Math.max(0, clip.startMs + by) }),
                        );
                    }}
                    onMarkPointerDown={(event, index) =>
                      begin(event, {
                        kind: 'mark',
                        clipId: clip.id,
                        index,
                        x: event.clientX,
                        value: clip.segments[index]?.atMs ?? 0,
                      })
                    }
                    onMarkKey={(event, index) => {
                      const by = step(event);
                      const at = clip.segments[index]?.atMs;
                      if (by !== null && at !== undefined)
                        commit(() => setMark(clip, index, at + by));
                    }}
                  />
                ))}
              </div>
            </div>
          )}
          {rows.length === 0 && (
            <p className="col-span-2 px-3 py-2 text-muted-foreground text-sm">
              {t('timeline.empty')}
            </p>
          )}
          {rows.map((object) => {
            const { startMs, endMs } = timing(object);
            // Moves along its paths that the timeline starts (stage R), under its bar.
            const moves = (layer ? timedMoves(layer) : []).flatMap((move) => {
              const path = object.paths?.find((p) => p.id === move.pathId);
              return move.objectId === object.id && path ? [{ ...move, path }] : [];
            });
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
                    title={
                      object.startsWith
                        ? t('timeline.tied', { segment: object.startsWith.segment })
                        : undefined
                    }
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
                    {object.startsWith && (
                      <Link2Icon
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 end-2 my-auto size-3 text-primary"
                      />
                    )}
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
                  </div>
                  {/* The bar's ends, beside it rather than inside: each its own 24 px target. */}
                  {(['start', 'end'] as const).map((edge) => (
                    <span
                      key={edge}
                      role="slider"
                      tabIndex={0}
                      aria-label={t(edge === 'start' ? 'timeline.appears' : 'timeline.disappears', {
                        name: object.name,
                      })}
                      aria-valuemin={0}
                      aria-valuemax={durationMs}
                      aria-valuenow={edge === 'start' ? startMs : end}
                      aria-valuetext={edge === 'start' ? seconds(startMs) : until}
                      className="absolute top-0.5 bottom-0.5 flex w-6 cursor-ew-resize justify-center rounded-sm outline-none ring-primary focus-visible:ring-2"
                      // Within the row, so no part hides under the names beside it.
                      style={{ left: Math.max(0, px(edge === 'start' ? startMs : end) - 12) }}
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
                    >
                      <span aria-hidden="true" className="h-full w-1.5 rounded-sm bg-primary" />
                    </span>
                  ))}
                  {moves.map(({ path, atMs }) => (
                    <span
                      key={`${path.id}-${atMs}`}
                      data-path-mark={path.id}
                      title={t('timeline.path', { name: path.name, at: seconds(atMs) })}
                      className="pointer-events-none absolute bottom-0.5 h-1 rounded-full bg-green-600"
                      style={{ left: px(atMs), width: Math.max(4, px(path.durationMs)) }}
                    />
                  ))}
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
          className="shrink-0 cursor-ew-resize whitespace-nowrap rounded border px-2 py-0.5 outline-none focus-visible:ring-2"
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
        {/* One line, so a narrow timeline (150% scaling) keeps its rows (stage AC). */}
        <InfoTip about={t('timeline.title')} text={t('timeline.help')} />
      </div>
      {(() => {
        const clip = clips.find((candidate) => candidate.id === captioning);
        return clip ? (
          <CaptionsDialog
            title={t('audio.captionsTitle', { name: clip.name })}
            language={parentLanguage(current, clip.language)}
            languageId={clip.language}
            languageNamed={languageName(current, clip.language)}
            captions={clip.captions}
            videoUrl={assetUrl(clip.asset)}
            durationMs={clip.durationMs}
            offsetMs={clip.fromMs ?? 0}
            name={clip.name.replace(/\.[^.]+$/, '')}
            onSave={(captions) => course.updateClip(clip.id, { captions })}
            onClose={() => setCaptioning(null)}
          />
        ) : null;
      })()}
      {splitting && (
        <SplitDialog
          name={course.clip(splitting.clipId).name}
          cuts={splitting.cuts}
          onSplit={(cuts) => {
            const parts = commit(() =>
              course.transact(() => {
                keepPauses(splitting.clipId, splitting.found);
                return splitClip(course, splitting.clipId, cuts);
              }),
            );
            notify(
              t('audio.splitDone', {
                name: course.clip(splitting.clipId).name,
                count: parts.length,
              }),
            );
          }}
          onClose={() => setSplitting(null)}
        />
      )}
      {moving &&
        (() => {
          const clip = course.clip(moving);
          const layers = [slide.base, ...slide.layers]
            .filter((each) => each.id !== clip.layerId)
            .map((each) => ({
              id: each.id,
              name: each.id === slide.base.id ? t('audio.onSlide') : each.name,
            }));
          return (
            <MoveToLayerDialog
              name={clip.name}
              layers={layers}
              onMove={(target) => {
                commit(() => moveClipToLayer(course, moving, target));
                notify(
                  t('audio.movedTo', {
                    name: clip.name,
                    layer: layers.find((each) => each.id === target)?.name ?? '',
                  }),
                );
              }}
              onClose={() => setMoving(null)}
            />
          );
        })()}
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

/**
 * A recording on the audio row (stage N): drag or arrow keys to move it, Delete to take it
 * off the slide. Each segment after the first has a mark where it starts, estimated from its
 * text until the author moves it; the captions and anything tied to the segment follow.
 */
function ClipBar({
  clip,
  durationMs,
  onPointerDown,
  onKey,
  onMarkPointerDown,
  onMarkKey,
  onReplace,
  onCaptions,
  onRemove,
  onSplitHere,
  onSplitPauses,
  onMove,
  canMove,
  onJoin,
  canJoin,
  partLabel,
  selected,
  onSelect,
}: {
  clip: AudioClip;
  durationMs: number;
  /** Stage AF: Replace audio…, Edit captions… and Remove, in its right-click menu. */
  onReplace(): void;
  onCaptions(): void;
  onRemove(): void;
  /** Session 3 on 0.8.6 (ADR 0052): cutting it, moving a part, joining parts. */
  onSplitHere(): void;
  onSplitPauses(): void;
  onMove(): void;
  canMove: boolean;
  onJoin(): void;
  canJoin: boolean;
  /** Its name, and which part it is of a cut recording. */
  partLabel: string;
  /** Session 3 on 0.8.7: the recording S and Ctrl+B split, last clicked or focused. */
  selected: boolean;
  onSelect(): void;
  onPointerDown(event: ReactPointerEvent): void;
  onKey(event: KeyboardEvent): void;
  onMarkPointerDown(event: ReactPointerEvent, index: number): void;
  onMarkKey(event: KeyboardEvent, index: number): void;
}) {
  const end = clip.startMs + clip.durationMs;
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          data-clip-id={clip.id}
          role="slider"
          tabIndex={0}
          aria-label={t('timeline.clip', { name: partLabel })}
          aria-valuemin={0}
          aria-valuemax={durationMs}
          aria-valuenow={clip.startMs}
          aria-valuetext={t('timeline.barValue', { from: seconds(clip.startMs), to: seconds(end) })}
          title={t('timeline.clipHint', { name: clip.name })}
          data-selected={selected || undefined}
          className={cn(
            'absolute top-1 bottom-1 flex cursor-grab items-center overflow-hidden rounded-sm bg-emerald-500/30 outline-none ring-emerald-700 focus-visible:ring-2',
            selected && 'ring-1',
          )}
          style={{ left: px(clip.startMs), width: Math.max(4, px(clip.durationMs)) }}
          onFocus={onSelect}
          onPointerDown={(event) => {
            onSelect();
            onPointerDown(event);
          }}
          onKeyDown={onKey}
        >
          <span className="pointer-events-none truncate px-1 text-[10px]" dir="ltr">
            {clip.name}
          </span>
          {clip.segments.map((segment, index) =>
            index === 0 ? null : (
              <span
                key={segment.code}
                role="slider"
                tabIndex={0}
                aria-label={t('timeline.mark', { code: segment.code })}
                aria-valuemin={0}
                aria-valuemax={clip.durationMs}
                aria-valuenow={segment.atMs}
                aria-valuetext={seconds(clip.startMs + segment.atMs)}
                title={t('timeline.markHint', { code: segment.code })}
                className="absolute inset-y-0 w-1 cursor-ew-resize bg-emerald-700 outline-none focus-visible:ring-2"
                style={{ left: px(segment.atMs) }}
                onPointerDown={(event) => onMarkPointerDown(event, index)}
                onKeyDown={(event) => {
                  event.stopPropagation();
                  onMarkKey(event, index);
                }}
              />
            ),
          )}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onSelect={onReplace}>{t('audio.replace')}</ContextMenuItem>
        <ContextMenuItem onSelect={onCaptions}>{t('audio.editCaptions')}</ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={onSplitHere}>
          {t('audio.splitHere')}
          <ContextMenuShortcut>{SPLIT_KEYS}</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem onSelect={onSplitPauses}>{t('audio.splitPauses')}</ContextMenuItem>
        <ContextMenuItem onSelect={onMove} disabled={!canMove}>
          {t('audio.moveToLayer')}
        </ContextMenuItem>
        <ContextMenuItem onSelect={onJoin} disabled={!canJoin}>
          {t('audio.join')}
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={onRemove}>{t('audio.remove')}</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
