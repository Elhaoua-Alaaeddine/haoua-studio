import {
  BUILT_IN_VARIABLES,
  bankQuestions,
  type Course,
  type CourseObject,
  captionsIn,
  contrastRatio,
  courseLanguages,
  flowSlides,
  hasRightAnswer,
  LANGUAGES,
  type Language,
  type LanguageId,
  type Layer,
  linkProblem,
  MIN_CONTRAST,
  mediaIn,
  plainText,
  type RichText,
  resolveGeometry,
  resultQuestionIds,
  type Slide,
  textLinks,
} from '@haoua/course-format';
import { BACKGROUND_ID } from './background';
import { type Detail, resolveAddress } from './details';
import { spansInCourse } from './find';
import { completionProblem, reachableSlides } from './reach';
import { noBreakSpans } from './spaces';
import { INSTRUCTIONS, TEMPLATE_LABELS } from './templates';
import { type GapField, translationGaps } from './translation';

/**
 * The pre-publish check (stage H7). Errors block publishing; warnings don't. Text missing in
 * one language was a warning (decision 37), the player showing the other language instead;
 * since stage AC (decision 59, ADR 0034) it is an error in a bilingual course, and a course set
 * to one language isn't asked for the other at all. Missing in both is an error.
 */
export type IssueSeverity = 'error' | 'warning';

export type IssueCode =
  | 'noSlides'
  | 'missingInOneLanguage'
  | 'emptyQuestion'
  | 'noRightAnswer'
  | 'noGradedAnswer'
  | 'brokenGradedAnswer'
  | 'emptyChoice'
  | 'missingAltText'
  | 'brokenTrigger'
  | 'largePicture'
  | 'hotspotOverArabicPicture'
  | 'noResultSlide'
  | 'questionNotScored'
  | 'templateText'
  | 'placeholderText'
  | 'lowContrast'
  | 'lowContrastPlayer'
  | 'emptyLogoSlot'
  | 'fixedColour'
  | 'placeholderIllustration'
  | 'duplicateReportingId'
  | 'videoMissing'
  | 'missingCaptions'
  | 'missingNarrationCaptions'
  /** Stage AC: no learner can get to this slide. */
  | 'unreachableSlide'
  /** Stage AC: no result slide reports to the LMS, or it can't be reached. */
  | 'cannotComplete'
  /** Stage AC: only the menu leads to this slide; going through the course never does. */
  | 'onlyThroughMenu'
  /** Stage AC: a scenario outcome heard on the slide, so it plays before any choice. */
  | 'outcomeOnSlide'
  /** Stage AC (decision 58): sound that went in unconverted, without Windows' encoders. */
  | 'unconvertedSound'
  /** Stage AC: objects that sit in the same place in Arabic as in English. */
  | 'notMirrored'
  /** Stage AC: text that doesn't fit its box, in one language (measured by the editor). */
  | 'textOverflow'
  /** Phase 5: a link with no address, or one the player won't open (not web or email). */
  | 'brokenLink'
  /** Phase 5: a link to an http address, which isn't secure. */
  | 'insecureLink'
  /** Phase 5: links in one language's text and not the other's. */
  | 'linkOnlyIn'
  /** Phase 5: a link in a button or in text the learner clicks, where it can't work. */
  | 'linkInClickable'
  /** Phase 5: a draw slide that draws from no bank, or from one that was deleted. */
  | 'drawNoBank'
  /** Phase 5: draws asking a bank for more questions than it has (detail: asked/has). */
  | 'drawTooMany'
  /** Phase 5: a question bank with no questions. */
  | 'emptyBank'
  /** Phase 5: a time limit without extra time, and no reason for it in a language. */
  | 'noMoreTimeReason'
  /** Phase 5: such a reason, in an accessibility statement learners can't reach (no menu). */
  | 'statementHidden'
  /** 30 Nov: the resume data can come close to what the LMS keeps (detail: size/limit). */
  | 'resumeNearLimit'
  /** Stage AE (ADR 0045): a scenario video slide still without its video. */
  | 'scenarioVideoEmpty'
  /**
   * Session 3 on 0.8.6 (ADR 0052): no-break spaces between words, which stop lines wrapping
   * (detail: how many, then the slides' IDs: `12|id1,id2`).
   */
  | 'noBreakSpaces'
  /**
   * Dialects (ADR 0053): a slide with its parent language's recording and none in the dialect
   * (detail: the dialect's name); the parent's plays there.
   */
  | 'dialectRecordingMissing'
  /** Dialects: a dialect's recordings captioned with its parent's words (detail: its name). */
  | 'dialectCaptionsFromParent'
  /**
   * Stage AP: a dialect's own video, with sound, shown with its language's captions, which may
   * not match what is said (detail: its name).
   */
  | 'dialectVideoCaptionsFromParent'
  /**
   * Added languages (ADR 0053): a slide with recordings in another language and none in it, so
   * learners hear nothing there (detail: its name).
   */
  | 'languageRecordingMissing'
  /** Letters of a language's text its font can't show (detail: `font|letters`, spaced). */
  | 'lettersNotShown'
  /** A language's font file whose letters couldn't be read, so they weren't checked (detail: file). */
  | 'fontLettersUnknown'
  /**
   * Stage AQ (ADR 0060): the author's fonts add more than LARGE_FONTS_BYTES to the package
   * (detail: JSON, each font's name and bytes, largest first).
   */
  | 'largeFonts';

export interface Issue {
  severity: IssueSeverity;
  code: IssueCode;
  /** For missingInOneLanguage: what is missing, and in which language; for placeholderText, where. */
  field?: GapField;
  language?: LanguageId;
  /** Where to fix it. */
  slideId?: string;
  layerId?: string;
  objectId?: string;
  choiceId?: string;
  /** Phase 5: a table cell, as `<row ID>:<column ID>`. */
  cellId?: string;
  /** Phase 5: a question bank. */
  bankId?: string;
  /**
   * For largePicture: the asset; for brokenTrigger: what it points at; for templateText: the
   * text; for placeholderText: the placeholder; for duplicateReportingId: the ID; for
   * lowContrast: the ratio (`3.1:1`); for fixedColour: the colour.
   */
  detail?: string;
}

/**
 * Stage AE (ADR 0045): a scenario video slide whose video the video team hasn't delivered yet:
 * no video on it with a file in any language (stage AP: an added language's own counts too).
 */
function scenarioVideoIssues(slide: Course['slides'][number]): Issue[] {
  if (!slide.scenarioVideo) return [];
  const anyFile = (media: Record<string, string | null | undefined>) =>
    Object.values(media).some((key) => typeof key === 'string' && key !== '');
  const videos = [slide.base, ...slide.layers].flatMap((layer) =>
    layer.objects.flatMap((object) =>
      object.type === 'video' ? [{ layerId: layer.id, object }] : [],
    ),
  );
  if (
    videos.some(({ object }) =>
      anyFile(object.media as unknown as Record<string, string | null | undefined>),
    )
  ) {
    return [];
  }
  const first = videos[0];
  return [
    {
      severity: 'error',
      code: 'scenarioVideoEmpty',
      slideId: slide.id,
      ...(first ? { layerId: first.layerId, objectId: first.object.id } : {}),
    },
  ];
}

/** A picture larger than this slows the course down for every learner. */
export const LARGE_PICTURE_BYTES = 2 * 1024 * 1024;
export const LARGE_PICTURE_PIXELS = 3840;
/** Stage AQ: more than this in the author's fonts is worth a word before publishing. */
export const LARGE_FONTS_BYTES = 5 * 1024 * 1024;

/**
 * Stage AQ (ADR 0060): the fonts the author added (custom fonts and font files) when together
 * they add more than LARGE_FONTS_BYTES to the package, each with its size. A warning only: the
 * course is still right, just slower to open. Haoua's own fonts are small and not counted.
 */
function largeFontIssues(course: Course): Issue[] {
  const assets = new Map(course.assets.map((asset) => [asset.key, asset]));
  const sizes = new Map<string, number>();
  const counted = new Set<string>();
  const count = (name: string, key: string) => {
    if (counted.has(key)) return;
    counted.add(key);
    sizes.set(name, (sizes.get(name) ?? 0) + (assets.get(key)?.bytes ?? 0));
  };
  for (const font of course.settings.customFonts ?? []) {
    for (const face of font.faces) count(font.family, face.asset);
  }
  for (const file of Object.values(course.settings.fontFiles ?? {})) {
    count(assets.get(file.asset)?.name ?? file.family, file.asset);
  }
  const total = [...sizes.values()].reduce((sum, size) => sum + size, 0);
  if (total <= LARGE_FONTS_BYTES) return [];
  const fonts = [...sizes].sort((a, b) => b[1] - a[1]);
  return [{ severity: 'warning', code: 'largeFonts', detail: JSON.stringify(fonts) }];
}

/**
 * `details`: the course's company details, so a link written `{PolicyURL}` is checked as the
 * address it becomes. The editor's course has them unresolved.
 */
export function checkCourse(course: Course, details: readonly Detail[] = []): Issue[] {
  const issues: Issue[] = [];
  if (flowSlides(course).length === 0) issues.push({ severity: 'error', code: 'noSlides' });
  // Reporting IDs already used by an earlier question (ADR 0003: two devices can both make Q03).
  const seenQuestionIds = new Set<string>();

  for (const slide of course.slides) {
    issues.push(...questionIssues(course, slide));
    issues.push(...duplicateIdIssues(slide, seenQuestionIds));
    issues.push(...triggerIssues(course, slide));
    for (const layer of [slide.base, ...slide.layers])
      issues.push(...objectIssues(course, slide.id, layer, slide.scenarioVideo === true));
    issues.push(...scenarioVideoIssues(slide));
    issues.push(...hotspotIssues(slide));
    issues.push(...templateTextIssues(slide));
    issues.push(...contrastIssues(slide));
    issues.push(...mirrorIssues(course, slide));
  }
  // The course background's objects (stage Q), as a slide's.
  if (course.background) issues.push(...objectIssues(course, BACKGROUND_ID, course.background));
  issues.push(...placeholderIssues(course));
  for (const slide of course.slides) issues.push(...linkIssues(course, slide, details));
  issues.push(...reachIssues(course));
  issues.push(...bankIssues(course));
  issues.push(...timeLimitIssues(course));
  issues.push(...noBreakSpaceIssues(course));
  issues.push(...largeFontIssues(course));
  // The player's own buttons are white on its accent.
  const accent = course.settings.player.accent;
  if (accent && contrastRatio('#FFFFFF', accent) < MIN_CONTRAST) {
    issues.push({
      severity: 'warning',
      code: 'lowContrastPlayer',
      detail: ratio('#FFFFFF', accent),
    });
  }

  for (const gap of translationGaps(course)) {
    const layerId = gap.objectId ? layerOf(course, gap.slideId, gap.objectId) : undefined;
    issues.push({
      severity: 'error',
      code: 'missingInOneLanguage',
      field: gap.field,
      language: gap.missing,
      ...(gap.slideId ? { slideId: gap.slideId } : {}),
      ...(layerId ? { layerId } : {}),
      ...(gap.objectId ? { objectId: gap.objectId } : {}),
      ...(gap.choiceId ? { choiceId: gap.choiceId } : {}),
      ...(gap.cellId ? { cellId: gap.cellId } : {}),
    });
  }

  for (const asset of course.assets) {
    if (asset.unconverted) {
      issues.push({
        severity: 'warning',
        code: 'unconvertedSound',
        detail: `${asset.name}|${asset.bytes}`,
      });
    }
    // Pictures only: a font, a recording or a video isn't a picture (stage AQ).
    const tooBig =
      asset.mime.startsWith('image/') &&
      (asset.bytes > LARGE_PICTURE_BYTES ||
        Math.max(asset.width ?? 0, asset.height ?? 0) > LARGE_PICTURE_PIXELS);
    if (tooBig) issues.push({ severity: 'warning', code: 'largePicture', detail: asset.name });
  }

  // Phase 5: a draw slide stands for its questions; bank questions are scored through draws.
  const questions = flowSlides(course).filter((slide) => slide.question || slide.draw);
  // A course with questions and no result slide is reported as one that can't be completed
  // (reachIssues), so noResultSlide is no longer raised.
  if (questions.length > 0 && course.slides.some((slide) => slide.kind === 'result')) {
    // Stage V: each result slide scores its own questions; one none scores never counts.
    const scored = new Set(
      course.slides
        .filter((slide) => slide.result)
        .flatMap((slide) => resultQuestionIds(course, slide.id)),
    );
    for (const slide of questions) {
      if (!scored.has(slide.id)) {
        issues.push({ severity: 'warning', code: 'questionNotScored', slideId: slide.id });
      }
    }
  }

  // A one-language course (decision 59) isn't asked for anything in the other language; a
  // package with an added language (ADR 0053), for anything in a language it doesn't offer.
  const languages: readonly LanguageId[] =
    course.settings.packageLanguages?.map((language) => language.id) ?? courseLanguages(course);
  const relevant = issues.filter((issue) => !issue.language || languages.includes(issue.language));
  // Errors first; otherwise course order.
  return [
    ...relevant.filter((issue) => issue.severity === 'error'),
    ...relevant.filter((issue) => issue.severity === 'warning'),
  ];
}

/** Session 3 on 0.8.6: one warning for the whole course, going to the first slide with any. */
function noBreakSpaceIssues(course: Course): Issue[] {
  const found = spansInCourse(course, noBreakSpans, { languages: courseLanguages(course) });
  if (found.length === 0) return [];
  const slideIds = [...new Set(found.flatMap((match) => (match.slideId ? [match.slideId] : [])))];
  return [
    {
      severity: 'warning',
      code: 'noBreakSpaces',
      ...(slideIds[0] ? { slideId: slideIds[0] } : {}),
      detail: `${found.length}|${slideIds.join(',')}`,
    },
  ];
}

/** Objects of this kind follow the reading direction; frames and shapes may sit anywhere. */
const MIRRORED_TYPES = new Set([
  'text',
  'button',
  'image',
  'icon',
  'illustration',
  'video',
  'hotspot',
]);

/** Paragraph texts in both languages are the same: a bilingual label, such as "English". */
function sameInBoth(object: CourseObject): boolean {
  if (!('content' in object)) return false;
  return (
    paragraphTexts(object.content.en).join('|') === paragraphTexts(object.content.ar).join('|')
  );
}

/**
 * Objects placed by hand that sit in the same place in Arabic as in English (stage AC): a
 * layout mirrors what it places, Mirror for Arabic mirrors the rest, and until then the slide
 * reads in the wrong order in Arabic. Centred objects and labels that are the same in both
 * languages (a language choice's buttons) don't count. One warning per slide.
 */
function mirrorIssues(course: Course, slide: Slide): Issue[] {
  const count = notMirroredCount(course, slide);
  return count > 0
    ? [{ severity: 'warning', code: 'notMirrored', slideId: slide.id, detail: String(count) }]
    : [];
}

/** How many of the slide's objects placed by hand are in the same place in Arabic. */
export function notMirroredCount(course: Course, slide: Slide): number {
  const width = course.settings.stage.width;
  return [slide.base, ...slide.layers]
    .flatMap((layer) => layer.objects)
    .filter((object) => {
      if (!MIRRORED_TYPES.has(object.type) || object.geometry.ar?.x !== undefined) return false;
      const rect = resolveGeometry(object.geometry, 'en');
      if (Math.abs(rect.x - (width - rect.x - rect.width)) <= 8) return false;
      return !sameInBoth(object);
    }).length;
}

/**
 * Slides no learner can get to, and a course the LMS can never record as completed (stage AC).
 * Both are errors: the course would come out wrong.
 */
function reachIssues(authored: Course): Issue[] {
  // Phase 5: bank slides are never reached in place; their draw slides are.
  const course = { ...authored, slides: flowSlides(authored) };
  if (course.slides.length === 0) return [];
  const reached = reachableSlides(course);
  const inFlow = reachableSlides(course, { menu: false });
  const issues: Issue[] = course.slides.flatMap((slide): Issue[] => {
    if (!reached.has(slide.id))
      return [{ severity: 'error', code: 'unreachableSlide', slideId: slide.id }];
    if (!inFlow.has(slide.id))
      return [{ severity: 'warning', code: 'onlyThroughMenu', slideId: slide.id }];
    return [];
  });
  const problem = completionProblem(course, reached);
  if (problem) {
    issues.push({
      severity: 'error',
      code: 'cannotComplete',
      detail: problem.kind,
      ...(problem.kind === 'resultUnreachable' ? { slideId: problem.slideId } : {}),
    });
  }
  return issues;
}

/** Pictures, hotspots, icons and illustrations speak to screen readers unless decorative. */
function needsAltText(object: CourseObject): boolean {
  const visual = ['image', 'hotspot', 'icon', 'illustration', 'video'].includes(object.type);
  return visual && !object.decorative;
}

function questionIssues(course: Course, slide: Slide): Issue[] {
  const question = slide.question;
  if (!question) return [];
  const issues: Issue[] = [];
  const at = { slideId: slide.id };
  if (LANGUAGES.every((l) => !question.prompt[l].trim())) {
    issues.push({ severity: 'error', code: 'emptyQuestion', ...at });
  }
  // Multiple response needs at least one right choice (stage V); graded slides are checked
  // with their conditions.
  // Phase 5: each new kind has its own right answer (places, matches, order, words, a number).
  if (question.type !== 'graded' && !hasRightAnswer(question)) {
    issues.push({ severity: 'error', code: 'noRightAnswer', ...at });
  }
  // A graded slide (stage V) needs conditions, on objects and variables that still exist.
  if (question.type === 'graded') {
    const conditions = question.correctWhen?.conditions ?? [];
    if (conditions.length === 0) issues.push({ severity: 'error', code: 'noGradedAnswer', ...at });
    const objects = new Set(
      [slide.base, ...slide.layers].flatMap((layer) => layer.objects.map((object) => object.id)),
    );
    const variables = new Set([
      ...course.variables.map((variable) => variable.id),
      ...Object.values(BUILT_IN_VARIABLES),
    ]);
    const broken = conditions.some((condition) =>
      condition.kind === 'state'
        ? !objects.has(condition.objectId)
        : !variables.has(condition.variableId),
    );
    if (broken) issues.push({ severity: 'error', code: 'brokenGradedAnswer', ...at });
  }
  // Items, and (Phase 5) the places or matches they go to.
  for (const choice of [...question.choices, ...(question.targets ?? [])]) {
    if (LANGUAGES.every((l) => !choice.text[l].trim())) {
      issues.push({ severity: 'error', code: 'emptyChoice', ...at, choiceId: choice.id });
    }
  }
  return issues;
}

/** Triggers that point at a slide, layer, object or variable that no longer exists. */
function triggerIssues(course: Course, slide: Slide): Issue[] {
  const layers = new Set(slide.layers.map((layer) => layer.id));
  const objects = new Set(
    [slide.base, ...slide.layers].flatMap((layer) => layer.objects.map((object) => object.id)),
  );
  const slides = new Set(course.slides.map((s) => s.id));
  const variables = new Set([
    ...course.variables.map((variable) => variable.id),
    ...Object.values(BUILT_IN_VARIABLES),
  ]);
  const issues: Issue[] = [];
  for (const layer of [slide.base, ...slide.layers]) {
    for (const trigger of layer.triggers) {
      const missing: string[] = [];
      if (trigger.event.type === 'click' && trigger.event.target.kind === 'object') {
        if (!objects.has(trigger.event.target.objectId)) missing.push('object');
      }
      if (trigger.event.type === 'stateChange' && !objects.has(trigger.event.objectId)) {
        missing.push('object');
      }
      // Stage S: the end of a panel that is gone, or of something that isn't a panel.
      if (trigger.event.type === 'panelEnd') {
        const panelId = trigger.event.objectId;
        const panel = [slide.base, ...slide.layers]
          .flatMap((l) => l.objects)
          .find((candidate) => candidate.id === panelId);
        if (panel?.type !== 'panel') missing.push('object');
      }
      // Stage Y: the end of a video that is gone, or of something that isn't a video.
      if (trigger.event.type === 'mediaEnd') {
        const videoId = trigger.event.objectId;
        const video = [slide.base, ...slide.layers]
          .flatMap((l) => l.objects)
          .find((candidate) => candidate.id === videoId);
        if (video?.type !== 'video') missing.push('object');
      }
      // A cue point belongs to the timeline of the trigger's own layer (stage L).
      if (trigger.event.type === 'cuePoint') {
        const cueId = trigger.event.cuePointId;
        if (!(layer.cuePoints ?? []).some((cue) => cue.id === cueId)) missing.push('cuePoint');
      }
      for (const condition of trigger.conditions) {
        // Stage T: a state condition tests an object on the slide.
        if (condition.kind === 'state') {
          if (!objects.has(condition.objectId)) missing.push('object');
        } else if (!variables.has(condition.variableId)) missing.push('variable');
      }
      if (trigger.event.type === 'variableChange' && !variables.has(trigger.event.variableId)) {
        missing.push('variable');
      }
      for (const action of trigger.actions) {
        if (action.type === 'jumpToSlide' && action.target.kind === 'slide') {
          if (!slides.has(action.target.slideId)) missing.push('slide');
        } else if (action.type === 'showLayer' || action.type === 'hideLayer') {
          if (!layers.has(action.layerId)) missing.push('layer');
        } else if (
          action.type === 'showObject' ||
          action.type === 'hideObject' ||
          action.type === 'changeState'
        ) {
          if (!objects.has(action.objectId)) missing.push('object');
        } else if (action.type === 'emphasise') {
          // Stage AA: an object on this slide with an emphasis to play.
          const target = [slide.base, ...slide.layers]
            .flatMap((l) => l.objects)
            .find((candidate) => candidate.id === action.objectId);
          if (!target?.emphasis) missing.push('object');
        } else if (action.type === 'playMedia' || action.type === 'stopMedia') {
          // Stage Y: a video on this slide.
          const video = [slide.base, ...slide.layers]
            .flatMap((l) => l.objects)
            .find((candidate) => candidate.id === action.objectId);
          if (video?.type !== 'video') missing.push('object');
        } else if (action.type === 'setVariable') {
          if (!variables.has(action.variableId)) missing.push('variable');
        } else if (action.type === 'movePath') {
          // Stage R: the object, and its path.
          const object = [slide.base, ...slide.layers]
            .flatMap((l) => l.objects)
            .find((candidate) => candidate.id === action.objectId);
          if (!object) missing.push('object');
          else if (!object.paths?.some((path) => path.id === action.pathId)) missing.push('path');
        }
      }
      if (missing.length > 0) {
        // The object the trigger belongs to, when it still exists, so Fix can select it
        // (stage AC dry run: Fix opened the slide and the author had to find the trigger).
        const event = trigger.event;
        const owner =
          event.type === 'click' && event.target.kind === 'object'
            ? event.target.objectId
            : 'objectId' in event
              ? event.objectId
              : undefined;
        issues.push({
          severity: 'error',
          code: 'brokenTrigger',
          slideId: slide.id,
          layerId: layer.id,
          ...(owner && objects.has(owner) ? { objectId: owner } : {}),
          detail: [...new Set(missing)].join(','),
        });
      }
    }
  }
  return issues;
}

/**
 * Decision 26: a hotspot over a picture that has an Arabic variant may mark the wrong spot in
 * Arabic, as the picture changes and the hotspot doesn't.
 */
function hotspotIssues(slide: Slide): Issue[] {
  const issues: Issue[] = [];
  for (const layer of [slide.base, ...slide.layers]) {
    const arabicPictures = layer.objects.filter(
      (object) => object.type === 'image' && !!object.media.ar,
    );
    for (const hotspot of layer.objects.filter((object) => object.type === 'hotspot')) {
      const spot = resolveGeometry(hotspot.geometry, 'ar');
      const over = arabicPictures.some((picture) => {
        const box = resolveGeometry(picture.geometry, 'ar');
        return (
          spot.x < box.x + box.width &&
          box.x < spot.x + spot.width &&
          spot.y < box.y + box.height &&
          box.y < spot.y + spot.height
        );
      });
      if (over) {
        issues.push({
          severity: 'warning',
          code: 'hotspotOverArabicPicture',
          slideId: slide.id,
          layerId: layer.id,
          objectId: hotspot.id,
        });
      }
    }
  }
  return issues;
}

/** Alt text and placeholder drawings, for each object on a layer. */
function objectIssues(
  course: Course,
  slideId: string,
  layer: Layer,
  scenarioVideo = false,
): Issue[] {
  // Stage AP: a video is checked in every language the package offers, an added one too.
  const videoLanguages: readonly LanguageId[] =
    course.settings.packageLanguages?.map((language) => language.id) ?? LANGUAGES;
  // Stage Y: a voiceover with no captions, once per language on the layer.
  const uncaptioned = videoLanguages
    .filter((language) =>
      (layer.audio ?? []).some((clip) => clip.language === language && clip.captions.length === 0),
    )
    .map(
      (language): Issue => ({
        severity: 'warning',
        code: 'missingNarrationCaptions',
        language,
        slideId,
        layerId: layer.id,
      }),
    );
  const objects = layer.objects.flatMap((object): Issue[] => {
    const at = { slideId, layerId: layer.id, objectId: object.id };
    const issues: Issue[] = [];
    if (needsAltText(object) && LANGUAGES.every((l) => !object.altText[l].trim())) {
      issues.push({ severity: 'warning', code: 'missingAltText', ...at });
    }
    // Stage AE: a scenario video with no file yet is flagged once, for the slide, below.
    const emptyScenario =
      scenarioVideo &&
      object.type === 'video' &&
      videoLanguages.every((language) => !mediaIn(course, object.media, language));
    if (object.type === 'video' && !emptyScenario) {
      for (const language of videoLanguages) {
        // Stage Y: a language with no file can't play; one with sound and no captions leaves
        // deaf and hard-of-hearing learners out (WCAG 1.2.2). Stage AP: an added language plays
        // its own version or the shared one, never English's or Arabic's own, and has only its
        // own captions.
        if (!mediaIn(course, object.media, language)) {
          issues.push({ severity: 'error', code: 'videoMissing', language, ...at });
        } else if (!object.muted && captionsIn(course, object, language).length === 0) {
          issues.push({ severity: 'warning', code: 'missingCaptions', language, ...at });
        }
      }
    }
    // Our stand-in drawings are never finished artwork (stage M).
    if (object.type === 'illustration' && object.illustration.placeholder) {
      issues.push({ severity: 'warning', code: 'placeholderIllustration', ...at });
    }
    return issues;
  });
  return [...objects, ...uncaptioned];
}

function layerOf(course: Course, slideId: string | undefined, objectId: string) {
  if (slideId === BACKGROUND_ID) return course.background?.id;
  const slide = course.slides.find((s) => s.id === slideId);
  return [slide?.base, ...(slide?.layers ?? [])].find((layer) =>
    layer?.objects.some((object) => object.id === objectId),
  )?.id;
}

/** The templates' instructions to the author, per language, as a paragraph says them. */
const TEMPLATE_TEXT = Object.fromEntries(
  LANGUAGES.map((language) => [
    language,
    new Set([
      ...Object.values(INSTRUCTIONS).map((text) => text[language]),
      ...TEMPLATE_LABELS[language],
    ]),
  ]),
) as Record<Language, Set<string>>;

/** Each paragraph's text, list items included. */
function paragraphTexts(rich: RichText): string[] {
  return rich.flatMap((block) =>
    block.type === 'paragraph'
      ? [plainText([block]).trim()]
      : block.items.flatMap((item) => paragraphTexts(item)),
  );
}

/**
 * A template's instruction left as it is ("Write the course title", "اكتب عنوان الدورة"): an
 * error, so a course never goes out with a note to its author (user, 21 Oct 2026). One issue
 * per box and language.
 */
function templateTextIssues(slide: Slide): Issue[] {
  const issues: Issue[] = [];
  for (const layer of [slide.base, ...slide.layers]) {
    for (const object of layer.objects) {
      if (!('content' in object)) continue;
      for (const language of LANGUAGES) {
        const left = paragraphTexts(object.content[language]).find((text) =>
          TEMPLATE_TEXT[language].has(text),
        );
        if (left) {
          issues.push({
            severity: 'error',
            code: 'templateText',
            language,
            slideId: slide.id,
            layerId: layer.id,
            objectId: object.id,
            detail: left,
          });
        }
      }
    }
  }
  return issues;
}

function ratio(a: string, b: string): string {
  return `${contrastRatio(a, b).toFixed(1)}:1`;
}

/** What a text box's text sits on: its own fill. */
function fillOf(object: CourseObject): string | null {
  return 'style' in object && object.type !== 'choiceList' ? (object.style.fill ?? null) : null;
}

/** Every colour a text box's text uses: its own and its runs'. */
function textColours(object: CourseObject): string[] {
  if (!('content' in object) || !('style' in object)) return [];
  const colours = new Set<string>();
  const walk = (rich: RichText) => {
    for (const block of rich) {
      if (block.type === 'paragraph') {
        for (const inline of block.content) {
          if (inline.type === 'text' && inline.text.trim()) {
            colours.add(inline.marks?.color ?? object.style.text.color);
          }
        }
      } else block.items.forEach(walk);
    }
  };
  for (const language of LANGUAGES) walk(object.content[language]);
  return [...colours];
}

/** A text box's lowest contrast: its least readable text colour against what it sits on. */
export interface TextContrast {
  layerId: string;
  /** The ratio, 1 to 21. */
  ratio: number;
  text: string;
  background: string;
}

/**
 * Each text box's contrast against what it sits on: its own fill, else the topmost filled
 * object under its centre on its layer or the base layer, else the white slide. A picture
 * underneath can't be measured, so that text is left out. Keyed by object ID. The pre-publish
 * check and the Properties panel (stage X) both use it.
 */
export function textContrasts(slide: Slide): Map<string, TextContrast> {
  const found = new Map<string, TextContrast>();
  const measure = (layer: Layer, below: CourseObject[]) => {
    layer.objects.forEach((object, index) => {
      const colours = textColours(object);
      if (!colours.length) return;
      let background = fillOf(object);
      if (!background) {
        const rect = resolveGeometry(object.geometry, 'en');
        const centre = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
        const under = [...below, ...layer.objects.slice(0, index)].reverse().find((other) => {
          const box = resolveGeometry(other.geometry, 'en');
          const inside =
            centre.x >= box.x &&
            centre.x <= box.x + box.width &&
            centre.y >= box.y &&
            centre.y <= box.y + box.height;
          return inside && (other.type === 'image' || fillOf(other) !== null);
        });
        if (under?.type === 'image') return;
        background = (under ? fillOf(under) : null) ?? '#FFFFFF';
      }
      const behind = background;
      const worst = colours.reduce((low, colour) =>
        contrastRatio(colour, behind) < contrastRatio(low, behind) ? colour : low,
      );
      found.set(object.id, {
        layerId: layer.id,
        ratio: contrastRatio(worst, behind),
        text: worst,
        background: behind,
      });
    });
  };
  measure(slide.base, []);
  for (const layer of slide.layers) measure(layer, slide.base.objects);
  return found;
}

/**
 * Text with less than 4.5:1 contrast against what it sits on (user, 22 Oct 2026). A warning
 * with a Fix link, never a block, and colours are never changed automatically.
 */
function contrastIssues(slide: Slide): Issue[] {
  const issues: Issue[] = [];
  for (const [objectId, found] of textContrasts(slide)) {
    if (found.ratio < MIN_CONTRAST) {
      issues.push({
        severity: 'warning',
        code: 'lowContrast',
        slideId: slide.id,
        layerId: found.layerId,
        objectId,
        detail: ratio(found.text, found.background),
      });
    }
  }
  for (const layer of [slide.base, ...slide.layers]) {
    for (const object of layer.objects) {
      if (
        object.type === 'image' &&
        object.logo &&
        object.media.base === null &&
        !object.media.en &&
        !object.media.ar
      ) {
        issues.push({
          severity: 'warning',
          code: 'emptyLogoSlot',
          slideId: slide.id,
          layerId: layer.id,
          objectId: object.id,
        });
      }
    }
  }
  return issues;
}

/** Objects the learner clicks, as the player finds them (a click trigger, or a click state). */
function clickedObjects(slide: Slide): Set<string> {
  const ids = new Set<string>();
  for (const layer of [slide.base, ...slide.layers]) {
    for (const trigger of layer.triggers) {
      if (trigger.event.type === 'click' && trigger.event.target.kind === 'object') {
        ids.add(trigger.event.target.objectId);
      }
    }
    for (const object of layer.objects) {
      if (object.states?.selected || object.states?.visited) ids.add(object.id);
    }
  }
  return ids;
}

/**
 * Links in slide text (Phase 5), checked on the course as learners get it, company details
 * written out:
 * - an address the player won't open, or none: an error (a link to `{Name}` with no such
 *   detail stays as typed, so it shows here too);
 * - an http address: a warning;
 * - links in one language and not the other: a warning, for the language without;
 * - a link in a button or in text the learner clicks, which shows as plain text: a warning.
 */
function linkIssues(course: Course, slide: Slide, details: readonly Detail[]): Issue[] {
  const issues: Issue[] = [];
  const languages = courseLanguages(course);
  const clicked = clickedObjects(slide);
  for (const layer of [slide.base, ...slide.layers]) {
    for (const object of layer.objects) {
      // Phase 5: a table's links are its cells'.
      const texts = (language: Language) =>
        object.type === 'table'
          ? object.rows.flatMap((row) => row.cells.map((cell) => cell.content[language]))
          : 'content' in object
            ? [object.content[language]]
            : [];
      if (!('content' in object) && object.type !== 'table') continue;
      const at = { slideId: slide.id, layerId: layer.id, objectId: object.id };
      const links = languages.map((language) => texts(language).flatMap((text) => textLinks(text)));
      languages.forEach((language, index) => {
        for (const link of links[index] ?? []) {
          const problem = linkProblem(resolveAddress(link.href, details, language));
          if (problem === 'insecure') {
            issues.push({
              severity: 'warning',
              code: 'insecureLink',
              language,
              detail: link.href,
              ...at,
            });
          } else if (problem) {
            issues.push({
              severity: 'error',
              code: 'brokenLink',
              language,
              detail: link.href,
              ...at,
            });
          }
        }
      });
      const counts = links.map((list) => list.length);
      if (
        counts.some((count) => count > 0) &&
        (object.type === 'button' || clicked.has(object.id))
      ) {
        issues.push({ severity: 'warning', code: 'linkInClickable', ...at });
      }
      if (languages.length === 2 && counts[0] !== counts[1]) {
        const fewer = (counts[0] ?? 0) < (counts[1] ?? 0) ? languages[0] : languages[1];
        if (fewer) issues.push({ severity: 'warning', code: 'linkOnlyIn', language: fewer, ...at });
      }
    }
  }
  return issues;
}

/** A company-detail placeholder as scripts write it: `{ClientName}`. */
const PLACEHOLDER = /\{[A-Za-z][A-Za-z0-9_]{0,63}\}/;

/**
 * Text that still has a script's placeholder in it ("{ClientName}"): an error, so learners
 * never see one as typed (user, 26 Oct 2026). Imports keep placeholders the course has no
 * detail for yet; once company details exist (stage J2) they become references. One issue per
 * place and language.
 */
function placeholderIssues(course: Course): Issue[] {
  const issues: Issue[] = [];
  const check = (text: string, language: Language, where: Omit<Issue, 'severity' | 'code'>) => {
    const found = text.match(PLACEHOLDER)?.[0];
    if (found) {
      issues.push({
        severity: 'error',
        code: 'placeholderText',
        language,
        detail: found,
        ...where,
      });
    }
  };
  for (const language of LANGUAGES) {
    check(course.title[language], language, { field: 'courseTitle' });
    for (const slide of course.slides) {
      check(slide.title[language], language, { field: 'slideTitle', slideId: slide.id });
      for (const layer of [slide.base, ...slide.layers]) {
        for (const object of layer.objects) {
          const at = { slideId: slide.id, layerId: layer.id, objectId: object.id };
          if ('content' in object) {
            check(plainText(object.content[language]), language, { field: 'text', ...at });
          }
          check(object.altText[language], language, { field: 'altText', ...at });
        }
      }
      for (const choice of slide.question?.choices ?? []) {
        check(choice.text[language], language, {
          field: 'choice',
          slideId: slide.id,
          choiceId: choice.id,
        });
      }
    }
  }
  return issues;
}

/**
 * A question or answer whose reporting ID another one already uses: the LMS would merge their
 * answers. Two devices adding a question at the same time can both pick the next ID (ADR
 * 0003). The second use is the one flagged.
 */
function duplicateIdIssues(slide: Slide, seenQuestionIds: Set<string>): Issue[] {
  const question = slide.question;
  if (!question) return [];
  const issues: Issue[] = [];
  if (seenQuestionIds.has(question.reportingId)) {
    issues.push({
      severity: 'error',
      code: 'duplicateReportingId',
      slideId: slide.id,
      detail: question.reportingId,
    });
  }
  seenQuestionIds.add(question.reportingId);
  const seenChoiceIds = new Set<string>();
  for (const choice of question.choices) {
    if (seenChoiceIds.has(choice.reportingId)) {
      issues.push({
        severity: 'error',
        code: 'duplicateReportingId',
        slideId: slide.id,
        choiceId: choice.id,
        detail: choice.reportingId,
      });
    }
    seenChoiceIds.add(choice.reportingId);
  }
  return issues;
}

/**
 * Phase 5: draws and banks. A draw needs a bank; draws together can't ask a bank for more
 * questions than it has; an empty bank is likely unfinished.
 */
function bankIssues(course: Course): Issue[] {
  const issues: Issue[] = [];
  const banks = new Set((course.banks ?? []).map((bank) => bank.id));
  const asked = new Map<string, number>();
  for (const slide of flowSlides(course)) {
    const draw = slide.draw;
    if (!draw) continue;
    if (draw.from.length === 0 || draw.from.some((part) => !banks.has(part.bankId))) {
      issues.push({ severity: 'error', code: 'drawNoBank', slideId: slide.id });
      continue;
    }
    for (const part of draw.from) {
      const has = bankQuestions(course, part.bankId).length;
      const total = (asked.get(part.bankId) ?? 0) + (part.count ?? has);
      asked.set(part.bankId, total);
      if (has > 0 && total > has) {
        issues.push({
          severity: 'error',
          code: 'drawTooMany',
          slideId: slide.id,
          bankId: part.bankId,
          detail: `${total}/${has}`,
        });
      }
    }
  }
  for (const bank of course.banks ?? []) {
    if (bankQuestions(course, bank.id).length === 0) {
      issues.push({ severity: 'warning', code: 'emptyBank', bankId: bank.id });
    }
  }
  return issues;
}

/**
 * Phase 5 (ADR 0042): a time limit learners can't ask more time for needs the author's reason
 * in each language, which the accessibility statement in the player's menu gives. A course
 * without the menu hides it.
 */
function timeLimitIssues(course: Course): Issue[] {
  const issues: Issue[] = [];
  let fixed = false;
  for (const slide of flowSlides(course)) {
    const limit = slide.result?.timeLimit;
    if (!limit || limit.moreTime) continue;
    fixed = true;
    for (const language of LANGUAGES) {
      if (!limit.noMoreTimeReason?.[language]?.trim()) {
        issues.push({ severity: 'error', code: 'noMoreTimeReason', slideId: slide.id, language });
      }
    }
  }
  if (fixed && !course.settings.player.showMenu) {
    issues.push({ severity: 'warning', code: 'statementHidden' });
  }
  return issues;
}
