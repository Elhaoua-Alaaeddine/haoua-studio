import {
  type Caption,
  clipCaptions,
  isBaseLanguage,
  type Language,
  type LanguageId,
  plainText,
  shareByLength,
} from '@haoua/course-format';
import { type ClipSource, type StoredClip, segmentText } from './clips';
import type { CourseDoc } from './course-doc';
import { type Pause, replaceCutRecording, snapMarks } from './pauses';
import { courseNaming, readRecordingName, recordingCodes } from './recordings';
import { codePrefix, type Segment } from './script';
import { readVariantSettings } from './variants';

/**
 * Importing the audio we already have (stage AF, ADR 0046). Our recordings are made from the
 * reviewed script before Haoua sees it, named loosely by slide and language, and split however
 * whoever recorded them chose. A forgiving matcher reads each file's slide, language and label;
 * the author checks and corrects them in a review table; then each slide's files play one after
 * another, the slide's parts of the script spread across them by length.
 */

/** Which slide a file names: by the script's own number, or the intro. */
export type AudioSlide = { kind: 'slide' | 'question'; number: number } | { kind: 'intro' };

export interface AudioName {
  slide: AudioSlide | null;
  language: LanguageId | null;
  /** What else the name says, such as a speaker or a part number: "narrator 2". */
  label: string;
  /** The first number in the label, which puts a slide's files in order. */
  order: number | null;
  /**
   * Session 3 on 0.8.6 (ADR 0052): the version the name gives, such as "v2" or "final", which
   * is neither part of the label nor a part number. Null when it gives none.
   */
  version: AudioVersion | null;
}

/** A version in a file's name: its words as written, and how recent it is. */
export interface AudioVersion {
  words: string;
  /** Higher is newer: a number for "v2", above them "new" and "updated", "final" highest. */
  rank: number;
}

const NEWER_WORDS = new Set(['new', 'updated', 'جديد', 'الجديد', 'محدث', 'المحدث']);
const FINAL_WORDS = new Set(['final', 'نهائي', 'النهائي']);
const VERSION_WORDS = new Set(['v', 'ver', 'version', 'نسخة', 'النسخة']);
/** Above any version number a name will have. */
const NEWER_RANK = 10_000;
const FINAL_RANK = 20_000;

/** Takes the version words out of a name's words: "v 2", "version 3", "final", "new"… */
function takeVersion(words: string[]): { rest: string[]; version: AudioVersion | null } {
  const rest: string[] = [];
  let version = null as AudioVersion | null;
  for (let i = 0; i < words.length; i++) {
    const word = words[i] as string;
    const next = words[i + 1];
    if (VERSION_WORDS.has(word) && next !== undefined && /^\d+$/.test(next)) {
      version = { words: `${word === 'v' ? 'v' : `${word} `}${next}`, rank: Number(next) };
      i++;
    } else if (FINAL_WORDS.has(word)) {
      version = { words: word, rank: FINAL_RANK };
    } else if (NEWER_WORDS.has(word)) {
      version = { words: word, rank: Math.max(version?.rank ?? 0, NEWER_RANK) };
    } else rest.push(word);
  }
  return { rest, version };
}

const ENGLISH = new Set([
  'eng',
  'en',
  'english',
  'انجليزي',
  'إنجليزي',
  'الانجليزي',
  'الإنجليزي',
  'انجليزية',
  'إنجليزية',
  'الانجليزية',
  'الإنجليزية',
]);
const ARABIC = new Set(['arb', 'ar', 'arabic', 'عربي', 'العربي', 'عربية', 'العربية']);
const SLIDE_WORDS = new Set(['slide', 'شريحة', 'الشريحة']);
const QUESTION_WORDS = new Set(['q', 'question', 'سؤال', 'السؤال']);
const INTRO_WORDS = new Set(['intro', 'introduction', 'مقدمة', 'المقدمة']);

/**
 * A file name as words: without its extension, lower case, Western digits, with spaces for
 * hyphens, underscores and dots, between letters and the digits next to them ("Slide6-" is
 * "slide 6"), and where a capital starts a word in a name written together ("SlideIntro" is
 * "slide intro").
 */
export function audioWords(fileName: string): string[] {
  return fileName
    .replace(/\.[^.\\/]+$/, '')
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .toLowerCase()
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[-_.,()[\]]+/g, ' ')
    .replace(/(\p{L})(\d)/gu, '$1 $2')
    .replace(/(\d)(\p{L})/gu, '$1 $2')
    .split(/\s+/)
    .filter(Boolean);
}

/** What a file's name says, as far as it can be read. */
export function readAudioName(fileName: string): AudioName {
  const words = audioWords(fileName);
  const english = words.filter((word) => ENGLISH.has(word));
  const arabic = words.filter((word) => ARABIC.has(word));
  const language: LanguageId | null =
    english.length && !arabic.length ? 'en' : arabic.length && !english.length ? 'ar' : null;
  let rest = words.filter((word) => !ENGLISH.has(word) && !ARABIC.has(word));
  let slide: AudioSlide | null = null;
  for (let i = 0; i < rest.length && !slide; i++) {
    const word = rest[i] as string;
    const next = rest[i + 1];
    const number = next !== undefined && /^\d+$/.test(next) ? Number(next) : null;
    if (number !== null && (SLIDE_WORDS.has(word) || QUESTION_WORDS.has(word))) {
      slide = { kind: SLIDE_WORDS.has(word) ? 'slide' : 'question', number };
      rest = [...rest.slice(0, i), ...rest.slice(i + 2)];
    } else if (INTRO_WORDS.has(word)) {
      // "Intro", "Intro Slide" or "Slide Intro" (Session 3 finding 3): the word "slide" on
      // either side is part of the name, not a label.
      slide = { kind: 'intro' };
      const before = i > 0 && SLIDE_WORDS.has(rest[i - 1] as string) ? 1 : 0;
      const after = rest[i + 1] && SLIDE_WORDS.has(rest[i + 1] as string) ? 1 : 0;
      rest = [...rest.slice(0, i - before), ...rest.slice(i + 1 + after)];
    }
  }
  const versioned = takeVersion(rest);
  rest = versioned.rest;
  const label = rest.join(' ');
  const number = rest.find((word) => /^\d+$/.test(word));
  return {
    slide,
    language,
    label,
    order: number === undefined ? null : Number(number),
    version: versioned.version,
  };
}

/** A slide's key in the matcher: "S4", "Q2" or "INTRO". */
const keyOf = (slide: AudioSlide) =>
  slide.kind === 'intro' ? 'INTRO' : `${slide.kind === 'slide' ? 'S' : 'Q'}${slide.number}`;

/**
 * The course's slides by the script's own numbers: from each slide's heading in the script
 * ("Slide 4", "Q2"), else from its parts' codes (S04, Q02); and the intro, the first slide whose
 * heading or title says Intro or Introduction (in English or Arabic), wherever in it: "Intro",
 * "Slide Intro", "Slide 1 - Introduction".
 */
export function audioSlideKeys(course: CourseDoc): Map<string, string> {
  const keys = new Map<string, string>();
  for (const slideId of course.slideIds()) {
    const heading = course.scriptHeading(slideId);
    const fromHeading = heading ? readAudioName(heading).slide : null;
    const prefix = course
      .segments(slideId)
      .map((segment) => codePrefix(segment.code))
      .find(Boolean);
    const fromCode = prefix ? /^([SQ])(\d+)$/i.exec(prefix) : null;
    const key = fromHeading
      ? keyOf(fromHeading)
      : fromCode
        ? `${(fromCode[1] as string).toUpperCase()}${Number(fromCode[2])}`
        : null;
    if (key && !keys.has(key)) keys.set(key, slideId);
    const title = course.slide(slideId).get('title') as { get?(key: string): unknown } | undefined;
    const titled = (language: Language) =>
      typeof title?.get === 'function' ? String(title.get(language) ?? '') : '';
    const words = audioWords(`${heading ?? ''} ${titled('en')} ${titled('ar')}`);
    if (!keys.has('INTRO') && words.some((word) => INTRO_WORDS.has(word))) {
      keys.set('INTRO', slideId);
    }
  }
  return keys;
}

// Remembered corrections ----------------------------------------------------------------------

/**
 * What the author corrected on earlier imports, kept in the project (stage AF): a slide, and
 * the layer (a reveal) a file plays on, by the file's name without its language, so the other
 * language's file follows; a language by the whole name; and the files removed from the
 * import, by the whole name, so importing the folder again doesn't offer them (Session 3
 * finding 1).
 */
export interface AudioMemory {
  slides: Record<string, string>;
  /** A layer's ID, or "" for the slide itself. */
  layers: Record<string, string>;
  languages: Record<string, LanguageId>;
  removed: Record<string, true>;
  /**
   * Session 3 on 0.8.6: older versions the author brought back, by the whole name, so they
   * aren't removed for a newer version again.
   */
  kept: Record<string, true>;
}

const slideKey = (fileName: string) =>
  audioWords(fileName)
    .filter((word) => !ENGLISH.has(word) && !ARABIC.has(word))
    .join(' ');
const languageKey = (fileName: string) => audioWords(fileName).join(' ');

export function readAudioMemory(course: CourseDoc): AudioMemory {
  const stored = course.roots.meta.get('audioMemory') as Partial<AudioMemory> | undefined;
  return {
    slides: { ...(stored?.slides ?? {}) },
    layers: { ...(stored?.layers ?? {}) },
    languages: { ...(stored?.languages ?? {}) },
    removed: { ...(stored?.removed ?? {}) },
    kept: { ...(stored?.kept ?? {}) },
  };
}

// Planning ------------------------------------------------------------------------------------

export interface AudioFile {
  path: string;
  name: string;
  /** Bytes, and when it last changed (ms since 1970): with the name, whether it changed. */
  size: number;
  modified: number;
}

export interface AudioRow extends AudioFile {
  slideId: string | null;
  /**
   * The slide's layer it plays on, such as a click-to-reveal layer with its own recording; null
   * for the slide itself.
   */
  layerId: string | null;
  language: LanguageId | null;
  label: string;
  /** Its place among its slide's files in its language, from 1. */
  order: number;
  /**
   * How it was matched: its name, our own code (a recording list's name, to its parts), the
   * author's earlier correction, or not at all.
   */
  how: 'name' | 'code' | 'remembered' | 'none';
  /** For a name in our own code: the parts it records. */
  codes?: string[];
  /**
   * For a scenario video slide whose voices the studio doesn't record (stage AE): not placed,
   * and not shown in the review table (Session 3 finding 2).
   */
  forScenarioVideo: boolean;
  /** Removed from the import by the author, now or on an earlier import: not placed. */
  removed?: boolean;
  /**
   * Session 3 on 0.8.6: removed because it is an older version of this file, for the same
   * slide and language ("Slide 5 - ARB - v2.wav").
   */
  replacedBy?: string;
  /** Importing again: the recording already placed from a file of this name, and whether the file changed. */
  existing?: { clipId: string; changed: boolean };
  /** Session 3 on 0.8.6: the version its name gives. */
  version?: AudioVersion;
}

/**
 * Reads a folder's files into the review table: each file's slide, language, label and order,
 * as its name says, as the author corrected before, or by our own code. Changes nothing.
 */
export function planAudioImport(course: CourseDoc, files: readonly AudioFile[]): AudioRow[] {
  const keys = audioSlideKeys(course);
  const fileWords = courseFileWords(course);
  const naming = courseNaming(course.addedLanguages());
  const memory = readAudioMemory(course);
  const slides = course.slideIds();
  const rows = [...files]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((file): AudioRow => {
      const name = withCourseWords(readAudioName(file.name), fileWords);
      const remembered = memory.slides[slideKey(file.name)];
      let slideId = remembered && slides.includes(remembered) ? remembered : null;
      let how: AudioRow['how'] = slideId ? 'remembered' : 'none';
      let codes: string[] | undefined;
      let language = memory.languages[languageKey(file.name)] ?? name.language;
      // A recording list's name (S04_03_en) goes to its parts, as before.
      const coded = readRecordingName(file.name, naming);
      if (!slideId && coded) {
        for (const candidate of slides) {
          const found = recordingCodes(coded, course.segments(candidate));
          if (found.length) {
            slideId = candidate;
            codes = found;
            language = coded.language;
            how = 'code';
            break;
          }
        }
      }
      if (!slideId && name.slide) {
        slideId = keys.get(keyOf(name.slide)) ?? null;
        if (slideId) how = 'name';
      }
      // A reveal's own recording: by its code's layer, or as the author sent it before.
      const layers = slideId ? course.layerIds(slideId) : [];
      const coded0 = codes?.[0];
      const codedLayer = coded0
        ? course.segments(slideId as string).find((segment) => segment.code === coded0)?.layerId
        : null;
      const rememberedLayer = memory.layers[slideKey(file.name)];
      const layerId =
        codedLayer && layers.includes(codedLayer)
          ? codedLayer
          : rememberedLayer && layers.includes(rememberedLayer)
            ? rememberedLayer
            : null;
      return {
        ...file,
        slideId,
        layerId,
        language,
        label: name.label,
        order: name.order ?? 0,
        ...(name.version ? { version: name.version } : {}),
        how,
        ...(codes ? { codes } : {}),
        forScenarioVideo: !!slideId && !course.inRecordingList(slideId),
        ...(memory.removed[languageKey(file.name)] ? { removed: true } : {}),
      };
    })
    // Files for a scenario video are the video team's: not offered at all (finding 2).
    .filter((row) => !row.forScenarioVideo);
  return orderRows(olderVersions(markExisting(course, orderRows(rows)), memory));
}

/**
 * Session 3 on 0.8.6 (ADR 0052): files for the same slide, layer and language whose names differ
 * only by a version ("v2", "final", "new", "updated"). The highest version is kept, a tie going
 * to the file changed last; the others are removed, each saying which replaced it, unless the
 * author brought it back before. A recording placed from an older one is replaced by the newer.
 */
function olderVersions(rows: AudioRow[], memory: AudioMemory): AudioRow[] {
  const groups = new Map<string, AudioRow[]>();
  for (const row of rows) {
    if (!row.slideId || !row.language || row.removed) continue;
    const key = `${row.slideId}:${row.layerId ?? ''}:${row.language}:${row.label}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const changes = new Map<AudioRow, AudioRow>();
  for (const group of groups.values()) {
    const versions = new Set(group.map((row) => row.version?.words ?? ''));
    if (versions.size < 2) continue;
    const rank = (row: AudioRow) => row.version?.rank ?? 0;
    const newest = [...group].sort(
      (a, b) => rank(b) - rank(a) || b.modified - a.modified || a.name.localeCompare(b.name),
    )[0] as AudioRow;
    const older = group.filter(
      (row) =>
        (row.version?.words ?? '') !== (newest.version?.words ?? '') &&
        !memory.kept[languageKey(row.name)],
    );
    const placed = older.find((row) => row.existing)?.existing;
    for (const row of older) {
      const { existing: _existing, ...rest } = row;
      changes.set(row, { ...rest, removed: true, replacedBy: newest.name });
    }
    // The newer file takes the place of the recording the older one made.
    if (placed && !newest.existing) {
      changes.set(newest, { ...newest, existing: { clipId: placed.clipId, changed: true } });
    }
  }
  return rows.map((row) => changes.get(row) ?? row);
}

/**
 * Dialects and added languages (ADR 0053): the words in file names the author set for each
 * language: English's and Arabic's, each added language's (URD) and each dialect's (EMI, UAE),
 * by word as `audioWords` writes it.
 */
export function courseFileWords(course: CourseDoc): Map<string, LanguageId> {
  const words = new Map<string, LanguageId>();
  const add = (word: string, id: LanguageId) => {
    for (const each of audioWords(word)) words.set(each, id);
  };
  const settings = readVariantSettings(course.roots.settings);
  for (const [language, word] of Object.entries(settings.fileWords ?? {})) {
    if (word) add(word, language);
  }
  for (const language of course.addedLanguages())
    if (language.fileWord) add(language.fileWord, language.id);
  for (const variant of settings.variants ?? [])
    if (variant.fileWord) add(variant.fileWord, variant.id);
  return words;
}

/**
 * A name read again with the course's own file words: one of them sets the language, a
 * dialect's over its parent's ("Slide 5 - ARB - EMI" is Emirati), an added language's over
 * English's or Arabic's, and isn't part of the label.
 */
export function withCourseWords(
  name: AudioName,
  words: ReadonlyMap<string, LanguageId>,
): AudioName {
  if (words.size === 0) return name;
  const label = name.label.split(' ').filter(Boolean);
  const found = label.map((word) => words.get(word)).filter((id): id is LanguageId => !!id);
  if (found.length === 0) return name;
  const variant = found.find((id) => id.includes('-')) ?? found.find((id) => !isBaseLanguage(id));
  const rest = label.filter((word) => !words.has(word));
  const number = rest.find((word) => /^\d+$/.test(word));
  return {
    ...name,
    language: variant ?? (name.language && found.length === 0 ? name.language : (found[0] ?? null)),
    label: rest.join(' '),
    order: number === undefined ? null : Number(number),
  };
}

/**
 * Puts each slide's files in order, in each language: those with a number in their name first,
 * by that number, then the others by label. Each row's order becomes its place, from 1.
 */
export function orderRows(rows: readonly AudioRow[]): AudioRow[] {
  const placeOf = new Map<AudioRow, number>();
  const groups = new Map<string, AudioRow[]>();
  for (const row of rows) {
    if (!row.slideId || !row.language || row.removed) continue;
    const key = `${row.slideId}:${row.layerId ?? ''}:${row.language}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  for (const group of groups.values()) {
    const numbered = (row: AudioRow) => (/\d/.test(row.label) ? 0 : 1);
    [...group]
      .sort(
        (a, b) =>
          numbered(a) - numbered(b) ||
          a.order - b.order ||
          a.label.localeCompare(b.label) ||
          a.name.localeCompare(b.name),
      )
      .forEach((row, index) => {
        placeOf.set(row, index + 1);
      });
  }
  return rows.map((row) => ({ ...row, order: placeOf.get(row) ?? row.order }));
}

/** Importing again: a file a recording on its slide was imported from, and whether it changed. */
function markExisting(course: CourseDoc, rows: AudioRow[]): AudioRow[] {
  return rows.map((row) => {
    if (!row.slideId || !row.language) return row;
    const clip = course
      .clips(row.slideId)
      .find(
        (candidate) =>
          candidate.language === row.language &&
          candidate.source?.name.toLowerCase() === row.name.toLowerCase(),
      );
    if (!clip?.source) return row;
    const changed = clip.source.size !== row.size || clip.source.modified !== row.modified;
    const base = course.baseLayerId(row.slideId);
    return {
      ...row,
      layerId: clip.layerId === base ? null : clip.layerId,
      existing: { clipId: clip.id, changed },
    };
  });
}

/**
 * Slides with audio, placed or to be placed, in only one language: a dialect's counts as its
 * language's, an added language's as its own (ADR 0053).
 */
export function oneLanguageSlides(
  course: CourseDoc,
  rows: readonly AudioRow[],
): Array<{ slideId: string; language: LanguageId }> {
  const parents = new Map(course.variants().map((variant) => [variant.id, variant.parent]));
  const languages = new Map<string, Set<LanguageId>>();
  const add = (slideId: string, language: LanguageId) =>
    languages.set(
      slideId,
      new Set([...(languages.get(slideId) ?? []), parents.get(language) ?? language]),
    );
  for (const row of rows) {
    if (row.slideId && row.language && !row.forScenarioVideo && !row.removed) {
      add(row.slideId, row.language);
    }
  }
  for (const slideId of languages.keys()) {
    for (const clip of course.clips(slideId)) add(slideId, clip.language);
  }
  return [...languages].flatMap(([slideId, found]) =>
    found.size === 1 ? [{ slideId, language: [...found][0] as LanguageId }] : [],
  );
}

// Placing -------------------------------------------------------------------------------------

/**
 * A slide's parts heard on the slide, spread across its recordings in one language by the
 * length of their text: each part goes in the recording its estimated start falls in, and its
 * start there is marked, for the author to drag to the voice.
 */
export function spreadParts(
  segments: readonly Segment[],
  language: LanguageId,
  durations: readonly number[],
  /** The layer the recordings play on: its parts are the ones heard there. Null: the slide. */
  layerId: string | null = null,
): Array<Pick<StoredClip, 'codes' | 'marks'>> {
  const parts = segments.filter(
    (segment) => segment.layerId === layerId && plainText(segmentText(segment, language)).trim(),
  );
  const total = durations.reduce((sum, ms) => sum + ms, 0);
  const starts = shareByLength(
    parts.map((segment) => plainText(segmentText(segment, language)).length),
    total,
  );
  const offsets: number[] = [];
  durations.reduce((at, ms) => {
    offsets.push(at);
    return at + ms;
  }, 0);
  const inClip = parts.map((_, index) => {
    const at = starts[index] ?? 0;
    let clip = 0;
    for (let i = 0; i < offsets.length; i++) if (at >= (offsets[i] ?? 0)) clip = i;
    return clip;
  });
  return durations.map((_, clip) => {
    const mine = parts.flatMap((segment, index) =>
      inClip[index] === clip
        ? [{ code: segment.code, at: (starts[index] ?? 0) - (offsets[clip] ?? 0) }]
        : [],
    );
    return {
      codes: mine.map((part) => part.code),
      marks: mine.length > 1 ? mine.slice(1).map((part) => Math.round(part.at)) : null,
    };
  });
}

/**
 * The captions of a slide's parts heard on the slide, spread across its recordings in one
 * language by length, whatever the parts' boundaries: each recording's share, timed from its
 * own start, a caption cut at the recording it ends in.
 */
export function spreadCaptions(
  segments: readonly Segment[],
  language: LanguageId,
  durations: readonly number[],
  layerId: string | null = null,
): Caption[][] {
  const text = segments
    .filter((segment) => segment.layerId === layerId)
    .map((segment) => plainText(segmentText(segment, language)).replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' ');
  const total = durations.reduce((sum, ms) => sum + ms, 0);
  const all = text ? clipCaptions([{ code: '', atMs: 0, text }], total) : [];
  let offset = 0;
  return durations.map((ms) => {
    const start = offset;
    const end = offset + ms;
    offset = end;
    return all
      .filter((caption) => caption.atMs >= start && caption.atMs < end)
      .map((caption) => ({
        atMs: caption.atMs - start,
        endMs: Math.min(caption.endMs, end) - start,
        lines: caption.lines,
      }));
  });
}

export interface PlacedAudio {
  row: AudioRow;
  /** The converted file in the project, as it is named there, and its length. */
  asset: string;
  name: string;
  durationMs: number;
  /** Session 3 on 0.8.6: the pauses FFmpeg found in it, when it could. */
  pauses?: readonly Pause[];
}

export interface AudioPlacement {
  added: string[];
  /** Recordings whose file was replaced by a changed one, and what moved because of it. */
  replaced: ReplacedAudio[];
  /** Slides whose new files went after recordings the author had already timed. */
  appended: string[];
  /**
   * Session 3 on 0.8.6 (ADR 0052): the script parts' starts moved to a pause in the voice, and
   * those that found none close enough and stayed where their length put them.
   */
  snapped: number;
  unsnapped: number;
}

const sourceOf = (row: AudioRow): ClipSource => ({
  name: row.name,
  size: row.size,
  modified: row.modified,
});

/**
 * Places the reviewed files, in one step: a changed file replaces the recording it came from;
 * on a slide with no recordings in its language, its files play one after another in their
 * order, the slide's parts spread across them; a recording list's files go to their parts.
 */
export function placeAudio(course: CourseDoc, placed: readonly PlacedAudio[]): AudioPlacement {
  return course.transact(() => {
    const result: AudioPlacement = {
      added: [],
      replaced: [],
      appended: [],
      snapped: 0,
      unsnapped: 0,
    };
    const pausesOf = new Map(placed.map((item) => [item.asset, item.pauses ?? []]));
    const groups = new Map<string, PlacedAudio[]>();
    for (const item of placed) {
      const { row } = item;
      if (!row.slideId || !row.language || row.forScenarioVideo || row.removed) continue;
      if (row.existing) {
        const file = {
          asset: item.asset,
          name: item.name,
          durationMs: item.durationMs,
          source: sourceOf(row),
        };
        // A cut recording (Session 3 on 0.8.6) takes the new file in all its parts.
        if (course.clip(row.existing.clipId).part) {
          const cut = replaceCutRecording(course, row.existing.clipId, file, item.pauses ?? []);
          result.replaced.push({
            clipId: row.existing.clipId,
            deltaMs: cut.deltaMs,
            moved: [],
            stretched: true,
            toCheck: cut.toCheck,
          });
        } else result.replaced.push(replaceClipAudio(course, row.existing.clipId, file));
        continue;
      }
      if (row.how === 'code' && row.codes) {
        result.added.push(...placeCoded(course, item));
        continue;
      }
      const key = `${row.slideId}:${row.layerId ?? ''}:${row.language}`;
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    for (const group of groups.values()) {
      const [{ row }] = group as [PlacedAudio];
      const slideId = row.slideId as string;
      const language = row.language as LanguageId;
      // The slide itself, or the layer (a reveal) the author sent its files to.
      const target =
        row.layerId && course.layerIds(slideId).includes(row.layerId) ? row.layerId : null;
      const base = target ?? course.baseLayerId(slideId);
      const before = course
        .clips(slideId)
        .filter((clip) => clip.language === language && clip.layerId === base);
      const ordered = [...group].sort((a, b) => a.row.order - b.row.order);
      // The author's timing stays: new files go after recordings already timed by hand.
      const timed = before.some((clip) => clip.marks !== null || clip.captions);
      let at = before.reduce((end, clip) => Math.max(end, clip.startMs + clip.durationMs), 0);
      const ids = ordered.map((item) => {
        const id = course.addClip({
          slideId,
          layerId: base,
          language,
          asset: item.asset,
          name: item.name,
          startMs: at,
          durationMs: item.durationMs,
          codes: [],
          marks: null,
          ...(item.row.label ? { label: item.row.label } : {}),
          source: sourceOf(item.row),
        });
        at += item.durationMs;
        return id;
      });
      result.added.push(...ids);
      if (timed) {
        result.appended.push(slideId);
        continue;
      }
      // The parts heard there, spread across all its recordings in this language.
      const clips = course
        .clips(slideId)
        .filter((clip) => clip.language === language && clip.layerId === base)
        .sort((a, b) => a.startMs - b.startMs);
      const spread = spreadParts(
        course.segments(slideId),
        language,
        clips.map((clip) => clip.durationMs),
        target,
      );
      // With several recordings, the captions are spread across all of them by length too, so
      // none is left without: each keeps its share, for the caption editor.
      const shares =
        clips.length > 1
          ? spreadCaptions(
              course.segments(slideId),
              language,
              clips.map((clip) => clip.durationMs),
              target,
            )
          : [];
      clips.forEach((clip, index) => {
        const parts = spread[index];
        if (!parts) return;
        // Each part's start moves to the nearest pause in this recording's voice.
        let marks = parts.marks;
        const pauses = pausesOf.get(clip.asset);
        if (marks && pauses?.length) {
          const snapped = snapMarks(marks, pauses, clip.durationMs);
          marks = snapped.marks;
          result.snapped += snapped.snapped;
          result.unsnapped += marks.length - snapped.snapped;
        } else if (marks) result.unsnapped += marks.length;
        course.updateClip(clip.id, {
          codes: parts.codes,
          marks,
          ...(shares[index] ? { captions: shares[index] } : {}),
        });
      });
    }
    return result;
  });
}

/** A recording list's file (ADR 0020), placed by its parts as before. */
function placeCoded(course: CourseDoc, item: PlacedAudio): string[] {
  const { row } = item;
  const slideId = row.slideId as string;
  const language = row.language as LanguageId;
  const codes = row.codes as string[];
  for (const clip of course.clips(slideId)) {
    if (clip.language === language && clip.codes.some((code) => codes.includes(code))) {
      course.removeClip(clip.id);
    }
  }
  const segments = course.segments(slideId);
  const layerId =
    segments.find((segment) => segment.code === codes[0])?.layerId ?? course.baseLayerId(slideId);
  const end = course
    .clips(slideId)
    .filter((clip) => clip.language === language && clip.layerId === layerId)
    .reduce((at, clip) => Math.max(at, clip.startMs + clip.durationMs), 0);
  return [
    course.addClip({
      slideId,
      layerId,
      language,
      asset: item.asset,
      name: item.name,
      startMs: end,
      durationMs: item.durationMs,
      codes,
      marks: null,
      source: sourceOf(row),
    }),
  ];
}

// Replacing -----------------------------------------------------------------------------------

export interface ReplacedAudio {
  clipId: string;
  /** How much longer (or, below 0, shorter) the new file is. */
  deltaMs: number;
  /** Recordings after it, on its layer in its language, that moved by that much. */
  moved: string[];
  /** Its marks or edited captions were stretched to its new length. */
  stretched: boolean;
  /** Session 3 on 0.8.6: a cut recording's parts, from 1, whose start found no pause. */
  toCheck?: number[];
}

/**
 * Puts another file in a recording, keeping the slide's timing where it can (stage AF): its
 * marks and edited captions stretch to the new length, and the recordings after it on its layer
 * in its language move by the difference, so they keep their gaps.
 */
export function replaceClipAudio(
  course: CourseDoc,
  clipId: string,
  file: { asset: string; name: string; durationMs: number; source?: ClipSource },
): ReplacedAudio {
  return course.transact(() => {
    const clip = course.clip(clipId);
    const ratio = clip.durationMs > 0 ? file.durationMs / clip.durationMs : 1;
    const stretch = (ms: number) => Math.round(ms * ratio);
    const deltaMs = file.durationMs - clip.durationMs;
    const end = clip.startMs + clip.durationMs;
    const after = course
      .clips(clip.slideId)
      .filter(
        (other) =>
          other.id !== clip.id &&
          other.layerId === clip.layerId &&
          other.language === clip.language &&
          other.startMs >= end - 1,
      );
    course.updateClip(clipId, {
      asset: file.asset,
      name: file.name,
      durationMs: file.durationMs,
      ...(file.source ? { source: file.source } : {}),
      ...(clip.marks ? { marks: clip.marks.map(stretch) } : {}),
      ...(clip.captions
        ? {
            captions: clip.captions.map(
              (caption): Caption => ({
                ...caption,
                atMs: stretch(caption.atMs),
                endMs: stretch(caption.endMs),
              }),
            ),
          }
        : {}),
    });
    if (deltaMs !== 0) {
      for (const other of after) {
        course.updateClip(other.id, { startMs: other.startMs + deltaMs });
      }
    }
    return {
      clipId,
      deltaMs,
      moved: deltaMs === 0 ? [] : after.map((other) => other.name),
      stretched: !!clip.marks || !!clip.captions,
    };
  });
}

/**
 * Remembers what the author corrected in the review table (stage AF), so the next import with
 * the same naming gets it right: the slide of each file moved to another one, or assigned; the
 * language of each file whose language was changed; the files removed from the import, and
 * those brought back.
 */
export function rememberAudio(
  course: CourseDoc,
  planned: readonly AudioRow[],
  reviewed: readonly AudioRow[],
): void {
  const memory = readAudioMemory(course);
  let changed = false;
  for (const row of reviewed) {
    const before = planned.find((candidate) => candidate.path === row.path);
    if (!before) continue;
    if (row.slideId && row.slideId !== before.slideId) {
      memory.slides[slideKey(row.name)] = row.slideId;
      changed = true;
    }
    // A file sent to a reveal (or back to the slide): its slide and layer, for next time.
    if (row.slideId && (row.layerId ?? null) !== (before.layerId ?? null)) {
      memory.slides[slideKey(row.name)] = row.slideId;
      memory.layers[slideKey(row.name)] = row.layerId ?? '';
      changed = true;
    }
    if (row.language && row.language !== before.language) {
      memory.languages[languageKey(row.name)] = row.language;
      changed = true;
    }
    if (!!row.removed !== !!before.removed) {
      if (row.removed) {
        memory.removed[languageKey(row.name)] = true;
        delete memory.kept[languageKey(row.name)];
      } else {
        delete memory.removed[languageKey(row.name)];
        // An older version brought back stays, next time too (Session 3 on 0.8.6).
        if (before.replacedBy) memory.kept[languageKey(row.name)] = true;
      }
      changed = true;
    }
  }
  if (changed) course.transact(() => course.roots.meta.set('audioMemory', memory));
}
