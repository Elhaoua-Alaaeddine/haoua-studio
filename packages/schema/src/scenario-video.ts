import {
  type Caption,
  clipCaptions,
  isEmptyValue,
  type LanguageId,
  type LocalizedText,
  ownValue,
  plainText,
  type RichText,
  shareByLength,
} from '@haoua/course-format';
import type { YEntity } from './roots';
import type { Segment } from './script';

/**
 * Scenario video slides (stage AE, ADR 0045). A script's "Interactive scenario" slide is
 * usually a video of the scenario: it imports as a slide with an empty video place for the video
 * team's file, its script kept as the video's. It stays out of the recording list unless the
 * studio records its voices, and can still become an interactive scenario.
 */

/** Diacritics and tatweel, which Arabic headings may carry or not. */
const MARKS = /[ً-ْٰـ]/g;

/**
 * A slide title that names our scripts' scenario slide: "Interactive scenario" in English,
 * whatever its capitals, and in Arabic السيناريو التفاعلي or سيناريو تفاعلي, with or without
 * either article.
 */
export function isScenarioVideoTitle(title: LocalizedText): boolean {
  const en = title.en.replace(/\s+/g, ' ').trim();
  const ar = title.ar.replace(MARKS, '').replace(/\s+/g, ' ').trim();
  return /^interactive scenario[.:]?$/i.test(en) || /^(?:ال)?سيناريو (?:ال)?تفاعلي[.:]?$/.test(ar);
}

/** The mark as course.json carries it, for the check before publishing. */
export function readScenarioVideo(slide: YEntity): { scenarioVideo?: true } {
  return slide.get('scenarioVideo') === true ? { scenarioVideo: true } : {};
}

/**
 * Stage AE: a scenario video's captions in one language, started from its slide's script: each
 * part's text in order, sharing the video's length by how long it is, then split into captions
 * as recordings' are. A start for the author to adjust, or to replace with a caption file.
 * Stage AP: any course language; a dialect's parts without words of their own use `fallback`'s,
 * its language's.
 */
export function scriptCaptions(
  segments: readonly Segment[],
  language: LanguageId,
  durationMs: number,
  fallback?: LanguageId,
): Caption[] {
  const words = (segment: Segment) => {
    const own = ownValue<RichText>(segment.text, language);
    const text =
      own && !isEmptyValue(own) ? own : fallback ? ownValue<RichText>(segment.text, fallback) : own;
    return plainText(text ?? [])
      .replace(/\s+/g, ' ')
      .trim();
  };
  const texts = segments.map(words).filter(Boolean);
  if (texts.length === 0 || durationMs <= 0) return [];
  const starts = shareByLength(
    texts.map((text) => text.length),
    durationMs,
  );
  return clipCaptions(
    texts.map((text, index) => ({ code: String(index), atMs: starts[index] ?? 0, text })),
    durationMs,
  );
}
