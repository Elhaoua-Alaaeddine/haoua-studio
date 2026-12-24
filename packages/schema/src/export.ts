import {
  type Asset,
  type BoxStyle,
  type Choice,
  type ChoicePicture,
  COURSE_FORMAT_VERSION,
  type Course,
  type CourseMusic,
  type CourseObject,
  type CourseSettings,
  type CustomFont,
  type Emphasis,
  type FontFile,
  type GradedAnswer,
  LANGUAGES,
  type Language,
  type Layer,
  type LocalizedText,
  type MediaRef,
  mapDrawingColours,
  type NumericAnswer,
  type Palette,
  plainText,
  type Question,
  type QuestionDraw,
  type QuestionType,
  type ResultSettings,
  type RichText,
  resolveColour,
  roleColour,
  type ShapeKind,
  type Slide,
  type SlideKind,
  type SlideTransition,
  type TableObject,
  type Trigger,
  type Variable,
  type VariableType,
  withoutPlaceholderFrame,
} from '@haoua/course-format';
import * as Y from 'yjs';
import { accessibilityContact } from './accessibility';
import { BACKGROUND_ID, backgroundLayer } from './background';
import { bankField, readBanks, readDraw, slideEntities } from './banks';
import { layerAudio, partSegments, slideSegments } from './clips';
import { plain } from './course-doc';
import { DEFAULT_SETTINGS, DEFAULT_SLIDE_DURATION_MS, DEFAULT_STYLES } from './defaults';
import { readDetails, resolveDetails } from './details';
import { readEmphasis } from './emphasis';
import { readLanguageSettings } from './language-settings';
import { readLocalized } from './localized';
import { readDate, readMusic } from './media';
import { readNavigation } from './navigation';
import { orderedIds } from './order';
import { readPalette } from './palette';
import { readPaths, readTransition } from './paths';
import { readLogos } from './profile';
import { readContent, readGeometry, readMedia, readTextDirection } from './read';
import { readRichText } from './rich-text';
import {
  getArray,
  getBoolean,
  getEntity,
  getNumber,
  getRoots,
  getString,
  type YEntity,
} from './roots';
import { readScenario } from './scenario';
import { readScenarioVideo } from './scenario-video';
import type { Segment } from './script';
import { effectiveStates, layerOpeners, readStoredStates, type StoredStates } from './states';
import { DEFAULT_LAYER_DURATION_MS, readAnimations, readCuePoints } from './timeline';
import { variantRich } from './variant-values';
import { readVariantSettings } from './variants';
import { readDrawing, readGlyph, readMotion, readParts } from './vectors';
import { readVideoCaptions } from './video';

/**
 * The plain, versioned course the player reads (ADR 0004). Read-only: the document is not
 * changed. Collections come out in display order; anything unknown or damaged is skipped.
 */
/**
 * `resolveDetails: false` keeps company details as references and `{Name}`, as the editor
 * shows them; preview, publishing and the pre-publish check use the resolved course.
 */
export function toCourseJson(doc: Y.Doc, options: { resolveDetails?: boolean } = {}): Course {
  const roots = getRoots(doc);
  const palette = readPalette(roots.settings);
  const logos = readLogos(roots.settings);
  // Phase 5: bank slides come after the course's own, bank by bank.
  const slides = slideEntities(roots)
    .map((slide) => readSlide(slide, roots))
    .map((slide) => resolveSlideColours(slide, palette))
    .map((slide) => resolveLogoSlots(slide, logos));
  // The course background (stage Q): read and resolved as a slide's base layer would be.
  const background = readBackground(roots, palette, logos);
  const read = readSettings(roots.settings);
  // The player's accent follows its colour role (stage J2), primary for older courses.
  const accent = resolveColour(read.player.accent ?? roleColour('primary'), palette);
  const settings = { ...read, player: { ...read.player, accent } };
  // Company details are written out (stage J2): the player never sees a placeholder.
  const details = options.resolveDetails === false ? [] : readDetails(doc);
  const contact = accessibilityContact(readDetails(doc));
  return resolveDetails(
    {
      formatVersion: COURSE_FORMAT_VERSION,
      id: getString(roots.meta, 'courseId'),
      title: readLocalized(getEntity(roots.settings, 'title')),
      settings,
      variables: ordered(roots.variableOrder, roots.variables).flatMap(readVariable),
      slides,
      ...(roots.banks.size ? { banks: readBanks(roots) } : {}),
      ...(contact ? { accessibilityContact: contact } : {}),
      ...(background ? { background } : {}),
      assets: referencedAssets(
        background ? [...slides, backgroundAsSlide(background)] : slides,
        settings.logo,
        roots.assets,
        settings.music,
        settings.fontFiles,
        settings.customFonts,
      ),
    },
    details,
  );
}

/**
 * One slide as `toCourseJson` reads it, its colours and logo slots resolved, without reading
 * the rest of the course: for measuring its text while an outline is built (Session 3, ADR
 * 0049). Null when there is no such slide.
 */
export function slideJson(doc: Y.Doc, slideId: string): Slide | null {
  const roots = getRoots(doc);
  const slide = roots.slides.get(slideId);
  if (!(slide instanceof Y.Map)) return null;
  return resolveLogoSlots(
    resolveSlideColours(readSlide(slide as YEntity, roots), readPalette(roots.settings)),
    readLogos(roots.settings),
  );
}

function ordered<T>(order: Y.Array<string> | undefined, entities: Y.Map<T> | undefined): YEntity[] {
  if (!order || !entities) return [];
  return orderedIds(order, entities).flatMap((id) => {
    const entity = entities.get(id);
    return entity instanceof Y.Map ? [entity as YEntity] : [];
  });
}

function children(parent: YEntity, mapKey: string, orderKey: string): YEntity[] {
  return ordered(getArray<string>(parent, orderKey), getEntity(parent, mapKey));
}

// The course background -------------------------------------------------------------------

/**
 * The course background as a slide with only a base layer, the way the editor edits it. An
 * empty background is an empty layer.
 */
export function backgroundAsSlide(background: Layer | undefined): Slide {
  return {
    id: BACKGROUND_ID,
    kind: 'content',
    title: { en: '', ar: '' },
    durationMs: 0,
    base: background ?? { id: BACKGROUND_ID, name: '', objects: [], triggers: [] },
    layers: [],
  };
}

/** The background's objects, colours and logos resolved; none while it is empty. */
function readBackground(
  roots: ReturnType<typeof getRoots>,
  palette: Palette,
  logos: ReturnType<typeof readLogos>,
): Layer | null {
  const layer = backgroundLayer(roots);
  const objects = children(layer, 'objects', 'objectOrder').flatMap(readObject);
  if (!objects.length) return null;
  const read: Layer = { id: BACKGROUND_ID, name: '', objects, triggers: [] };
  return resolveLogoSlots(resolveSlideColours(backgroundAsSlide(read), palette), logos).base;
}

// Logos ---------------------------------------------------------------------------------------

/** A logo slot shows the course's logo for it (the client profile's), or nothing yet. */
function resolveLogoSlots(slide: Slide, logos: ReturnType<typeof readLogos>): Slide {
  const layer = (l: Layer): Layer => ({
    ...l,
    objects: l.objects.map((object) =>
      object.type === 'image' && object.logo
        ? { ...object, media: logos[object.logo] ?? { base: null } }
        : object,
    ),
  });
  return { ...slide, base: layer(slide.base), layers: slide.layers.map(layer) };
}

// Colours -------------------------------------------------------------------------------------

/** Roles become `#RRGGBB`, so course.json and the player only see fixed colours. */
function resolveSlideColours(slide: Slide, palette: Palette): Slide {
  const layer = (l: Layer): Layer => ({ ...l, objects: l.objects.map(resolveObject) });
  // Buttons that open a layer get a visited tick (stage Q).
  const openers = layerOpeners([slide.base, ...slide.layers]);
  const resolveObject = (object: CourseObject): CourseObject => {
    const resolved = { ...object } as CourseObject & {
      style?: BoxStyle;
      content?: Record<Language, RichText>;
    };
    // States: as stored, roles included, until here; then resolved, a button's automatic ones
    // worked out.
    const states = effectiveStates(
      object,
      (object.states ?? {}) as StoredStates,
      palette,
      openers.has(object.id),
    );
    if (states) resolved.states = states;
    else delete resolved.states;
    if (resolved.style) {
      const style = resolved.style;
      resolved.style = {
        ...style,
        fill: resolveColour(style.fill, palette),
        stroke: resolveColour(style.stroke, palette),
        text: { ...style.text, color: resolveColour(style.text.color, palette) },
      };
    }
    if (resolved.type === 'icon') resolved.colour = resolveColour(resolved.colour, palette);
    if (resolved.emphasis?.colour) {
      resolved.emphasis = {
        ...resolved.emphasis,
        colour: resolveColour(resolved.emphasis.colour, palette) ?? resolved.emphasis.colour,
      };
    }
    if (resolved.type === 'illustration') {
      resolved.illustration = {
        ...resolved.illustration,
        drawing: mapDrawingColours(resolved.illustration.drawing, (colour) =>
          resolveColour(colour, palette),
        ),
      };
    }
    if (resolved.content) {
      const content = resolved.content;
      // Every language's words, a dialect's too (ADR 0053), with their colour roles resolved.
      resolved.content = Object.fromEntries(
        Object.entries(content).map(([language, rich]) => [
          language,
          resolveMarks(rich as RichText, palette),
        ]),
      ) as Record<Language, RichText>;
    }
    // Phase 5: a table's header fill and its cells' text colours.
    if (resolved.type === 'table') {
      resolved.headerFill = resolveColour(resolved.headerFill, palette);
      resolved.rows = resolved.rows.map((row) => ({
        ...row,
        cells: row.cells.map((cell) => ({
          ...cell,
          content: Object.fromEntries(
            Object.entries(cell.content).map(([language, rich]) => [
              language,
              resolveMarks(rich as RichText, palette),
            ]),
          ) as Record<Language, RichText>,
        })),
      }));
    }
    return resolved;
  };
  return { ...slide, base: layer(slide.base), layers: slide.layers.map(layer) };
}

function resolveMarks(rich: RichText, palette: Palette): RichText {
  return rich.map((block) =>
    block.type === 'paragraph'
      ? {
          ...block,
          content: block.content.map((inline) =>
            inline.type === 'text' && inline.marks?.color
              ? {
                  ...inline,
                  marks: { ...inline.marks, color: resolveColour(inline.marks.color, palette) },
                }
              : inline,
          ),
        }
      : { ...block, items: block.items.map((item) => resolveMarks(item, palette)) },
  );
}

// Settings and variables ----------------------------------------------------------------------

function readSettings(settings: YEntity): CourseSettings {
  /** A stored group of settings, or nothing when it's missing or damaged. */
  const group = <K extends 'stage' | 'textDirection' | 'fonts' | 'quiz' | 'player'>(
    key: K,
  ): Partial<CourseSettings[K]> => {
    const value = settings.get(key);
    return value && typeof value === 'object' ? plain(value as Partial<CourseSettings[K]>) : {};
  };
  const language = settings.get('defaultLanguage');
  const labels = getEntity(settings, 'labels');
  const readLabels = (language: Language): Record<string, string> => {
    const map = labels ? getEntity(labels, language) : undefined;
    if (!map) return {};
    return Object.fromEntries(
      [...map.entries()].filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
    );
  };
  return {
    stage: { ...DEFAULT_SETTINGS.stage, ...group('stage') },
    defaultLanguage: LANGUAGES.includes(language as Language)
      ? (language as Language)
      : DEFAULT_SETTINGS.defaultLanguage,
    // Decision 59: a one-language course says so; both is the default and isn't written.
    ...(settings.get('languages') === 'en' || settings.get('languages') === 'ar'
      ? { languages: settings.get('languages') as Language }
      : {}),
    textDirection: { ...DEFAULT_SETTINGS.textDirection, ...group('textDirection') },
    numerals: settings.get('numerals') === 'arab' ? 'arab' : 'latn',
    fonts: { ...DEFAULT_SETTINGS.fonts, ...group('fonts') },
    quiz: { ...DEFAULT_SETTINGS.quiz, ...group('quiz') },
    player: { ...DEFAULT_SETTINGS.player, ...group('player') },
    labels: { en: readLabels('en'), ar: readLabels('ar') },
    // Dialects (ADR 0053): only in a course that has them, so older courses export as before.
    ...readVariantSettings(settings),
    // Added languages (ADR 0053): only in a course that has them, as dialects.
    ...readLanguageSettings(settings),
    ...readLogo(settings),
    // Stage U: the course's music and last day.
    ...(readMusic(settings.get('music'))
      ? { music: readMusic(settings.get('music')) as CourseMusic }
      : {}),
    ...(readDate(settings.get('expiresOn'))
      ? { expiresOn: readDate(settings.get('expiresOn')) as string }
      : {}),
  };
}

function readLogo(settings: YEntity): { logo?: MediaRef } {
  const logo = settings.get('logo');
  if (!logo || typeof logo !== 'object') return {};
  const { base, en, ar } = logo as Record<string, unknown>;
  return {
    logo: {
      base: typeof base === 'string' ? base : null,
      ...(typeof en === 'string' ? { en } : {}),
      ...(typeof ar === 'string' ? { ar } : {}),
    },
  };
}

const VARIABLE_TYPES: readonly VariableType[] = ['boolean', 'number', 'text'];

function readVariable(variable: YEntity): Variable[] {
  const type = getString(variable, 'type') as VariableType;
  const defaultValue = variable.get('defaultValue');
  if (!VARIABLE_TYPES.includes(type)) return [];
  if (!['boolean', 'number', 'string'].includes(typeof defaultValue)) return [];
  return [
    {
      id: getString(variable, 'id'),
      name: getString(variable, 'name'),
      type,
      defaultValue: defaultValue as Variable['defaultValue'],
    },
  ];
}

// Slides and layers ---------------------------------------------------------------------------

const SLIDE_KINDS: readonly SlideKind[] = ['content', 'question', 'result'];

function readSlide(slide: YEntity, roots: ReturnType<typeof getRoots>): Slide {
  const kindValue = getString(slide, 'kind');
  const kind = SLIDE_KINDS.includes(kindValue as SlideKind) ? (kindValue as SlideKind) : 'content';
  const base = getEntity(slide, 'base');
  const layers = children(slide, 'layers', 'layerOrder');
  const question = getEntity(slide, 'question');
  const result = slide.get('result');
  const slideId = getString(slide, 'id');
  const segments = slideSegments(roots, slideId);
  const readLayer = (layer: YEntity) => readLayerOf(layer, roots, slideId, segments);
  return {
    id: getString(slide, 'id'),
    kind,
    title: readLocalized(getEntity(slide, 'title')),
    durationMs: getNumber(slide, 'durationMs', DEFAULT_SLIDE_DURATION_MS),
    base: base
      ? {
          ...readLayer(base),
          durationMs: getNumber(slide, 'durationMs', DEFAULT_SLIDE_DURATION_MS),
        }
      : { id: '', name: '', objects: [], triggers: [] },
    layers: layers.map(readLayer),
    ...(kind === 'question' && question
      ? { question: readQuestion(question, [base, ...layers]) }
      : {}),
    ...(slide.get('hideBackground') === true ? { hideBackground: true } : {}),
    ...readNavigation(slide),
    ...readScenario(slide),
    ...readScenarioVideo(slide),
    ...(readTransition(slide.get('transition'))
      ? { transition: readTransition(slide.get('transition')) as SlideTransition }
      : {}),
    ...(kind === 'result' && result && typeof result === 'object'
      ? { result: plain(result as ResultSettings) }
      : {}),
    ...bankField(roots, slide),
    ...(kind === 'content' && readDraw(slide.get('draw'))
      ? { draw: readDraw(slide.get('draw')) as QuestionDraw }
      : {}),
  };
}

function readLayerOf(
  layer: YEntity,
  roots: ReturnType<typeof getRoots>,
  slideId: string,
  segments: readonly Segment[],
): Layer {
  const id = getString(layer, 'id');
  const audio = layerAudio(roots, slideId, id, segments);
  return {
    id,
    name: getString(layer, 'name'),
    objects: inPanels(
      children(layer, 'objects', 'objectOrder')
        .flatMap(readObject)
        .map((object) => withPartSegments(object, segments)),
    ),
    triggers: children(layer, 'triggers', 'triggerOrder').map(readTrigger),
    durationMs: getNumber(layer, 'durationMs', DEFAULT_LAYER_DURATION_MS),
    cuePoints: readCuePoints(layer.get('cuePoints')),
    ...(layer.get('hideOthers') === true ? { hideOthers: true } : {}),
    ...(layer.get('modal') === true ? { modal: true } : {}),
    ...(layer.get('pauseSlide') === true ? { pauseSlide: true } : {}),
    ...(audio.length ? { audio } : {}),
  };
}

/**
 * A `panelId` names a panel on the same layer (stage S), and a `groupId` a group (Phase 5);
 * one that doesn't is dropped.
 */
function inPanels(objects: CourseObject[]): CourseObject[] {
  const panels = new Set(objects.filter((o) => o.type === 'panel').map((o) => o.id));
  const groups = new Set(objects.filter((o) => o.type === 'group').map((o) => o.id));
  return objects.map((object) => {
    let out = object;
    if (out.panelId && !(panels.has(out.panelId) && out.type !== 'panel')) {
      const { panelId: _gone, ...rest } = out;
      out = rest as CourseObject;
    }
    if (out.groupId && !(groups.has(out.groupId) && out.type !== 'group')) {
      const { groupId: _gone, ...rest } = out;
      out = rest as CourseObject;
    }
    return out;
  });
}

/**
 * Points that enter with their segments (stage N): which segment each part of the text is, in
 * each language, matched by its text.
 */
function withPartSegments(object: CourseObject, segments: readonly Segment[]): CourseObject {
  if (!('content' in object)) return object;
  const content = object.content;
  return {
    ...object,
    animations: object.animations.map((spec) =>
      spec.byParagraph?.bySegment
        ? {
            ...spec,
            byParagraph: {
              ...spec.byParagraph,
              segments: Object.fromEntries(
                LANGUAGES.map((language) => {
                  // Matched by text; where a part is only part of a segment, as an outline
                  // can put it, the code the outline stored.
                  const stored = spec.byParagraph?.segments?.[language] ?? [];
                  const found = partSegments(content[language], segments, language);
                  return [language, found.map((code, i) => code ?? stored[i] ?? null)];
                }),
              ),
            },
          }
        : spec,
    ),
  };
}

function readTrigger(trigger: YEntity): Trigger {
  const list = (key: string) => {
    const value = trigger.get(key);
    return Array.isArray(value) ? plain(value) : [];
  };
  return {
    id: getString(trigger, 'id'),
    enabled: getBoolean(trigger, 'enabled', true),
    event: plain(trigger.get('event') as Trigger['event']),
    conditions: list('conditions'),
    // Stage T: "any of these"; all of them otherwise, as before.
    ...(trigger.get('match') === 'any' ? { match: 'any' as const } : {}),
    actions: list('actions'),
  };
}

// Objects -------------------------------------------------------------------------------------

function readObject(object: YEntity): CourseObject[] {
  const timeline = object.get('timeline');
  const common = {
    id: getString(object, 'id'),
    name: getString(object, 'name'),
    geometry: readGeometry(object),
    altText: readLocalized(getEntity(object, 'altText')),
    decorative: getBoolean(object, 'decorative', false),
    tabOrder:
      typeof object.get('tabOrder') === 'number' ? (object.get('tabOrder') as number) : null,
    timeline:
      timeline && typeof timeline === 'object'
        ? (plain(timeline) as CourseObject['timeline'])
        : { startMs: 0, endMs: null },
    animations: readAnimations(
      (getArray<CourseObject['animations'][number]>(object, 'animations')?.toArray() ?? []).map(
        plain,
      ),
    ),
    hiddenAtStart: getBoolean(object, 'hiddenAtStart', false),
    ...(readEmphasis(object.get('emphasis'))
      ? { emphasis: readEmphasis(object.get('emphasis')) as Emphasis }
      : {}),
    // As stored for now; resolveSlideColours works out what the player gets.
    ...(object.get('states')
      ? {
          states: readStoredStates(object.get('states')) as NonNullable<CourseObject['states']>,
        }
      : {}),
    ...readStartsWith(object.get('startsWith')),
    ...(readPaths(object.get('paths')).length ? { paths: readPaths(object.get('paths')) } : {}),
    ...(typeof object.get('panelId') === 'string'
      ? { panelId: object.get('panelId') as string }
      : {}),
    ...(typeof object.get('groupId') === 'string'
      ? { groupId: object.get('groupId') as string }
      : {}),
  };
  const shape = (
    getString(object, 'shape', 'rectangle') === 'ellipse' ? 'ellipse' : 'rectangle'
  ) as ShapeKind;

  switch (getString(object, 'type')) {
    case 'text':
      return [{ ...common, type: 'text', ...textParts(object, 'text') }];
    case 'button':
      return [{ ...common, type: 'button', ...textParts(object, 'button') }];
    case 'shape':
      return [{ ...common, type: 'shape', shape, ...textParts(object, 'shape') }];
    case 'choiceList':
      return [{ ...common, type: 'choiceList', style: readStyle(object, 'choiceList') }];
    case 'panel':
      return [{ ...common, type: 'panel', style: readStyle(object, 'panel') }];
    case 'group':
      return [{ ...common, type: 'group' }];
    case 'table':
      return [{ ...common, type: 'table', ...readTable(object) }];
    case 'image': {
      const fit = getString(object, 'fit', 'contain');
      const crop = object.get('crop');
      return [
        {
          ...common,
          type: 'image',
          ...logoField(object),
          media: readMedia(object),
          fit: fit === 'cover' || fit === 'fill' ? fit : 'contain',
          crop:
            crop && typeof crop === 'object'
              ? plain(crop as { x: number; y: number; width: number; height: number })
              : null,
        },
      ];
    }
    case 'hotspot':
      return [{ ...common, type: 'hotspot', shape }];
    case 'video':
      return [
        {
          ...common,
          type: 'video',
          media: readMedia(object),
          poster: readMedia(object, 'poster'),
          fit: getString(object, 'fit', 'contain') === 'cover' ? 'cover' : 'contain',
          start: getString(object, 'start', 'timeline') === 'trigger' ? 'trigger' : 'timeline',
          muted: getBoolean(object, 'muted', false),
          captions: readVideoCaptions(object),
        },
      ];
    case 'icon': {
      const glyph = readGlyph(object.get('glyph'));
      if (!glyph) return [];
      return [
        {
          ...common,
          type: 'icon',
          glyph,
          colour: getString(object, 'colour', roleColour('primary')),
          motion: readMotion(object.get('motion')),
          swapTo: readGlyph(object.get('swapTo')),
        },
      ];
    }
    case 'illustration': {
      const stored = object.get('illustration');
      const { id, placeholder, drawing } = (stored ?? {}) as Record<string, unknown>;
      const read = readDrawing(drawing);
      if (!read) return [];
      return [
        {
          ...common,
          type: 'illustration',
          illustration: {
            id: typeof id === 'string' ? id : '',
            placeholder: placeholder === true,
            // The frame courses kept from our first placeholders never shows (ADR 0050).
            drawing: placeholder === true ? withoutPlaceholderFrame(read) : read,
          },
          parts: readParts(object.get('parts')),
        },
      ];
    }
    default:
      // An object type from a newer editor: leave it out rather than break the course.
      return [];
  }
}

function readStartsWith(value: unknown): { startsWith?: { segment: string; offsetMs: number } } {
  if (!value || typeof value !== 'object') return {};
  const { segment, offsetMs } = value as Record<string, unknown>;
  if (typeof segment !== 'string' || !segment) return {};
  const offset = typeof offsetMs === 'number' && Number.isFinite(offsetMs) ? offsetMs : 0;
  return { startsWith: { segment, offsetMs: offset } };
}

function logoField(object: YEntity): { logo?: 'client' | 'ours' } {
  const slot = object.get('logo');
  return slot === 'client' || slot === 'ours' ? { logo: slot } : {};
}

function textParts(object: YEntity, type: 'text' | 'button' | 'shape') {
  return {
    ...(object.get('everyLanguage') === true ? { everyLanguage: true as const } : {}),
    content: readContent(object),
    textDirection: readTextDirection(object),
    style: readStyle(object, type),
  };
}

function readStyle(object: YEntity, type: keyof typeof DEFAULT_STYLES): BoxStyle {
  const base = DEFAULT_STYLES[type];
  const stored = object.get('style');
  const style = stored && typeof stored === 'object' ? (plain(stored) as Partial<BoxStyle>) : {};
  return { ...base, ...style, text: { ...base.text, ...style.text } };
}

// Quiz ----------------------------------------------------------------------------------------

const QUESTION_TYPES: readonly QuestionType[] = [
  'multipleChoice',
  'trueFalse',
  'multipleResponse',
  'graded',
  'dragDrop',
  'matching',
  'sequence',
  'textEntry',
  'numeric',
];

function readQuestion(question: YEntity, layers: Array<YEntity | undefined>): Question {
  const stored = getString(question, 'type');
  const type: QuestionType = QUESTION_TYPES.includes(stored as QuestionType)
    ? (stored as QuestionType)
    : 'multipleChoice';
  const correct = question.get('correctChoiceId');
  const several = question.get('correctChoiceIds');
  const graded = question.get('correctWhen') as GradedAnswer | undefined;
  const feedback = question.get('feedback');
  return {
    reportingId: getString(question, 'reportingId'),
    type,
    prompt: promptText(getString(question, 'promptObjectId'), layers),
    choices: children(question, 'choices', 'choiceOrder').map(readChoice),
    correctChoiceId: typeof correct === 'string' ? correct : null,
    ...(type === 'multipleResponse'
      ? {
          correctChoiceIds: Array.isArray(several)
            ? several.filter((id): id is string => typeof id === 'string')
            : [],
        }
      : {}),
    ...(type === 'graded'
      ? {
          correctWhen: {
            conditions: Array.isArray(graded?.conditions) ? plain(graded.conditions) : [],
            match: graded?.match === 'any' ? ('any' as const) : ('all' as const),
          },
        }
      : {}),
    ...readNewKinds(question, type),
    shuffle: getBoolean(question, 'shuffle', false),
    // Questions made before the setting existed read as on, its default.
    showResultOnChoices: getBoolean(question, 'showResultOnChoices', true),
    points: getNumber(question, 'points', 1),
    feedback:
      feedback && typeof feedback === 'object'
        ? (plain(feedback) as Question['feedback'])
        : { correctLayerId: null, incorrectLayerId: null },
  };
}

/** A choice, item or place, with its picture (30 Nov) when it has a usable one. */
function readChoice(choice: YEntity): Choice {
  const picture = choice.get('picture') as ChoicePicture | undefined;
  const usable =
    picture &&
    ((picture.kind === 'icon' && !!picture.glyph?.drawing) ||
      (picture.kind === 'image' && !!picture.media && typeof picture.media === 'object'));
  return {
    id: getString(choice, 'id'),
    reportingId: getString(choice, 'reportingId'),
    text: readLocalized(getEntity(choice, 'text')),
    ...(usable ? { picture: plain(picture) as ChoicePicture } : {}),
  };
}

/** Phase 5: the parts of drag and drop, matching, text entry and numeric questions. */
function readNewKinds(question: YEntity, type: QuestionType): Partial<Question> {
  const parts: Partial<Question> = {};
  if (type === 'dragDrop' || type === 'matching') {
    const targets = question.get('targets');
    parts.targets =
      targets instanceof Y.Map ? children(question, 'targets', 'targetOrder').map(readChoice) : [];
    const pairs = question.get('pairs');
    parts.pairs =
      pairs && typeof pairs === 'object'
        ? Object.fromEntries(
            Object.entries(pairs as Record<string, unknown>).filter(
              (entry): entry is [string, string] => typeof entry[1] === 'string',
            ),
          )
        : {};
  }
  if (type === 'matching') {
    parts.matchBy = question.get('matchBy') === 'dropdown' ? 'dropdown' : 'drag';
  }
  if (type === 'textEntry') {
    const answers = question.get('answers') as Partial<Record<Language, unknown>> | undefined;
    const list = (value: unknown) =>
      Array.isArray(value)
        ? value.filter((answer): answer is string => typeof answer === 'string')
        : [];
    parts.answers = { en: list(answers?.en), ar: list(answers?.ar) };
    parts.exact = getBoolean(question, 'exact', false);
  }
  if (type === 'numeric') {
    const numeric = question.get('numeric') as Partial<NumericAnswer> | undefined;
    const from =
      typeof numeric?.from === 'number' && Number.isFinite(numeric.from) ? numeric.from : 0;
    const to = typeof numeric?.to === 'number' && Number.isFinite(numeric.to) ? numeric.to : from;
    parts.numeric = { from: Math.min(from, to), to: Math.max(from, to) };
  }
  return parts;
}

/** The plain text of the prompt object, used for the LMS interaction description. */
function promptText(objectId: string, layers: Array<YEntity | undefined>): LocalizedText {
  for (const layer of layers) {
    const objects = layer ? getEntity(layer, 'objects') : undefined;
    const object = objects ? getEntity(objects, objectId) : undefined;
    if (object) {
      const content = readContent(object);
      return { en: plainText(content.en), ar: plainText(content.ar) };
    }
  }
  return { en: '', ar: '' };
}

// Assets --------------------------------------------------------------------------------------

/** Registered assets that some object uses, in order of first use. */
function referencedAssets(
  slides: Slide[],
  logo: MediaRef | undefined,
  assets: Y.Map<unknown>,
  music?: CourseMusic,
  fontFiles?: Record<string, FontFile>,
  customFonts?: CustomFont[],
): Asset[] {
  const keys = new Set<string>();
  // An added language's own font file (ADR 0053).
  for (const file of Object.values(fontFiles ?? {})) keys.add(file.asset);
  // The course's custom fonts (ADR 0060): a package keeps only those it uses (withUsedFonts).
  for (const font of customFonts ?? []) for (const face of font.faces) keys.add(face.asset);
  // Every version: shared, English, Arabic, and a dialect's or added language's own (stage AP).
  const collect = (media: MediaRef) => {
    for (const key of Object.values(media)) {
      if (typeof key === 'string') keys.add(key);
    }
  };
  if (logo) collect(logo);
  if (music) keys.add(music.asset);
  for (const slide of slides) {
    for (const layer of [slide.base, ...slide.layers]) {
      for (const object of layer.objects) {
        if (object.type === 'image' || object.type === 'video') collect(object.media);
        if (object.type === 'video') collect(object.poster);
      }
      for (const clip of layer.audio ?? []) keys.add(clip.asset);
    }
    // 30 Nov: pictures on drag and drop items and places.
    for (const choice of [...(slide.question?.choices ?? []), ...(slide.question?.targets ?? [])]) {
      if (choice.picture?.kind === 'image') collect(choice.picture.media);
    }
  }
  return [...keys].flatMap((key) => {
    const asset = assets.get(key);
    return asset && typeof asset === 'object' ? [plain(asset as Asset)] : [];
  });
}

/** A table's rows, columns and cells (Phase 5): cells missing from the map read as empty. */
function readTable(object: YEntity): Omit<TableObject, keyof ObjectBaseOf | 'type'> {
  const order = (key: string) => {
    const list = object.get(key);
    return list instanceof Y.Array ? (list.toArray() as string[]) : [];
  };
  const rowIds = order('rowOrder');
  const columnIds = order('columnOrder');
  const widths = getEntity(object, 'columnWidths');
  const cells = getEntity(object, 'cells');
  const header = object.get('header') as { row?: unknown; column?: unknown } | undefined;
  const fill = object.get('headerFill');
  return {
    columns: columnIds.map((id) => {
      const width = widths?.get(id);
      return { id, width: typeof width === 'number' && width > 0 ? width : 1 };
    }),
    rows: rowIds.map((rowId) => ({
      id: rowId,
      cells: columnIds.map((columnId) => {
        const id = `${rowId}:${columnId}`;
        const cell = cells?.get(id);
        const content = cell instanceof Y.Map ? (cell.get('content') as Y.Map<unknown>) : null;
        return {
          id,
          content: {
            ...(Object.fromEntries(
              LANGUAGES.map((language) => {
                const fragment = content?.get(language);
                return [language, fragment instanceof Y.XmlFragment ? readRichText(fragment) : []];
              }),
            ) as Record<Language, RichText>),
            // Dialects (ADR 0053): a variant's own words, where it has them.
            ...variantRich(content ?? undefined),
          },
        };
      }),
    })),
    header: { row: header?.row !== false, column: header?.column === true },
    style: readStyle(object, 'table'),
    headerFill: typeof fill === 'string' ? fill : null,
  };
}

type ObjectBaseOf = Omit<
  TableObject,
  'type' | 'columns' | 'rows' | 'header' | 'style' | 'headerFill'
>;
