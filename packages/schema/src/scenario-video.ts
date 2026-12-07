import {
  type Caption,
  clipCaptions,
  type Language,
  type LocalizedText,
  plainText,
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
 */
export function scriptCaptions(
  segments: readonly Segment[],
  language: Language,
  durationMs: number,
): Caption[] {
  const texts = segments
    .map((segment) => plainText(segment.text[language]).replace(/\s+/g, ' ').trim())
    .filter(Boolean);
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
