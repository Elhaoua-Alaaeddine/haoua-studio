import {
  type AddedLanguage,
  LANGUAGES,
  type Language,
  type LanguageId,
  ownValue,
  plainText,
  type RichText,
} from '@haoua/course-format';
import defaults from './recording-names.json';
import type { Segment } from './script';
import type { SheetTable } from './translation-table';

/**
 * Recording file names (stage N, ADR 0020). Ours are `S04_03_en.mp3` for one segment,
 * `S04_02-03_en.mp3` for a range and `S04_en.mp3` for a whole slide. The patterns live in
 * `recording-names.json`, so the voice studio's own naming can be added there later without
 * changing code.
 */
export interface RecordingNaming {
  extensions: string[];
  /** Each language's words in names: English's and Arabic's, and added languages' (ADR 0053). */
  languages: Record<Language, string[]> & { [id: LanguageId]: string[] | undefined };
  patterns: string[];
  recordingList: { pattern: string; extension: string };
}

export const RECORDING_NAMING: RecordingNaming = {
  extensions: defaults.extensions,
  languages: defaults.languages,
  patterns: defaults.patterns,
  recordingList: defaults.recordingList,
};

/**
 * Added languages (ADR 0053): the naming with each added language's words too, its code first
 * (`S04_03_ur`, as the recording list names it), then its file word (`S04_03_URD`).
 */
export function courseNaming(
  added: readonly Pick<AddedLanguage, 'id' | 'fileWord'>[],
  naming: RecordingNaming = RECORDING_NAMING,
): RecordingNaming {
  if (added.length === 0) return naming;
  const languages = { ...naming.languages };
  for (const language of added) {
    languages[language.id] = [
      ...new Set([language.id, language.fileWord].filter(Boolean).map((w) => w.toLowerCase())),
    ];
  }
  return { ...naming, languages };
}

/** What a file name says: whose recording it is. */
export interface RecordingName {
  /** The slide part of the codes, such as `S04`. */
  slide: string;
  /** The first and last segment numbers; both null for a whole slide. */
  from: number | null;
  to: number | null;
  language: LanguageId;
}

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The languages a naming knows, in the order their groups are numbered. */
function namingLanguages(naming: RecordingNaming): LanguageId[] {
  return Object.keys(naming.languages).filter((id) => naming.languages[id]?.length);
}

function compile(pattern: string, naming: RecordingNaming): RegExp {
  const words = (language: LanguageId) =>
    (naming.languages[language] ?? []).map(literal).sort((a, b) => b.length - a.length);
  // A group per language, numbered, as a language's code (zh-hans) can't name one.
  const lang = namingLanguages(naming)
    .map((language, index) => `(?<l${index}>${words(language).join('|')})`)
    .join('|');
  const tokens: Record<string, string> = {
    slide: '(?<slide>[A-Za-z]*\\d+)',
    slideNumber: '(?<slideNumber>\\d+)',
    n: '(?<n>\\d+)',
    to: '(?<to>\\d+)',
    lang: `(?:${lang})`,
  };
  const source = pattern
    .split(/(\{\w+\})/)
    .map((part) => {
      const token = /^\{(\w+)\}$/.exec(part)?.[1];
      return token && tokens[token] ? tokens[token] : literal(part);
    })
    .join('');
  return new RegExp(`^${source}$`, 'i');
}

/** The extension of a file name, lower case, without the dot. */
function extensionOf(name: string): string {
  return /\.([^.]+)$/.exec(name)?.[1]?.toLowerCase() ?? '';
}

/** What a recording's file name says, or null when it isn't a recording Haoua knows. */
export function readRecordingName(
  fileName: string,
  naming: RecordingNaming = RECORDING_NAMING,
): RecordingName | null {
  const extension = extensionOf(fileName);
  if (!naming.extensions.includes(extension)) return null;
  const base = fileName.slice(0, -(extension.length + 1));
  for (const pattern of naming.patterns) {
    const groups = compile(pattern, naming).exec(base)?.groups;
    if (!groups) continue;
    const slide =
      groups.slide ??
      (groups.slideNumber ? `S${String(Number(groups.slideNumber)).padStart(2, '0')}` : null);
    if (!slide) continue;
    const from = groups.n === undefined ? null : Number(groups.n);
    const to = groups.to === undefined ? from : Number(groups.to);
    if (from !== null && to !== null && to < from) continue;
    const languages = namingLanguages(naming);
    const index = languages.findIndex((_, at) => groups[`l${at}`] !== undefined);
    return { slide: slide.toUpperCase(), from, to, language: languages[index] ?? 'en' };
  }
  return null;
}

function codeParts(code: string): { slide: string; number: number } | null {
  const match = /^(.*)_(\d+)$/.exec(code);
  return match?.[1] && match[2]
    ? { slide: match[1].toUpperCase(), number: Number(match[2]) }
    : null;
}

/**
 * The segments a recording covers, in script order: one, a range, or every segment of the
 * slide. Empty when the course has none of them, or when a range has gaps.
 */
export function recordingCodes(name: RecordingName, segments: readonly Segment[]): string[] {
  const ofSlide = segments.filter((segment) => codeParts(segment.code)?.slide === name.slide);
  if (name.from === null || name.to === null) return ofSlide.map((segment) => segment.code);
  const wanted: string[] = [];
  for (let number = name.from; number <= name.to; number++) {
    const segment = ofSlide.find((candidate) => codeParts(candidate.code)?.number === number);
    if (!segment) return [];
    wanted.push(segment.code);
  }
  return wanted;
}

/** A segment's own words in an added language, as plain text. */
const ownText = (segment: Segment, id: LanguageId) =>
  plainText(ownValue<RichText>(segment.text, id) ?? []);

/** The file name the recording list asks for: `S04_03_en.mp3`. */
export function recordingFileName(
  code: string,
  language: LanguageId,
  naming: RecordingNaming = RECORDING_NAMING,
): string {
  const parts = /^(.*)_(\d+)$/.exec(code);
  const slide = parts?.[1] ?? code;
  const n = parts?.[2] ?? '';
  const base = naming.recordingList.pattern
    .replaceAll('{slide}', slide)
    .replaceAll('{slideNumber}', String(Number(/\d+/.exec(slide)?.[0] ?? 0)))
    .replaceAll('{n}', n)
    .replaceAll('{to}', n)
    .replaceAll('{lang}', naming.languages[language]?.[0] ?? language);
  return `${base}.${naming.recordingList.extension}`;
}

export interface RecordingListLabels {
  sheet: string;
  code: string;
  slide: string;
  /** Stage AD: the column with the slide's own heading in the script ("Slide 4"). */
  heading?: string;
  text: Record<Language, string>;
  file: Record<Language, string>;
  /**
   * Stage AC: what the file cell says for a segment with no text in that language, instead of
   * a file name the studio would record nothing for.
   */
  noText?: Record<Language, string>;
  /**
   * Added languages (ADR 0053): a text column and a file name column each, after English's and
   * Arabic's, with only its own words.
   */
  others?: ReadonlyArray<{
    id: LanguageId;
    text: string;
    file: string;
    noText?: string;
    rightToLeft: boolean;
  }>;
}

/**
 * The recording list for the voice studio (stage N): a row per segment, in course order,
 * with its code, its slide, its text in both languages and the file name to give each
 * recording.
 */
export function recordingListTable(
  slides: ReadonlyArray<{
    number: number;
    title: string;
    segments: readonly Segment[];
    /** Stage AD: the slide's heading in the script, so the studio finds each row. */
    heading?: string | null;
  }>,
  labels: RecordingListLabels,
  naming: RecordingNaming = RECORDING_NAMING,
): SheetTable {
  const cell = (text: string) => [{ text }];
  return {
    sheet: labels.sheet,
    columns: [
      { header: labels.code, width: 12 },
      { header: labels.slide, width: 24 },
      ...(labels.heading ? [{ header: labels.heading, width: 14 }] : []),
      ...LANGUAGES.map((language) => ({
        header: labels.text[language],
        width: 60,
        rightToLeft: language === 'ar',
      })),
      ...(labels.others ?? []).map((other) => ({
        header: other.text,
        width: 60,
        rightToLeft: other.rightToLeft,
      })),
      ...LANGUAGES.map((language) => ({ header: labels.file[language], width: 20 })),
      ...(labels.others ?? []).map((other) => ({ header: other.file, width: 20 })),
    ],
    rows: slides.flatMap((slide) =>
      slide.segments.map((segment) => [
        cell(segment.code),
        cell(slide.title ? `${slide.number}. ${slide.title}` : String(slide.number)),
        ...(labels.heading ? [cell(slide.heading ?? '')] : []),
        ...LANGUAGES.map((language) => cell(plainText(segment.text[language]))),
        ...(labels.others ?? []).map((other) => cell(ownText(segment, other.id))),
        ...LANGUAGES.map((language) =>
          cell(
            !plainText(segment.text[language]).trim() && labels.noText
              ? labels.noText[language]
              : recordingFileName(segment.code, language, naming),
          ),
        ),
        ...(labels.others ?? []).map((other) =>
          cell(
            !ownText(segment, other.id).trim() && other.noText !== undefined
              ? other.noText
              : recordingFileName(segment.code, other.id, naming),
          ),
        ),
      ]),
    ),
  };
}
