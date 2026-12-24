import {
  type Action,
  type AddedLanguage,
  type AnimationSpec,
  type Asset,
  type BoxStyle,
  type Caption,
  type ChoicePicture,
  type ColourRole,
  type Condition,
  type CourseMusic,
  type CourseSettings,
  type CropRect,
  type CuePoint,
  type CustomFont,
  type DirectionOverride,
  type Emphasis,
  type GradedAnswer,
  type IconGlyph,
  type IllustrationObject,
  type IllustrationPart,
  isBaseLanguage,
  isEmptyValue,
  LANGUAGES,
  type Language,
  type LanguageId,
  type LanguageVariant,
  type LocalizedText,
  languageIdOf,
  type MediaRef,
  type Motion,
  type MotionPath,
  type NumericAnswer,
  type ObjectStateName,
  type Palette,
  plainText,
  type QuestionDraw,
  type QuestionType,
  type Rect,
  type ResultSettings,
  type RichText,
  resolveGeometry,
  roleColour,
  type ShapeKind,
  type SlideKind,
  type SlideTransition,
  type StateLook,
  type TextStyle,
  type TimeLimit,
  type TimelineRange,
  type TriggerEvent,
  type VariableType,
  type VariableValue,
  variantIdOf,
} from '@haoua/course-format';
import * as Y from 'yjs';
import { BACKGROUND_ID, backgroundSlide } from './background';
import { readClip, type StoredClip, slideClips } from './clips';
import { cloneWithIds, collectEntityIds } from './clone';
import {
  DEFAULT_PUBLISH,
  DEFAULT_SETTINGS,
  DEFAULT_SLIDE_DURATION_MS,
  DEFAULT_STYLES,
  DEFAULT_TRIGGERS,
  type PublishSettings,
  type PublishStandard,
  readLrs,
  readStandard,
  TRUE_FALSE_CHOICES,
} from './defaults';
import { type Detail, isDetailName, readDetails } from './details';
import { readEmphasis } from './emphasis';
import { type IdGenerator, newId } from './ids';
import {
  type AddedLanguageInit,
  fontFamilyFor,
  languageProblem,
  readLanguageSettings,
} from './language-settings';
import { localizedMap } from './localized';
import { type AudioImport, readAudioImport, readDate, readMusic } from './media';
import { type SlideNavigation, writeNavigation } from './navigation';
import { moveId, orderedIds, removeId } from './order';
import { LOCAL_ORIGIN, RECORD_ORIGIN } from './origins';
import { readPalette } from './palette';
import { readPaths, readTransition } from './paths';
import { readGeometry } from './read';
import { choicePrefix, labelSuffix, reportingLabel } from './reporting-label';
import { readRichText, writeRichText } from './rich-text';
import {
  type CourseRoots,
  getEntity,
  getRoots,
  getString,
  requireArray,
  requireEntity,
  type YEntity,
} from './roots';
import { writeScenario } from './scenario';
import {
  codePrefix,
  isSegmentCode,
  nextSegmentCode,
  readSegment,
  type Segment,
  type SegmentInit,
  type SegmentKind,
  slideCodePrefix,
} from './script';
import { readStoredStates, type StoredStates } from './states';
import {
  DEFAULT_LAYER_DURATION_MS,
  MIN_DURATION_MS,
  readAnimations,
  readCuePoints,
} from './timeline';
import { removeVariantValues, setLocalizedValue, setRichValue } from './variant-values';
import { readVariantSettings, variantProblem } from './variants';
import { readParts } from './vectors';
import { SCHEMA_VERSION } from './version';

export interface CourseInit {
  title: Partial<LocalizedText>;
  courseId?: string;
  /** ISO 8601. Defaults to now. */
  createdAt?: string;
  settings?: Partial<Omit<CourseSettings, 'labels'>>;
}

export type { QuestionType } from '@haoua/course-format';

type SettingsGroup = 'stage' | 'textDirection' | 'fonts' | 'quiz' | 'player';

/** A change to course settings. Each group lists only what changes; the rest stays. */
export type SettingsPatch = {
  [K in SettingsGroup]?: Partial<CourseSettings[K]>;
} & Partial<Pick<CourseSettings, 'defaultLanguage' | 'numerals' | 'languages'>>;

const SETTINGS_GROUPS: readonly SettingsGroup[] = [
  'stage',
  'textDirection',
  'fonts',
  'quiz',
  'player',
];

export interface SlideInit {
  /** Session 3 (ADR 0048): an ID chosen beforehand, as an outline's new slide has. */
  id?: string;
  kind?: SlideKind;
  title?: Partial<LocalizedText>;
  /** Position in the slide list. Appended when omitted. */
  index?: number;
  durationMs?: number;
  /** Question slides only. */
  questionType?: QuestionType;
  /** Start with the kind's default trigger, as Storyline does. Defaults to true. */
  defaultTrigger?: boolean;
  /** Phase 5: the question bank it goes in, at `index` of the bank's slides. */
  bankId?: string;
}

export type RectInit = Pick<Rect, 'x' | 'y' | 'width' | 'height'> & { rotation?: number };
export type StyleInit = Partial<Omit<BoxStyle, 'text'>> & { text?: Partial<TextStyle> };

interface ObjectInitBase {
  name: string;
  rect: RectInit;
  /** Per-language geometry that falls back to `rect`. */
  geometryOverrides?: Partial<Record<Language, Partial<Rect>>>;
  altText?: Partial<LocalizedText>;
  decorative?: boolean;
  tabOrder?: number | null;
  timeline?: TimelineRange;
  hiddenAtStart?: boolean;
  /** Stage S: the scrolling panel it sits in. */
  panelId?: string;
  /** Phase 5: the group it is in. */
  groupId?: string;
}

interface TextInit {
  /** Its lines in every language at once (ADR 0059): a language choice slide's title. */
  everyLanguage?: boolean;
  style?: StyleInit;
  content?: Partial<Record<Language, RichText>>;
  textDirection?: Partial<Record<Language, DirectionOverride>>;
}

export type ObjectInit = ObjectInitBase &
  (
    | ({ type: 'text' | 'button' } & TextInit)
    | ({ type: 'shape'; shape?: ShapeKind } & TextInit)
    | { type: 'choiceList'; style?: StyleInit }
    | { type: 'panel'; style?: StyleInit }
    | { type: 'group' }
    | { type: 'table'; rows?: number; columns?: number; style?: StyleInit }
    | {
        type: 'image';
        media: MediaRef;
        fit?: 'contain' | 'cover' | 'fill';
        crop?: CropRect | null;
        /** A logo slot: shows the client profile's logo instead of `media` (stage J2). */
        logo?: 'client' | 'ours';
      }
    | { type: 'hotspot'; shape?: ShapeKind }
    | {
        type: 'video';
        media: MediaRef;
        poster?: MediaRef;
        fit?: 'contain' | 'cover';
        start?: 'timeline' | 'trigger';
        muted?: boolean;
        captions?: Partial<Record<Language, Caption[]>>;
      }
    | {
        type: 'icon';
        glyph: IconGlyph;
        /** A colour role or `#RRGGBB`; the course's primary colour by default. */
        colour?: string;
        motion?: Motion | null;
        swapTo?: IconGlyph | null;
      }
    | {
        type: 'illustration';
        illustration: IllustrationObject['illustration'];
        parts: IllustrationPart[];
      }
  );

/** Plain object fields the editor changes directly. */
export interface ObjectFields {
  name?: string;
  decorative?: boolean;
  tabOrder?: number | null;
  hiddenAtStart?: boolean;
  timeline?: TimelineRange;
  shape?: ShapeKind;
  fit?: 'contain' | 'cover' | 'fill';
  crop?: CropRect | null;
  glyph?: IconGlyph;
  colour?: string;
  motion?: Motion | null;
  swapTo?: IconGlyph | null;
  parts?: IllustrationPart[];
  /** Stage AA: an effect played while it shows, or null for none. */
  emphasis?: Emphasis | null;
  /** A video: with its timeline, or when a trigger plays it. */
  start?: 'timeline' | 'trigger';
  muted?: boolean;
}

const OBJECT_FIELDS: Record<keyof ObjectFields, 'all' | readonly string[]> = {
  name: 'all',
  decorative: 'all',
  tabOrder: 'all',
  hiddenAtStart: 'all',
  timeline: 'all',
  shape: ['shape', 'hotspot'],
  fit: ['image', 'video'],
  crop: ['image'],
  start: ['video'],
  muted: ['video'],
  emphasis: 'all',
  glyph: ['icon'],
  colour: ['icon'],
  motion: ['icon'],
  swapTo: ['icon'],
  parts: ['illustration'],
};

/** Where an object lives. */
export interface ObjectAddress {
  slideId: string;
  layerId: string;
  objectId: string;
}

export interface TriggerInit {
  event: TriggerEvent;
  actions: Action[];
  conditions?: Condition[];
  /** Stage T: all conditions must hold (the default), or any one of them. */
  match?: 'all' | 'any';
  enabled?: boolean;
}

export interface VariableInit {
  name: string;
  type: VariableType;
  defaultValue?: VariableValue;
}

export interface QuestionPatch {
  promptObjectId?: string | null;
  correctChoiceId?: string | null;
  /** Stage V, multiple response. */
  correctChoiceIds?: string[];
  /** Stage V, a graded slide. */
  correctWhen?: GradedAnswer;
  shuffle?: boolean;
  showResultOnChoices?: boolean;
  points?: number;
  feedback?: { correctLayerId: string | null; incorrectLayerId: string | null };
  /** Phase 5, drag and drop and matching: each item's right target. */
  pairs?: Record<string, string>;
  /** Phase 5, matching: dragged or chosen from drop-downs. */
  matchBy?: 'drag' | 'dropdown';
  /** Phase 5, text entry: the right answers in each language, and whether to compare exactly. */
  answers?: Record<Language, string[]>;
  exact?: boolean;
  /** Phase 5, numeric: the right number or range. */
  numeric?: NumericAnswer;
}

export interface CourseDocOptions {
  /** ID source; tests pass sequentialIds() for predictable output. */
  newId?: IdGenerator;
  /** Transaction origin; LOCAL_ORIGIN (tracked by undo) unless stated. */
  origin?: unknown;
}

const VARIABLE_DEFAULTS: Record<VariableType, VariableValue> = {
  boolean: false,
  number: 0,
  text: '',
};

/** JSON values are stored by reference in Yjs; copy them so later mutation can't leak in. */
export function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Writes to a course document. Every method runs in one transaction; wrap several calls in
 * `transact` to make them one undo step.
 */
export class CourseDoc {
  readonly roots: CourseRoots;
  private readonly createId: IdGenerator;
  private readonly origin: unknown;

  constructor(
    readonly doc: Y.Doc,
    options: CourseDocOptions = {},
  ) {
    this.roots = getRoots(doc);
    this.createId = options.newId ?? newId;
    this.origin = options.origin ?? LOCAL_ORIGIN;
  }

  transact<T>(fn: () => T): T {
    let result: { value: T } | undefined;
    this.doc.transact(() => {
      result = { value: fn() };
    }, this.origin);
    if (!result) throw new Error('The edit did not run.');
    return result.value;
  }

  // Course ------------------------------------------------------------------------------------

  initialize(init: CourseInit): void {
    this.transact(() => {
      const { meta, settings } = this.roots;
      if (meta.has('schemaVersion')) throw new Error('This course has already been set up.');
      meta.set('schemaVersion', SCHEMA_VERSION);
      meta.set('courseId', init.courseId ?? this.createId());
      meta.set('createdAt', init.createdAt ?? new Date().toISOString());
      settings.set('title', localizedMap(init.title));
      for (const [key, value] of Object.entries({ ...DEFAULT_SETTINGS, ...init.settings })) {
        settings.set(key, plain(value));
      }
      settings.set('labels', new Y.Map(LANGUAGES.map((language) => [language, new Y.Map()])));
      settings.set('publish', { ...DEFAULT_PUBLISH });
    });
  }

  /** Changes course settings; within a group, only the fields given change. */
  updateSettings(patch: SettingsPatch): void {
    this.transact(() => {
      const { settings } = this.roots;
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined) continue;
        if (SETTINGS_GROUPS.includes(key as SettingsGroup)) {
          const stored = settings.get(key);
          const current: object = stored && typeof stored === 'object' ? plain(stored) : {};
          settings.set(key, plain({ ...current, ...(value as object) }));
        } else {
          settings.set(key, value);
        }
      }
    });
  }

  /**
   * The result slide whose result goes to the LMS (stage V), or null for the default: the last
   * result slide.
   */
  setReportedResult(slideId: string | null): void {
    this.transact(() => {
      const stored = this.roots.settings.get('quiz');
      const { reportedResultId: _old, ...quiz } =
        stored && typeof stored === 'object'
          ? (plain(stored) as CourseSettings['quiz'])
          : DEFAULT_SETTINGS.quiz;
      this.roots.settings.set(
        'quiz',
        plain(slideId ? { ...quiz, reportedResultId: slideId } : quiz),
      );
    });
  }

  /** The course's music (stage U), or null for none. */
  setMusic(music: CourseMusic | null): void {
    this.transact(() => {
      const clean = readMusic(music);
      if (clean) this.roots.settings.set('music', plain(clean));
      else this.roots.settings.delete('music');
    });
  }

  /** How imported sound is converted (stage Z): bitrate and loudness. */
  audioImport(): AudioImport {
    return readAudioImport(this.roots.settings.get('audioImport'));
  }

  setAudioImport(patch: Partial<AudioImport>): void {
    this.transact(() => {
      this.roots.settings.set(
        'audioImport',
        plain(readAudioImport({ ...this.audioImport(), ...patch })),
      );
    });
  }

  /** The course's last day, `YYYY-MM-DD` (stage U), or null for none. */
  setExpiresOn(date: string | null): void {
    this.transact(() => {
      const clean = readDate(date);
      if (clean) this.roots.settings.set('expiresOn', clean);
      else this.roots.settings.delete('expiresOn');
    });
  }

  /** How the course was last published: the next Publish starts from it. */
  publishSettings(): PublishSettings {
    const stored = this.roots.settings.get('publish');
    const saved = (
      stored && typeof stored === 'object' ? plain(stored as Record<string, unknown>) : {}
    ) as Record<string, unknown>;
    const lrs = readLrs(saved.lrs);
    return {
      ...DEFAULT_PUBLISH,
      standard: readStandard(saved.standard),
      level: saved.level === 'detailed' ? 'detailed' : 'standard',
      newWindow: saved.newWindow === true,
      sendToLrs: saved.sendToLrs === true,
      ...(lrs ? { lrs } : {}),
    };
  }

  setPublishStandard(standard: PublishStandard): void {
    this.setPublishSettings({ standard });
  }

  /** Changes how the course is published: its standard, cmi5's level and window (ADR 0039). */
  setPublishSettings(
    change: Partial<
      Pick<PublishSettings, 'standard' | 'level' | 'newWindow' | 'sendToLrs' | 'lrs'>
    >,
  ) {
    this.transact(() =>
      this.roots.settings.set('publish', { ...this.publishSettings(), ...change }),
    );
  }

  /** The course's colour for each role (ADR 0015). */
  palette(): Palette {
    return readPalette(this.roots.settings);
  }

  /** Gives a role its colour; everything that uses the role follows. */
  setRoleColour(role: ColourRole, hex: string): void {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error('A colour is written as #RRGGBB.');
    this.transact(() => {
      const stored = this.roots.settings.get('colours');
      const current = stored && typeof stored === 'object' ? plain(stored as object) : {};
      this.roots.settings.set('colours', { ...current, [role]: hex.toUpperCase() });
    });
  }

  /**
   * An object's style as stored, with roles where it uses them (`role:primary`); the export
   * resolves them. Null for objects without a style (pictures).
   */
  storedStyle(address: ObjectAddress): BoxStyle | null {
    const style = this.objectAt(address).get('style');
    return style && typeof style === 'object' ? (plain(style) as BoxStyle) : null;
  }

  /** An icon's colour as stored, a role where it uses one (stage M); null for other objects. */
  /** An object's emphasis as stored (stage AA), a colour pulse's colour role included. */
  storedEmphasis(address: ObjectAddress): Emphasis | null {
    return readEmphasis(this.objectAt(address).get('emphasis'));
  }

  storedColour(address: ObjectAddress): string | null {
    const colour = this.objectAt(address).get('colour');
    return typeof colour === 'string' ? colour : null;
  }

  /** Sets how one part of an illustration moves (stage M); null keeps it still. */
  setPartMotion(address: ObjectAddress, partName: string, motion: Motion | null): void {
    this.transact(() => {
      const object = this.objectAt(address);
      const parts = readParts(object.get('parts'));
      if (!parts.some((part) => part.name === partName)) {
        throw new Error(`This illustration has no part “${partName}”.`);
      }
      object.set(
        'parts',
        plain(parts.map((part) => (part.name === partName ? { ...part, motion } : part))),
      );
    });
  }

  /** The slide size, as course.json gives it. */
  stageSize(): { width: number; height: number } {
    const stored = this.roots.settings.get('stage');
    const saved = stored && typeof stored === 'object' ? plain(stored as object) : {};
    return { ...DEFAULT_SETTINGS.stage, ...saved };
  }

  /** The course title in one language; an empty title means it still needs translating. */
  setCourseTitle(language: LanguageId, title: string): void {
    this.transact(() => {
      const map = requireEntity(this.roots.settings, 'title', 'course title');
      setLocalizedValue(map, language, title);
    });
  }

  // Dialects (ADR 0053) -----------------------------------------------------------------------

  /** The course's variants of its languages, such as Emirati Arabic. */
  variants(): LanguageVariant[] {
    return readVariantSettings(this.roots.settings).variants ?? [];
  }

  /**
   * Adds a dialect of English, Arabic or an added language; refuses one that can't be, in words.
   * Returns its id.
   */
  addVariant(init: {
    /** English, Arabic or an added language (ADR 0053). */
    parent: LanguageId;
    tag: string;
    name: string;
    fileWord: string;
    learnerName?: string;
  }): string {
    const existing = this.variants();
    const added = this.addedLanguages().find((language) => language.id === init.parent);
    if (!isBaseLanguage(init.parent) && !added) {
      throw new Error('That language is no longer in the course.');
    }
    const problem = variantProblem(existing, init, added?.name);
    if (problem) throw new Error(problem);
    const id = variantIdOf(init.tag);
    this.transact(() => {
      this.roots.settings.set(
        'variants',
        plain([
          ...existing,
          {
            id,
            parent: init.parent,
            tag: init.tag.trim(),
            name: init.name.trim(),
            fileWord: init.fileWord.trim(),
          },
        ]),
      );
      if (init.learnerName?.trim()) this.setLanguageName(id, init.learnerName);
    });
    return id;
  }

  /** A dialect's name for authors, its tag (same language and id) or its file word. */
  updateVariant(id: string, patch: { name?: string; tag?: string; fileWord?: string }): void {
    const existing = this.variants();
    const variant = existing.find((each) => each.id === id);
    if (!variant) throw new Error('That dialect is no longer in the course.');
    const next = {
      ...variant,
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.tag !== undefined ? { tag: patch.tag.trim() } : {}),
      ...(patch.fileWord !== undefined ? { fileWord: patch.fileWord.trim() } : {}),
    };
    const others = existing.filter((each) => each.id !== id);
    const parentName = this.addedLanguages().find((each) => each.id === next.parent)?.name;
    const problem = variantProblem(others, next, parentName);
    if (problem) throw new Error(problem);
    if (variantIdOf(next.tag) !== id) {
      throw new Error(`Keep the code's language and region as they are: ${variant.tag}.`);
    }
    this.transact(() =>
      this.roots.settings.set(
        'variants',
        plain(existing.map((each) => (each.id === id ? next : each))),
      ),
    );
  }

  /** Removes a dialect with all its own words and recordings, in one step. */
  removeVariant(id: string): void {
    this.transact(() => {
      for (const root of Object.values(this.roots)) {
        if (root instanceof Y.AbstractType) removeVariantValues(root, id);
      }
      for (const [clipId, clip] of [...this.roots.clips.entries()]) {
        if (getString(clip, 'language') === id) this.roots.clips.delete(clipId);
      }
      this.roots.settings.set('variants', plain(this.variants().filter((each) => each.id !== id)));
      this.setLanguageName(id, null);
      const publish = readVariantSettings(this.roots.settings).publishLanguages;
      if (publish?.includes(id)) {
        this.setPublishLanguages(publish.filter((each) => each !== id));
      }
    });
  }

  // Added languages (ADR 0053, 22 Dec 2026) -----------------------------------------------------

  /** The course's languages beyond English and Arabic, such as Urdu. */
  addedLanguages(): AddedLanguage[] {
    return readLanguageSettings(this.roots.settings).addedLanguages ?? [];
  }

  /** Every id a language or dialect already has, so a new one can't take it. */
  private takenLanguageIds(except?: string): string[] {
    return [
      ...LANGUAGES,
      ...this.addedLanguages().map((language) => language.id),
      ...this.variants().map((variant) => variant.id),
    ].filter((id) => id !== except);
  }

  /**
   * Adds a language, with no words or recordings yet; refuses one that can't be, in words.
   * Returns its id. `addLanguage` in `languages.ts` also gives the language choice slide its
   * button; use that from the editor.
   */
  addLanguageSettings(init: AddedLanguageInit): string {
    const problem = languageProblem(this.takenLanguageIds(), init);
    if (problem) throw new Error(problem);
    const id = languageIdOf(init.tag);
    this.transact(() => {
      this.roots.settings.set(
        'addedLanguages',
        plain([
          ...this.addedLanguages(),
          {
            id,
            tag: init.tag.trim(),
            name: init.name.trim(),
            direction: init.direction,
            digits: init.digits,
            fileWord: init.fileWord.trim(),
            labels: init.labels,
            ...(init.font ? { font: init.font } : {}),
          },
        ]),
      );
      if (init.learnerName?.trim()) this.setLanguageName(id, init.learnerName);
    });
    return id;
  }

  /**
   * Changes an added language: its name for authors, its tag (keeping its id's language), its
   * direction, digits, file word, player labels, or the font Haoua ships it is drawn in (null:
   * its layout's course font).
   */
  updateLanguage(
    id: string,
    patch: Partial<
      Pick<AddedLanguage, 'name' | 'tag' | 'direction' | 'digits' | 'fileWord' | 'labels'>
    > & { font?: string | null },
  ): void {
    const existing = this.addedLanguages();
    const language = existing.find((each) => each.id === id);
    if (!language) throw new Error('That language is no longer in the course.');
    const next: AddedLanguage = {
      ...language,
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.tag !== undefined ? { tag: patch.tag.trim() } : {}),
      ...(patch.direction !== undefined ? { direction: patch.direction } : {}),
      ...(patch.digits !== undefined ? { digits: patch.digits } : {}),
      ...(patch.fileWord !== undefined ? { fileWord: patch.fileWord.trim() } : {}),
      ...(patch.labels !== undefined ? { labels: patch.labels } : {}),
    };
    if (patch.font === null) delete next.font;
    else if (patch.font !== undefined) next.font = patch.font;
    const problem = languageProblem(this.takenLanguageIds(id), next);
    if (problem) throw new Error(problem);
    if (languageIdOf(next.tag) !== id) {
      throw new Error(
        `Keep the code as it is: ${language.tag}. Remove the language and add it again to change it.`,
      );
    }
    this.transact(() =>
      this.roots.settings.set(
        'addedLanguages',
        plain(existing.map((each) => (each.id === id ? next : each))),
      ),
    );
  }

  /**
   * Removes an added language with all its own words, recordings, dialects, names, file word
   * and font file, in one step. `removeLanguage` in `language-buttons.ts` also takes its button off
   * the language choice slide; use that from the editor.
   */
  removeLanguageSettings(id: string): void {
    this.transact(() => {
      for (const variant of this.variants().filter((each) => each.parent === id)) {
        this.removeVariant(variant.id);
      }
      for (const root of Object.values(this.roots)) {
        if (root instanceof Y.AbstractType) removeVariantValues(root, id);
      }
      for (const [clipId, clip] of [...this.roots.clips.entries()]) {
        if (getString(clip, 'language') === id) this.roots.clips.delete(clipId);
      }
      const rest = this.addedLanguages().filter((each) => each.id !== id);
      if (rest.length) this.roots.settings.set('addedLanguages', plain(rest));
      else this.roots.settings.delete('addedLanguages');
      this.setLanguageName(id, null);
      this.setFontFile(id, null);
      const publish = readVariantSettings(this.roots.settings).publishLanguages;
      if (publish?.includes(id)) this.setPublishLanguages(publish.filter((each) => each !== id));
    });
  }

  /**
   * Stage AQ (ADR 0060): a font the course carries from now on, its faces' files already
   * registered as assets. A family the course has (names compared without case) gets the new
   * faces in place of its old ones.
   */
  addCustomFont(font: CustomFont): void {
    this.transact(() => {
      const fonts = readLanguageSettings(this.roots.settings).customFonts ?? [];
      const wanted = font.family.trim().toLowerCase();
      const rest = fonts.filter((each) => each.family.toLowerCase() !== wanted);
      this.roots.settings.set('customFonts', plain([...rest, font]));
    });
  }

  /** The custom fonts a course carries (stage AQ). */
  customFonts(): CustomFont[] {
    return readLanguageSettings(this.roots.settings).customFonts ?? [];
  }

  /** The font file a language's text is drawn in, by asset key; null goes back to the font. */
  setFontFile(id: string, asset: string | null): void {
    this.transact(() => {
      const files = { ...(readLanguageSettings(this.roots.settings).fontFiles ?? {}) };
      if (asset) files[id] = { asset, family: fontFamilyFor(id) };
      else delete files[id];
      if (Object.keys(files).length) this.roots.settings.set('fontFiles', plain(files));
      else this.roots.settings.delete('fontFiles');
    });
  }

  /**
   * An added language's own text size in a box, where its script needs less room than the
   * shared size; null goes back to the shared size (ADR 0053).
   */
  setTextSizeIn(address: ObjectAddress, id: string, size: number | null): void {
    this.transact(() => {
      const object = this.objectAt(address);
      const current = object.get('style');
      if (!current || typeof current !== 'object') return;
      const style = plain(current as BoxStyle);
      const sizes = { ...(style.text.sizes ?? {}) };
      if (size === null || size === style.text.size) delete sizes[id];
      else sizes[id] = size;
      const { sizes: _old, ...text } = style.text;
      object.set(
        'style',
        plain({ ...style, text: Object.keys(sizes).length ? { ...text, sizes } : text }),
      );
    });
  }

  /** Puts an object entity (a copy, already with its own IDs) on a layer, after `afterId`. */
  insertObjectEntity(
    slideId: string,
    layerId: string,
    id: string,
    object: YEntity,
    afterId?: string,
  ): void {
    this.transact(() => {
      const layer = this.layer(slideId, layerId);
      requireEntity(layer, 'objects', 'objects').set(id, object);
      const order = requireArray<string>(layer, 'objectOrder', 'object order');
      const after = afterId ? order.toArray().indexOf(afterId) : -1;
      if (after >= 0) order.insert(after + 1, [id]);
      else order.push([id]);
    });
  }

  /** The name learners see for a language or dialect; null goes back to the built-in one. */
  setLanguageName(id: string, name: string | null): void {
    this.transact(() => {
      const names = { ...(readVariantSettings(this.roots.settings).languageNames ?? {}) };
      if (name?.trim()) names[id] = name.trim();
      else delete names[id];
      if (Object.keys(names).length) this.roots.settings.set('languageNames', plain(names));
      else this.roots.settings.delete('languageNames');
    });
  }

  /** The word in audio file names for English or Arabic (ENG, ARB…); null: the built-in words. */
  setFileWord(language: Language, word: string | null): void {
    this.transact(() => {
      const words = { ...(readVariantSettings(this.roots.settings).fileWords ?? {}) };
      if (word?.trim()) words[language] = word.trim();
      else delete words[language];
      if (Object.keys(words).length) this.roots.settings.set('fileWords', plain(words));
      else this.roots.settings.delete('fileWords');
    });
  }

  /** The languages and dialects last chosen to publish; null: the course's own languages. */
  setPublishLanguages(ids: readonly string[] | null): void {
    this.transact(() => {
      if (ids?.length) this.roots.settings.set('publishLanguages', plain([...ids]));
      else this.roots.settings.delete('publishLanguages');
    });
  }

  /** The course logo at the top of the player menu (decision 27); null removes it. */
  setLogo(logo: MediaRef | null): void {
    this.transact(() => {
      if (logo) this.roots.settings.set('logo', plain(logo));
      else this.roots.settings.delete('logo');
    });
  }

  /** A per-course player label; null goes back to the built-in text (decision 18). */
  setPlayerLabel(language: Language, key: string, text: string | null): void {
    this.transact(() => {
      const labels = requireEntity(this.roots.settings, 'labels', 'player labels');
      const map = requireEntity(labels, language, 'player labels');
      if (text === null || text.trim() === '') map.delete(key);
      else map.set(key, text);
    });
  }

  registerAsset(asset: Asset): void {
    this.transact(() => this.roots.assets.set(asset.key, plain(asset)));
  }

  /** The course's music track's asset key, or null. */
  musicAsset(): string | null {
    return readMusic(this.roots.settings.get('music'))?.asset ?? null;
  }

  /** Registered assets marked as sound that went in unconverted (decision 58). */
  unconvertedAssets(): Asset[] {
    return [...this.roots.assets.values()].flatMap((value) => {
      const asset = value && typeof value === 'object' ? (plain(value) as Asset) : null;
      return asset?.unconverted ? [asset] : [];
    });
  }

  /**
   * Puts a converted file in the place of one that went in unconverted (decision 58): every
   * voiceover clip and the music that used `oldKey` use the new asset instead. One step.
   */
  replaceSoundAsset(oldKey: string, converted: Asset): void {
    this.transact(() => {
      const { unconverted: _mark, ...clean } = converted;
      this.registerAsset(clean);
      for (const entity of this.roots.clips.values()) {
        if (getString(entity, 'asset') === oldKey) {
          entity.set('asset', clean.key);
          entity.set('name', clean.name);
        }
      }
      const music = readMusic(this.roots.settings.get('music'));
      if (music?.asset === oldKey) this.setMusic({ ...music, asset: clean.key });
      const old = this.roots.assets.get(oldKey);
      if (old && typeof old === 'object') {
        const { unconverted: _was, ...rest } = plain(old) as Asset;
        this.roots.assets.set(oldKey, plain(rest));
      }
    });
  }

  // Variables ---------------------------------------------------------------------------------

  variableIds(): string[] {
    return orderedIds(this.roots.variableOrder, this.roots.variables);
  }

  addVariable(init: VariableInit): string {
    const name = init.name.trim();
    if (name === '') throw new Error('Give the variable a name.');
    const taken =
      [...this.roots.variables.values()].some(
        (variable) => getString(variable, 'name').toLowerCase() === name.toLowerCase(),
      ) || this.details().some((detail) => detail.name.toLowerCase() === name.toLowerCase());
    if (taken) throw new Error(`A variable named "${name}" already exists. Choose another name.`);
    const defaultValue = init.defaultValue ?? VARIABLE_DEFAULTS[init.type];
    if (typeof defaultValue !== typeof VARIABLE_DEFAULTS[init.type]) {
      throw new Error(`The starting value of "${name}" must be a ${init.type}.`);
    }
    return this.transact(() => {
      const id = this.createId();
      this.roots.variables.set(
        id,
        new Y.Map<unknown>([
          ['id', id],
          ['name', name],
          ['type', init.type],
          ['defaultValue', defaultValue],
        ]),
      );
      this.roots.variableOrder.push([id]);
      return id;
    });
  }

  /** A variable's name, for matching names an outline gives (stage T). */
  variableName(variableId: string): string {
    return getString(this.variable(variableId), 'name');
  }

  private variable(variableId: string): YEntity {
    const variable = this.roots.variables.get(variableId);
    if (!variable) throw new Error('That variable no longer exists. It may have been deleted.');
    return variable;
  }

  /** Renames a variable. Triggers and text refer to it by ID, so they follow the new name. */
  renameVariable(variableId: string, name: string): void {
    const trimmed = name.trim();
    if (trimmed === '') throw new Error('Give the variable a name.');
    const taken =
      [...this.roots.variables.entries()].some(
        ([id, variable]) =>
          id !== variableId && getString(variable, 'name').toLowerCase() === trimmed.toLowerCase(),
      ) || this.details().some((detail) => detail.name.toLowerCase() === trimmed.toLowerCase());
    if (taken)
      throw new Error(`A variable named "${trimmed}" already exists. Choose another name.`);
    this.transact(() => this.variable(variableId).set('name', trimmed));
  }

  /** Changes a variable's type; its starting value goes back to that type's default. */
  setVariableType(variableId: string, type: VariableType): void {
    this.transact(() => {
      const variable = this.variable(variableId);
      variable.set('type', type);
      variable.set('defaultValue', VARIABLE_DEFAULTS[type]);
    });
  }

  /** The value a variable has when the course starts; it must match the variable's type. */
  setVariableDefault(variableId: string, value: VariableValue): void {
    this.transact(() => {
      const variable = this.variable(variableId);
      const type = getString(variable, 'type') as VariableType;
      if (typeof value !== typeof VARIABLE_DEFAULTS[type]) {
        throw new Error(`The starting value must be a ${type}.`);
      }
      variable.set('defaultValue', value);
    });
  }

  /** Deletes a variable. What still refers to it shows as "Deleted variable" in the editor. */
  removeVariable(variableId: string): void {
    this.transact(() => {
      this.roots.variables.delete(variableId);
      removeId(this.roots.variableOrder, variableId);
    });
  }

  // Slides ------------------------------------------------------------------------------------

  /** The course's slides in order; bank slides (Phase 5) aren't among them. */
  slideIds(): string[] {
    return orderedIds(this.roots.slideOrder, this.roots.slides).filter((id) => !this.bankOf(id));
  }

  // Question banks (Phase 5, ADR 0041) ---------------------------------------------------------

  bankIds(): string[] {
    return orderedIds(this.roots.bankOrder, this.roots.banks);
  }

  /** The bank a slide is in, or null for a slide of the course. */
  bankOf(slideId: string): string | null {
    const bankId = this.roots.slides.get(slideId)?.get('bankId');
    return typeof bankId === 'string' && this.roots.banks.has(bankId) ? bankId : null;
  }

  private bank(bankId: string): YEntity {
    const bank = this.roots.banks.get(bankId);
    if (!bank) throw new Error('That question bank no longer exists. It may have been deleted.');
    return bank;
  }

  /** A bank's slides, in its order. */
  bankSlideIds(bankId: string): string[] {
    const order = this.roots.banks.get(bankId)?.get('slideOrder');
    if (!(order instanceof Y.Array)) return [];
    const listed = (order as Y.Array<string>)
      .toArray()
      .filter((id, i, all) => all.indexOf(id) === i && this.bankOf(id) === bankId);
    const missing = [...this.roots.slides.keys()]
      .filter((id) => this.bankOf(id) === bankId && !listed.includes(id))
      .sort();
    return [...listed, ...missing];
  }

  addBank(title: Partial<LocalizedText> = {}): string {
    return this.transact(() => {
      const id = this.createId();
      const bank = new Y.Map<unknown>();
      this.roots.banks.set(id, bank);
      bank.set('id', id);
      bank.set('title', localizedMap(title));
      bank.set('slideOrder', new Y.Array<string>());
      this.roots.bankOrder.push([id]);
      return id;
    });
  }

  setBankTitle(bankId: string, language: LanguageId, title: string): void {
    this.transact(() =>
      setLocalizedValue(requireEntity(this.bank(bankId), 'title', 'bank title'), language, title),
    );
  }

  moveBank(bankId: string, toIndex: number): void {
    this.transact(() => moveId(this.roots.bankOrder, this.roots.banks, bankId, toIndex));
  }

  /** Deletes a bank with its questions. Draws from it are left for the check to point out. */
  removeBank(bankId: string): void {
    this.transact(() => {
      for (const slideId of this.bankSlideIds(bankId)) this.removeSlide(slideId);
      this.roots.banks.delete(bankId);
      removeId(this.roots.bankOrder, bankId);
    });
  }

  /** Puts `slideId` at `index` of a bank's order (appended when omitted). */
  private placeInBank(bankId: string, slideId: string, index?: number): void {
    const order = requireArray(this.bank(bankId), 'slideOrder', 'bank order') as Y.Array<string>;
    const others = this.bankSlideIds(bankId).filter((id) => id !== slideId);
    const at = Math.min(index ?? others.length, others.length);
    order.delete(0, order.length);
    order.push([...others.slice(0, at), slideId, ...others.slice(at)]);
  }

  /**
   * Moves a slide into a bank, at `index` of its slides (appended when omitted), or back into
   * the course (`bankId` null) at `index` of the slide list. Only question slides go in a bank.
   */
  moveSlideToBank(slideId: string, bankId: string | null, index?: number): void {
    this.transact(() => {
      const slide = this.slide(slideId);
      if (bankId !== null && getString(slide, 'kind') !== 'question') {
        throw new Error('Only question slides go in a question bank.');
      }
      const from = this.bankOf(slideId);
      if (from) removeId(requireArray(this.bank(from), 'slideOrder', 'bank order'), slideId);
      else removeId(this.roots.slideOrder, slideId);
      if (bankId === null) {
        slide.delete('bankId');
        if (index === undefined) this.roots.slideOrder.push([slideId]);
        else moveId(this.roots.slideOrder, this.roots.slides, slideId, index);
        return;
      }
      slide.set('bankId', bankId);
      this.placeInBank(bankId, slideId, index);
    });
  }

  /** A draw slide's questions: from which banks, how many, shuffled or not. */
  setDraw(slideId: string, draw: QuestionDraw): void {
    this.transact(() => this.slide(slideId).set('draw', plain(draw)));
  }

  /** A result slide's attempts allowed and time limit (Phase 5); null for none. */
  setResultLimits(
    slideId: string,
    limits: { attempts?: number | null; timeLimit?: TimeLimit | null },
  ): void {
    this.transact(() => {
      const slide = this.slide(slideId);
      const result = slide.get('result');
      if (getString(slide, 'kind') !== 'result' || !result || typeof result !== 'object') {
        throw new Error('This slide is not a result slide.');
      }
      const next: ResultSettings = { ...(result as ResultSettings) };
      if (limits.attempts === null) delete next.attempts;
      else if (limits.attempts !== undefined) {
        next.attempts = Math.min(10, Math.max(1, Math.round(limits.attempts)));
      }
      if (limits.timeLimit === null) delete next.timeLimit;
      else if (limits.timeLimit !== undefined) {
        next.timeLimit = {
          ...limits.timeLimit,
          minutes: Math.min(120, Math.max(1, Math.round(limits.timeLimit.minutes))),
        };
      }
      slide.set('result', plain(next));
    });
  }

  slide(slideId: string): YEntity {
    // The course background is edited as a slide whose base layer holds its objects (stage Q).
    if (slideId === BACKGROUND_ID) return backgroundSlide(this.roots);
    const slide = this.roots.slides.get(slideId);
    if (!slide) throw new Error('That slide no longer exists. It may have been deleted.');
    return slide;
  }

  addSlide(init: SlideInit = {}): string {
    return this.transact(() => {
      const id = init.id ?? this.createId();
      if (this.roots.slides.has(id)) throw new Error('A slide with that ID already exists.');
      const kind = init.kind ?? 'content';
      const slide = new Y.Map<unknown>();
      this.roots.slides.set(id, slide);
      slide.set('id', id);
      slide.set('kind', kind);
      slide.set('title', localizedMap(init.title));
      slide.set('durationMs', init.durationMs ?? DEFAULT_SLIDE_DURATION_MS);
      slide.set('base', this.newLayer(this.createId(), ''));
      slide.set('layers', new Y.Map());
      slide.set('layerOrder', new Y.Array());
      if (kind === 'question')
        this.attachQuestion(slide, id, init.questionType ?? 'multipleChoice');
      if (kind === 'result') slide.set('result', { passedLayerId: null, failedLayerId: null });
      if (init.bankId) {
        slide.set('bankId', init.bankId);
        this.placeInBank(init.bankId, id, init.index);
      } else if (init.index === undefined) this.roots.slideOrder.push([id]);
      else moveId(this.roots.slideOrder, this.roots.slides, id, init.index);
      if (init.defaultTrigger ?? true) {
        this.addTrigger(id, this.baseLayerId(id), plain(DEFAULT_TRIGGERS[kind]));
      }
      return id;
    });
  }

  /** A slide's title in one language: shown in the menu and the slide list. */
  setSlideTitle(slideId: string, language: LanguageId, title: string): void {
    this.transact(() =>
      setLocalizedValue(
        requireEntity(this.slide(slideId), 'title', 'slide title'),
        language,
        title,
      ),
    );
  }

  moveSlide(slideId: string, toIndex: number): void {
    this.transact(() => moveId(this.roots.slideOrder, this.roots.slides, slideId, toIndex));
  }

  /** Deletes a slide and its script. */
  removeSlide(slideId: string): void {
    this.transact(() => {
      if (slideId === BACKGROUND_ID) throw new Error("The course background can't be deleted.");
      for (const segmentId of this.segmentIds(slideId)) this.removeSegment(segmentId);
      for (const clip of this.clips(slideId)) this.roots.clips.delete(clip.id);
      const bankId = this.bankOf(slideId);
      if (bankId) removeId(requireArray(this.bank(bankId), 'slideOrder', 'bank order'), slideId);
      this.roots.slides.delete(slideId);
      removeId(this.roots.slideOrder, slideId);
    });
  }

  /**
   * Copies a slide, with new IDs for it and everything on it, right after the original.
   * Triggers on the copy act on the copy's own objects and layers. A copied question gets
   * the next reporting ID (`Q02`, its choices `Q02_A`, …), so the LMS sees two questions.
   */
  duplicateSlide(slideId: string): string {
    return this.transact(() => {
      const source = this.slide(slideId);
      const ids = new Map(collectEntityIds(source).map((id) => [id, this.createId()]));
      const id = ids.get(slideId) ?? this.createId();
      const bankId = this.bankOf(slideId);
      if (bankId) {
        // Phase 5: a bank question's copy stays in its bank, right after it.
        const at = this.bankSlideIds(bankId).indexOf(slideId) + 1;
        this.roots.slides.set(id, cloneWithIds(source, ids) as YEntity);
        this.placeInBank(bankId, id, at);
      } else {
        this.insertSlideEntity(
          id,
          cloneWithIds(source, ids) as YEntity,
          this.slideIds().indexOf(slideId) + 1,
        );
      }
      this.renumberQuestion(id);
      return id;
    });
  }

  /** A new entity ID from this document's ID source (copy and paste use it). */
  newEntityId(): string {
    return this.createId();
  }

  /**
   * Puts a slide entity (a copy, already with its own IDs) into the course at `index`. The
   * ID is passed in: a copy not yet in a document can't be read.
   */
  insertSlideEntity(id: string, slide: YEntity, index: number): void {
    this.transact(() => {
      this.roots.slides.set(id, slide);
      moveId(this.roots.slideOrder, this.roots.slides, id, index);
    });
  }

  /**
   * Gives a copied question slide the next reporting ID (`Q02`, keeping a label:
   * `Q02_receive_email`) and its choices the matching ones (`Q02_A`, …), so the LMS sees two
   * questions. Slides without a question are left alone.
   */
  renumberQuestion(slideId: string): void {
    this.transact(() => {
      const question = getEntity(this.slide(slideId), 'question');
      if (!question) return;
      const old = getString(question, 'reportingId');
      const fresh = `${this.nextQuestionReportingId()}${labelSuffix(old)}`;
      question.set('reportingId', fresh);
      renameChoices(question, old, fresh);
    });
  }

  // Timelines (stage L) -------------------------------------------------------------------------

  /** A layer's timeline length: the slide's for the base layer, the layer's own otherwise. */
  timelineDuration(slideId: string, layerId: string): number {
    if (layerId === this.baseLayerId(slideId)) {
      return getNumberOr(this.slide(slideId), 'durationMs', DEFAULT_SLIDE_DURATION_MS);
    }
    return getNumberOr(this.layer(slideId, layerId), 'durationMs', DEFAULT_LAYER_DURATION_MS);
  }

  /** Sets a timeline's length; it never ends before what is on it starts. */
  setTimelineDuration(slideId: string, layerId: string, durationMs: number): void {
    this.transact(() => {
      const latest = Math.max(
        0,
        ...this.objectIds(slideId, layerId).map((id) => {
          const timeline = this.object(slideId, layerId, id).get('timeline') as
            | TimelineRange
            | undefined;
          return timeline?.startMs ?? 0;
        }),
        ...this.cuePoints(slideId, layerId).map((cue) => cue.atMs),
      );
      const value = Math.round(Math.max(MIN_DURATION_MS, latest, durationMs));
      if (layerId === this.baseLayerId(slideId)) this.slide(slideId).set('durationMs', value);
      else this.layer(slideId, layerId).set('durationMs', value);
    });
  }

  /**
   * When an object shows on its layer's timeline. Ending after the timeline's end makes the
   * timeline longer, as in Storyline; `endMs: null` shows it to the end.
   */
  setTiming(address: ObjectAddress, timing: TimelineRange): void {
    this.transact(() => {
      const startMs = Math.max(0, Math.round(timing.startMs));
      const endMs =
        timing.endMs === null
          ? null
          : Math.max(startMs + MIN_DURATION_MS, Math.round(timing.endMs));
      this.objectAt(address).set('timeline', { startMs, endMs });
      const duration = this.timelineDuration(address.slideId, address.layerId);
      const needed = Math.max(endMs ?? 0, startMs + MIN_DURATION_MS);
      if (needed > duration) this.setTimelineDuration(address.slideId, address.layerId, needed);
    });
  }

  /** Replaces an object's entrance and exit (one of each at most). */
  setAnimations(address: ObjectAddress, animations: AnimationSpec[]): void {
    this.transact(() => {
      const list = this.objectAt(address).get('animations');
      const clean = readAnimations(plain(animations));
      if (list instanceof Y.Array) {
        list.delete(0, list.length);
        list.insert(0, clean);
      } else {
        this.objectAt(address).set('animations', Y.Array.from(clean));
      }
    });
  }

  cuePoints(slideId: string, layerId: string): CuePoint[] {
    return readCuePoints(this.layer(slideId, layerId).get('cuePoints'));
  }

  /** Adds a cue point to a layer's timeline, named "Cue 1", "Cue 2"… unless named. */
  addCuePoint(slideId: string, layerId: string, atMs: number, name?: string): string {
    return this.transact(() => {
      const cues = this.cuePoints(slideId, layerId);
      let number = cues.length + 1;
      while (cues.some((cue) => cue.name === `Cue ${number}`)) number++;
      const id = this.createId();
      const at = Math.max(0, Math.round(atMs));
      this.layer(slideId, layerId).set('cuePoints', [
        ...cues,
        { id, name: name ?? `Cue ${number}`, atMs: at },
      ]);
      if (at > this.timelineDuration(slideId, layerId))
        this.setTimelineDuration(slideId, layerId, at);
      return id;
    });
  }

  updateCuePoint(
    slideId: string,
    layerId: string,
    cueId: string,
    patch: { name?: string; atMs?: number },
  ): void {
    this.transact(() => {
      const cues = this.cuePoints(slideId, layerId).map((cue) =>
        cue.id === cueId
          ? {
              ...cue,
              ...(patch.name !== undefined ? { name: patch.name.trim() || cue.name } : {}),
              ...(patch.atMs !== undefined ? { atMs: Math.max(0, Math.round(patch.atMs)) } : {}),
            }
          : cue,
      );
      this.layer(slideId, layerId).set('cuePoints', cues);
      const at = cues.find((cue) => cue.id === cueId)?.atMs ?? 0;
      if (at > this.timelineDuration(slideId, layerId))
        this.setTimelineDuration(slideId, layerId, at);
    });
  }

  /** Deletes a cue point. Triggers that waited for it show as broken in the check. */
  removeCuePoint(slideId: string, layerId: string, cueId: string): void {
    this.transact(() =>
      this.layer(slideId, layerId).set(
        'cuePoints',
        this.cuePoints(slideId, layerId).filter((cue) => cue.id !== cueId),
      ),
    );
  }

  // Company details (stage J2) ----------------------------------------------------------------

  details(): Detail[] {
    return readDetails(this.doc);
  }

  /** Adds a company detail; `{name}` then refers to it. Names are unique among details and variables. */
  addDetail(name: string, value: Partial<LocalizedText> = {}): string {
    return this.transact(() => {
      this.checkDetailName(name, null);
      const id = this.createId();
      const detail = new Y.Map<unknown>();
      this.roots.details.set(id, detail);
      detail.set('id', id);
      detail.set('name', name);
      detail.set('value', localizedMap(value));
      this.roots.detailOrder.push([id]);
      return id;
    });
  }

  renameDetail(detailId: string, name: string): void {
    this.transact(() => {
      this.checkDetailName(name, detailId);
      this.detail(detailId).set('name', name);
    });
  }

  setDetailValue(detailId: string, language: LanguageId, text: string): void {
    this.transact(() =>
      setLocalizedValue(
        requireEntity(this.detail(detailId), 'value', 'detail value'),
        language,
        text,
      ),
    );
  }

  /** Deletes a detail. Text that referred to it shows "Deleted variable", as for variables. */
  removeDetail(detailId: string): void {
    this.transact(() => {
      this.roots.details.delete(detailId);
      removeId(this.roots.detailOrder, detailId);
    });
  }

  private detail(detailId: string): YEntity {
    const detail = this.roots.details.get(detailId);
    if (!detail) throw new Error('That company detail no longer exists. It may have been deleted.');
    return detail;
  }

  private checkDetailName(name: string, except: string | null): void {
    if (!isDetailName(name)) {
      throw new Error(
        'A company detail’s name starts with a letter and uses only letters, digits and _, such as ClientName.',
      );
    }
    const taken =
      this.details().some((detail) => detail.id !== except && detail.name === name) ||
      [...this.roots.variables.values()].some((variable) => getString(variable, 'name') === name);
    if (taken) throw new Error(`The name ${name} is already used in this course.`);
  }

  // Scripts (stage K) -------------------------------------------------------------------------

  /** A slide's script segments, in order. */
  segmentIds(slideId: string): string[] {
    const { segments, segmentOrder } = this.roots;
    return orderedIds(segmentOrder, segments).filter(
      (id) => getString(segments.get(id) as YEntity, 'slideId') === slideId,
    );
  }

  segments(slideId: string): Segment[] {
    return this.segmentIds(slideId).map((id) => readSegment(this.segment(id)));
  }

  segment(segmentId: string): YEntity {
    const segment = this.roots.segments.get(segmentId);
    if (!segment) {
      throw new Error('That part of the script no longer exists. It may have been deleted.');
    }
    return segment;
  }

  // Voiceover clips (stage N) ----------------------------------------------------------------

  /** A slide's clips, earliest first. */
  clips(slideId: string): StoredClip[] {
    return slideClips(this.roots, slideId);
  }

  clip(clipId: string): StoredClip {
    const entity = this.roots.clips.get(clipId);
    const clip = entity ? readClip(entity) : null;
    if (!clip)
      throw new Error('That recording is no longer in the course. It may have been removed.');
    return clip;
  }

  addClip(init: Omit<StoredClip, 'id'>): string {
    return this.transact(() => {
      const id = this.createId();
      this.roots.clips.set(id, new Y.Map<unknown>(Object.entries(plain({ ...init, id }))));
      return id;
    });
  }

  /** Moves a clip, puts it on another layer, or sets where its segments start in it. */
  updateClip(
    clipId: string,
    patch: Partial<
      Pick<
        StoredClip,
        | 'startMs'
        | 'layerId'
        | 'codes'
        | 'marks'
        | 'durationMs'
        | 'asset'
        | 'name'
        | 'label'
        | 'source'
      >
    > & {
      /** Stage AF: the author's captions; null goes back to the script's. */
      captions?: StoredClip['captions'] | null;
      /** Session 3 on 0.8.6: a part's place in its file and recording; null: a whole one. */
      fromMs?: number | null;
      part?: string | null;
    },
  ): void {
    this.transact(() => {
      this.clip(clipId);
      const entity = this.roots.clips.get(clipId) as YEntity;
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined) continue;
        if (value === null) {
          entity.delete(key);
          continue;
        }
        entity.set(key, key === 'startMs' ? Math.max(0, value as number) : plain(value));
      }
    });
  }

  removeClip(clipId: string): void {
    this.transact(() => this.roots.clips.delete(clipId));
  }

  /** Ties an object's start to a segment of the script (stage N), or unties it with null. */
  setStartsWith(
    address: ObjectAddress,
    startsWith: { segment: string; offsetMs: number } | null,
  ): void {
    this.transact(() => {
      const object = this.objectAt(address);
      if (startsWith) object.set('startsWith', plain(startsWith));
      else object.delete('startsWith');
    });
  }

  /** Every segment code in the course. */
  segmentCodes(): string[] {
    return [...this.roots.segments.values()].map((segment) => getString(segment, 'code'));
  }

  /**
   * Stage AD: codes a recording list named whose parts are gone. The studio may have files
   * named by them, so no other words ever take them.
   */
  retiredCodes(): string[] {
    const codes = this.roots.meta.get('retiredCodes');
    return Array.isArray(codes)
      ? codes.filter((code): code is string => typeof code === 'string')
      : [];
  }

  /** Codes no new part may take: those in use and those retired. */
  private takenCodes(): string[] {
    return [...this.segmentCodes(), ...this.retiredCodes()];
  }

  /**
   * Adds a segment to a slide's script at `index` (the end by default). Without a code it
   * takes the next one under the prefix the slide's segments use, or `S` and the slide's
   * position for its first.
   */
  addSegment(slideId: string, init: SegmentInit = {}, index?: number): string {
    return this.transact(() => {
      this.slide(slideId);
      const id = this.createId();
      const code = init.code ?? nextSegmentCode(this.segmentPrefix(slideId), this.takenCodes());
      if (!isSegmentCode(code)) throw new Error(SEGMENT_CODE_RULE);
      if (this.takenCodes().includes(code)) throw new Error(codeTaken(code));
      const segment = new Y.Map<unknown>();
      this.roots.segments.set(id, segment);
      segment.set('id', id);
      segment.set('slideId', slideId);
      segment.set('code', code);
      segment.set('kind', init.kind ?? 'text');
      segment.set('level', init.level ?? 0);
      segment.set('paired', init.paired ?? true);
      segment.set('text', new Y.Map(LANGUAGES.map((language) => [language, new Y.XmlFragment()])));
      for (const [language, rich] of Object.entries(init.text ?? {})) {
        writeRichText(segmentFragment(segment, language as Language), rich);
      }
      this.placeSegment(slideId, id, index);
      return id;
    });
  }

  setSegmentText(segmentId: string, language: LanguageId, rich: RichText): void {
    this.transact(() =>
      setRichValue(
        requireEntity(this.segment(segmentId), 'text', 'script text'),
        language,
        rich,
        `The course file is missing the ${language} script text.`,
      ),
    );
  }

  setSegmentFields(
    segmentId: string,
    fields: { kind?: SegmentKind; level?: number; paired?: boolean },
  ): void {
    this.transact(() => {
      const segment = this.segment(segmentId);
      if (fields.kind !== undefined) segment.set('kind', fields.kind);
      if (fields.level !== undefined) segment.set('level', fields.level);
      if (fields.paired !== undefined) segment.set('paired', fields.paired);
    });
  }

  /**
   * Stage AD: marks the parts a recording list named, once it is saved for the studio. Their
   * codes are fixed from then on. Haoua's record, not an edit: undo doesn't take it back.
   */
  markListed(codes: readonly string[]): void {
    const wanted = new Set(codes);
    this.doc.transact(() => {
      for (const segment of this.roots.segments.values()) {
        if (wanted.has(getString(segment, 'code'))) segment.set('listed', true);
      }
    }, RECORD_ORIGIN);
  }

  /**
   * Renames a segment's code. Codes are unique in the course, and a code a recording list sent
   * to the studio named is fixed (stage AD).
   */
  setSegmentCode(segmentId: string, code: string): void {
    this.transact(() => {
      const segment = this.segment(segmentId);
      if (!isSegmentCode(code)) throw new Error(SEGMENT_CODE_RULE);
      if (getString(segment, 'code') === code) return;
      if (segment.get('listed') === true) throw new Error(codeListed(getString(segment, 'code')));
      if (this.takenCodes().includes(code)) throw new Error(codeTaken(code));
      const old = getString(segment, 'code');
      segment.set('code', code);
      // Its recordings keep covering it under the new code.
      for (const clip of this.clips(getString(segment, 'slideId'))) {
        if (clip.codes.includes(old)) {
          (this.roots.clips.get(clip.id) as YEntity).set(
            'codes',
            clip.codes.map((each) => (each === old ? code : each)),
          );
        }
      }
    });
  }

  /**
   * Puts a segment on a layer of its slide, or back on the slide itself with null (stage N):
   * the recordings that start with it move to that layer's timeline, after what is there.
   */
  setSegmentLayer(segmentId: string, layerId: string | null): void {
    this.transact(() => {
      const segment = this.segment(segmentId);
      const slideId = getString(segment, 'slideId');
      const base = this.baseLayerId(slideId);
      const target = layerId === base ? null : layerId;
      if (target !== null) this.layer(slideId, target);
      if (target === null) segment.delete('layerId');
      else segment.set('layerId', target);
      const code = getString(segment, 'code');
      for (const clip of this.clips(slideId)) {
        if (clip.codes[0] === code) this.moveClipToLayer(clip.id, target ?? base);
      }
    });
  }

  /** Session 3 on 0.8.6: a clip onto another layer of its slide, after its clips there. */
  putClipOnLayer(clipId: string, layerId: string): void {
    this.transact(() => {
      const slideId = this.clip(clipId).slideId;
      if (layerId !== this.baseLayerId(slideId)) this.layer(slideId, layerId);
      this.moveClipToLayer(clipId, layerId);
    });
  }

  /** Moves a clip to another layer of its slide, after that layer's clips in its language. */
  private moveClipToLayer(clipId: string, layerId: string): void {
    const clip = this.clip(clipId);
    if (clip.layerId === layerId) return;
    const end = this.clips(clip.slideId)
      .filter((other) => other.layerId === layerId && other.language === clip.language)
      .reduce((at, other) => Math.max(at, other.startMs + other.durationMs), 0);
    this.updateClip(clipId, { layerId, startMs: end });
  }

  /** Moves a segment to `index` of its slide's script. */
  moveSegment(segmentId: string, index: number): void {
    this.transact(() => {
      const slideId = getString(this.segment(segmentId), 'slideId');
      removeId(this.roots.segmentOrder, segmentId);
      this.placeSegment(slideId, segmentId, index);
    });
  }

  removeSegment(segmentId: string): void {
    this.transact(() => {
      // Stage AD: a code the studio has files for is never given to other words.
      const segment = this.roots.segments.get(segmentId);
      if (segment?.get('listed') === true) {
        const code = getString(segment, 'code');
        const retired = this.retiredCodes();
        if (!retired.includes(code)) this.roots.meta.set('retiredCodes', [...retired, code]);
      }
      this.roots.segments.delete(segmentId);
      removeId(this.roots.segmentOrder, segmentId);
    });
  }

  /**
   * Replaces a slide's whole script in one step (the pairing view, a re-import). A segment
   * given an existing code keeps that segment's ID, so what refers to it stays connected.
   */
  replaceSegments(slideId: string, given: SegmentInit[]): string[] {
    return this.transact(() => {
      const segments = keepListedCodes(this.segments(slideId), given);
      const byCode = new Map(this.segments(slideId).map((segment) => [segment.code, segment.id]));
      const kept = new Set<string>();
      for (const init of segments) {
        const existing = init.code === undefined ? undefined : byCode.get(init.code);
        if (existing) kept.add(existing);
      }
      for (const id of byCode.values()) if (!kept.has(id)) this.removeSegment(id);
      return segments.map((init, index) => {
        const existing = init.code === undefined ? undefined : byCode.get(init.code);
        if (!existing) return this.addSegment(slideId, init, index);
        this.setSegmentFields(existing, {
          kind: init.kind ?? 'text',
          level: init.level ?? 0,
          paired: init.paired ?? true,
        });
        for (const language of LANGUAGES) {
          this.setSegmentText(existing, language, init.text?.[language] ?? []);
        }
        this.moveSegment(existing, index);
        return existing;
      });
    });
  }

  /**
   * The code prefix for a slide's new parts: the one its parts already use; else, for its
   * first, `S` and its place (stage AD: never a prefix another slide's parts use, since the
   * script's own numbers no longer follow the slides' places).
   */
  segmentPrefix(slideId: string): string {
    for (const segment of this.segments(slideId)) {
      const prefix = codePrefix(segment.code);
      if (prefix) return prefix;
    }
    return this.freePrefix(slideCodePrefix(Math.max(1, this.slideIds().indexOf(slideId) + 1)));
  }

  /** `wanted`, or the next `S` number after it that no slide's parts use. */
  freePrefix(wanted: string, taken: ReadonlySet<string> = new Set()): string {
    const used = new Set([
      ...taken,
      ...this.segmentCodes().flatMap((code) => codePrefix(code) ?? []),
    ]);
    if (!used.has(wanted)) return wanted;
    let number = Number(/\d+/.exec(wanted)?.[0] ?? 0);
    while (used.has(slideCodePrefix(number))) number++;
    return slideCodePrefix(number);
  }

  /** Stage AD: the slide's own heading in the script ("Slide 4", "Q2"), for the recording list. */
  scriptHeading(slideId: string): string | null {
    const heading = this.slide(slideId).get('scriptHeading');
    return typeof heading === 'string' && heading ? heading : null;
  }

  setScriptHeading(slideId: string, heading: string | null): void {
    this.transact(() => {
      if (heading) this.slide(slideId).set('scriptHeading', heading);
      else this.slide(slideId).delete('scriptHeading');
    });
  }

  /** Puts a segment at `index` of its slide's script, within the course-wide order. */
  private placeSegment(slideId: string, segmentId: string, index?: number): void {
    const { segmentOrder } = this.roots;
    const siblings = this.segmentIds(slideId).filter((id) => id !== segmentId);
    const at =
      index === undefined ? siblings.length : Math.max(0, Math.min(index, siblings.length));
    const order = segmentOrder.toArray();
    const before = siblings[at];
    const after = siblings[at - 1];
    if (before !== undefined && order.includes(before)) {
      segmentOrder.insert(order.indexOf(before), [segmentId]);
    } else if (after !== undefined && order.includes(after)) {
      segmentOrder.insert(order.indexOf(after) + 1, [segmentId]);
    } else {
      segmentOrder.push([segmentId]);
    }
  }

  // Layers ------------------------------------------------------------------------------------

  baseLayerId(slideId: string): string {
    return getString(requireEntity(this.slide(slideId), 'base', 'base layer'), 'id');
  }

  /** Named layers, in order. The base layer is not included. */
  layerIds(slideId: string): string[] {
    const slide = this.slide(slideId);
    return orderedIds(
      requireArray(slide, 'layerOrder', 'layer order'),
      requireEntity(slide, 'layers', 'layers'),
    );
  }

  layer(slideId: string, layerId: string): YEntity {
    const slide = this.slide(slideId);
    const base = requireEntity(slide, 'base', 'base layer');
    if (getString(base, 'id') === layerId) return base;
    const layer = getEntity(requireEntity(slide, 'layers', 'layers'), layerId);
    if (!layer) throw new Error('That layer no longer exists. It may have been deleted.');
    return layer;
  }

  addLayer(slideId: string, name: string): string {
    return this.transact(() => {
      if (slideId === BACKGROUND_ID) throw new Error('The course background has no layers.');
      const slide = this.slide(slideId);
      const id = this.createId();
      // New layers hide the others when they open, as in Storyline (stage Q); older ones keep
      // showing together, as they always have.
      const layer = this.newLayer(id, name);
      layer.set('hideOthers', true);
      requireEntity(slide, 'layers', 'layers').set(id, layer);
      requireArray<string>(slide, 'layerOrder', 'layer order').push([id]);
      return id;
    });
  }

  /** A layer's settings (stage Q): hide the others when it opens, modal, pause the slide. */
  setLayerSettings(
    slideId: string,
    layerId: string,
    settings: { hideOthers?: boolean; modal?: boolean; pauseSlide?: boolean },
  ): void {
    this.transact(() => {
      if (layerId === this.baseLayerId(slideId))
        throw new Error('The slide itself has no layer settings.');
      const layer = this.layer(slideId, layerId);
      for (const [key, value] of Object.entries(settings)) {
        if (typeof value === 'boolean') layer.set(key, value);
      }
    });
  }

  /** A slide's navigation settings (stage W): revisit, hidden buttons, the menu. */
  setSlideNavigation(slideId: string, patch: Partial<SlideNavigation>): void {
    this.transact(() => {
      if (slideId === BACKGROUND_ID) return;
      writeNavigation(this.slide(slideId), patch);
    });
  }

  /** Marks a slide as a scenario, or not (ADR 0039): its choices go to Detailed reporting. */
  setSlideScenario(slideId: string, on: boolean): void {
    this.transact(() => {
      if (slideId === BACKGROUND_ID) return;
      writeScenario(this.slide(slideId), on);
    });
  }

  /** Stage AE (ADR 0045): a slide made from a script's "Interactive scenario" slide. */
  isScenarioVideo(slideId: string): boolean {
    return this.slide(slideId).get('scenarioVideo') === true;
  }

  setScenarioVideo(slideId: string, on: boolean): void {
    this.transact(() => {
      if (slideId === BACKGROUND_ID) return;
      const slide = this.slide(slideId);
      if (on) slide.set('scenarioVideo', true);
      else {
        slide.delete('scenarioVideo');
        slide.delete('scenarioVoices');
      }
    });
  }

  /** Stage AE: the studio records a scenario video's voices, so its parts are in the list. */
  scenarioVoices(slideId: string): boolean {
    return this.slide(slideId).get('scenarioVoices') === true;
  }

  setScenarioVoices(slideId: string, on: boolean): void {
    this.transact(() => {
      const slide = this.slide(slideId);
      if (on) slide.set('scenarioVoices', true);
      else slide.delete('scenarioVoices');
    });
  }

  /**
   * Stage AE: a slide whose parts the studio records: every slide but a scenario video whose
   * voices the studio doesn't record.
   */
  inRecordingList(slideId: string): boolean {
    return !this.isScenarioVideo(slideId) || this.scenarioVoices(slideId);
  }

  /** Shows or hides the course background behind a slide (stage Q). */
  setHideBackground(slideId: string, hide: boolean): void {
    this.transact(() => {
      const slide = this.slide(slideId);
      if (slideId === BACKGROUND_ID) return;
      if (hide) slide.set('hideBackground', true);
      else slide.delete('hideBackground');
    });
  }

  /**
   * Sets how an object looks in one of its states (stage Q): a look, null to turn the state
   * off, or undefined to go back to the automatic one (buttons) or none.
   */
  setObjectState(
    address: ObjectAddress,
    state: ObjectStateName,
    look: StateLook | null | undefined,
  ): void {
    this.transact(() => {
      const object = this.objectAt(address);
      const states = { ...readStoredStates(object.get('states')) };
      if (look === undefined) delete states[state];
      else states[state] = look;
      if (Object.keys(states).length) object.set('states', plain(states));
      else object.delete('states');
    });
  }

  /** An object's motion paths (stage R). */
  motionPaths(address: ObjectAddress): MotionPath[] {
    return readPaths(this.objectAt(address).get('paths'));
  }

  /** Replaces an object's motion paths; none removes them. */
  setMotionPaths(address: ObjectAddress, paths: MotionPath[]): void {
    this.transact(() => {
      const object = this.objectAt(address);
      const clean = readPaths(plain(paths));
      if (clean.length) object.set('paths', clean);
      else object.delete('paths');
    });
  }

  /** Adds a motion path to an object. Returns its ID. */
  addMotionPath(address: ObjectAddress, path: Omit<MotionPath, 'id'>): string {
    return this.transact(() => {
      const id = this.createId();
      this.setMotionPaths(address, [...this.motionPaths(address), { ...path, id }]);
      return id;
    });
  }

  /** Changes one of an object's motion paths. */
  setMotionPath(
    address: ObjectAddress,
    pathId: string,
    patch: Partial<Omit<MotionPath, 'id'>>,
  ): void {
    this.transact(() =>
      this.setMotionPaths(
        address,
        this.motionPaths(address).map((path) =>
          path.id === pathId ? { ...path, ...patch } : path,
        ),
      ),
    );
  }

  /** How the slide comes in (stage R): a fade, or null for none. */
  setSlideTransition(slideId: string, transition: SlideTransition | null): void {
    this.transact(() => {
      const slide = this.slide(slideId);
      if (slideId === BACKGROUND_ID) return;
      const clean = readTransition(transition);
      if (clean) slide.set('transition', plain(clean));
      else slide.delete('transition');
    });
  }

  /** An object's states as stored, roles included. */
  storedStates(address: ObjectAddress): StoredStates {
    return readStoredStates(this.objectAt(address).get('states'));
  }

  /** Renames a named layer. The base layer has no name of its own. */
  renameLayer(slideId: string, layerId: string, name: string): void {
    this.transact(() => {
      if (layerId === this.baseLayerId(slideId)) throw new Error('The base layer has no name.');
      this.layer(slideId, layerId).set('name', name);
    });
  }

  /** Moves a named layer to `toIndex` among the named layers (the base layer stays below). */
  moveLayer(slideId: string, layerId: string, toIndex: number): void {
    this.transact(() => {
      const slide = this.slide(slideId);
      moveId(
        requireArray(slide, 'layerOrder', 'layer order'),
        requireEntity(slide, 'layers', 'layers'),
        layerId,
        toIndex,
      );
    });
  }

  /** Deletes a named layer and everything on it. Triggers that showed it simply do nothing. */
  removeLayer(slideId: string, layerId: string): void {
    this.transact(() => {
      if (layerId === this.baseLayerId(slideId)) {
        throw new Error('The base layer is the slide itself and can’t be deleted.');
      }
      const slide = this.slide(slideId);
      // Its segments go back to the slide, and their recordings to its base layer's timeline.
      for (const segment of this.segments(slideId)) {
        if (segment.layerId === layerId) this.segment(segment.id).delete('layerId');
      }
      for (const clip of this.clips(slideId)) {
        if (clip.layerId === layerId) this.moveClipToLayer(clip.id, this.baseLayerId(slideId));
      }
      requireEntity(slide, 'layers', 'layers').delete(layerId);
      removeId(requireArray(slide, 'layerOrder', 'layer order'), layerId);
      // A question or result that showed this layer now shows none.
      const question = getEntity(slide, 'question');
      const feedback = question?.get('feedback');
      if (question && feedback && typeof feedback === 'object') {
        const links = plain(
          feedback as { correctLayerId: string | null; incorrectLayerId: string | null },
        );
        if (links.correctLayerId === layerId) links.correctLayerId = null;
        if (links.incorrectLayerId === layerId) links.incorrectLayerId = null;
        question.set('feedback', links);
      }
      const result = slide.get('result');
      if (result && typeof result === 'object') {
        const links = plain(result as ResultSettings);
        if (links.passedLayerId === layerId) links.passedLayerId = null;
        if (links.failedLayerId === layerId) links.failedLayerId = null;
        slide.set('result', links);
      }
    });
  }

  private newLayer(id: string, name: string): YEntity {
    return new Y.Map<unknown>([
      ['id', id],
      ['name', name],
      ['objects', new Y.Map()],
      ['objectOrder', new Y.Array()],
      ['triggers', new Y.Map()],
      ['triggerOrder', new Y.Array()],
    ]);
  }

  // Objects -----------------------------------------------------------------------------------

  /** Back to front. */
  objectIds(slideId: string, layerId: string): string[] {
    const layer = this.layer(slideId, layerId);
    return orderedIds(
      requireArray(layer, 'objectOrder', 'object order'),
      requireEntity(layer, 'objects', 'objects'),
    );
  }

  object(slideId: string, layerId: string, objectId: string): YEntity {
    const object = getEntity(
      requireEntity(this.layer(slideId, layerId), 'objects', 'objects'),
      objectId,
    );
    if (!object) throw new Error('That object no longer exists. It may have been deleted.');
    return object;
  }

  addObject(slideId: string, layerId: string, init: ObjectInit): string {
    return this.transact(() => {
      const layer = this.layer(slideId, layerId);
      const id = this.createId();
      const object = new Y.Map<unknown>();
      requireEntity(layer, 'objects', 'objects').set(id, object);
      requireArray<string>(layer, 'objectOrder', 'object order').push([id]);

      object.set('id', id);
      object.set('type', init.type);
      object.set('name', init.name);
      object.set(
        'geometry',
        new Y.Map<unknown>([
          ['base', { rotation: 0, ...init.rect }],
          ...Object.entries(plain(init.geometryOverrides ?? {})),
        ]),
      );
      object.set('altText', localizedMap(init.altText));
      object.set('decorative', init.decorative ?? false);
      object.set('tabOrder', init.tabOrder ?? null);
      object.set('timeline', plain(init.timeline ?? { startMs: 0, endMs: null }));
      object.set('animations', new Y.Array());
      object.set('hiddenAtStart', init.hiddenAtStart ?? false);
      if (init.panelId && init.type !== 'panel') object.set('panelId', init.panelId);
      if (init.groupId && init.type !== 'group') object.set('groupId', init.groupId);

      switch (init.type) {
        case 'text':
        case 'button':
        case 'shape':
          object.set('style', mergeStyle(DEFAULT_STYLES[init.type], init.style));
          object.set(
            'content',
            new Y.Map(LANGUAGES.map((language) => [language, new Y.XmlFragment()])),
          );
          object.set(
            'textDirection',
            new Y.Map<DirectionOverride>(Object.entries(init.textDirection ?? {})),
          );
          for (const [language, rich] of Object.entries(init.content ?? {})) {
            writeRichText(contentFragment(object, language as Language), rich);
          }
          if (init.everyLanguage) object.set('everyLanguage', true);
          if (init.type === 'shape') object.set('shape', init.shape ?? 'rectangle');
          break;
        case 'choiceList':
          object.set('style', mergeStyle(DEFAULT_STYLES.choiceList, init.style));
          break;
        case 'panel':
          object.set('style', mergeStyle(DEFAULT_STYLES.panel, init.style));
          break;
        case 'group':
          break;
        case 'table': {
          object.set('style', mergeStyle(DEFAULT_STYLES.table, init.style));
          object.set('header', { row: true, column: false });
          object.set('headerFill', null);
          const rows = Y.Array.from(Array.from({ length: init.rows ?? 3 }, () => this.createId()));
          const columns = Y.Array.from(
            Array.from({ length: init.columns ?? 3 }, () => this.createId()),
          );
          object.set('rowOrder', rows);
          object.set('columnOrder', columns);
          object.set('columnWidths', new Y.Map<number>(columns.toArray().map((id) => [id, 1])));
          const cells = new Y.Map<Y.Map<unknown>>();
          for (const row of rows.toArray()) {
            for (const column of columns.toArray()) cells.set(`${row}:${column}`, newCell());
          }
          object.set('cells', cells);
          break;
        }
        case 'image':
          object.set('media', new Y.Map<unknown>(Object.entries(plain(init.media))));
          object.set('fit', init.fit ?? 'contain');
          object.set('crop', init.crop ? plain(init.crop) : null);
          if (init.logo) object.set('logo', init.logo);
          break;
        case 'hotspot':
          object.set('shape', init.shape ?? 'rectangle');
          break;
        case 'video':
          object.set('media', new Y.Map<unknown>(Object.entries(plain(init.media))));
          object.set(
            'poster',
            new Y.Map<unknown>(Object.entries(plain(init.poster ?? { base: null }))),
          );
          object.set('fit', init.fit ?? 'contain');
          object.set('start', init.start ?? 'timeline');
          object.set('muted', init.muted ?? false);
          object.set('captions', new Y.Map<unknown>(Object.entries(plain(init.captions ?? {}))));
          break;
        case 'icon':
          object.set('glyph', plain(init.glyph));
          object.set('colour', init.colour ?? roleColour('primary'));
          object.set('motion', init.motion ? plain(init.motion) : null);
          object.set('swapTo', init.swapTo ? plain(init.swapTo) : null);
          break;
        case 'illustration':
          object.set('illustration', plain(init.illustration));
          object.set('parts', plain(init.parts));
          break;
      }
      return id;
    });
  }

  /** Moves an object in its layer's stacking order: to the front or back, or one step. */
  arrangeObject(address: ObjectAddress, where: 'front' | 'forward' | 'backward' | 'back'): void {
    this.transact(() => {
      const layer = this.layer(address.slideId, address.layerId);
      const order = requireArray<string>(layer, 'objectOrder', 'object order');
      const objects = requireEntity(layer, 'objects', 'objects');
      const ids = orderedIds(order, objects);
      const index = ids.indexOf(address.objectId);
      if (index === -1) return;
      const target = {
        front: ids.length - 1,
        forward: Math.min(ids.length - 1, index + 1),
        backward: Math.max(0, index - 1),
        back: 0,
      }[where];
      if (target !== index) moveId(order, objects, address.objectId, target);
      // A group's members stay right under it, in their order (Phase 5).
      if (getString(this.objectAt(address), 'type') === 'group') {
        const members = this.groupMembers(address);
        for (const id of members) {
          const now = orderedIds(order, objects);
          moveId(order, objects, id, now.indexOf(address.objectId));
        }
      }
    });
  }

  removeObject(address: ObjectAddress): void {
    this.removeOne(address, true);
  }

  /** `tidy`: a group left with one member is ungrouped (not when the group itself is going). */
  private removeOne(address: ObjectAddress, tidy: boolean): void {
    this.transact(() => {
      const layer = this.layer(address.slideId, address.layerId);
      // A scrolling panel, or a group (Phase 5), goes with what is in it, as in Storyline.
      const type = getString(this.objectAt(address), 'type');
      const key = type === 'panel' ? 'panelId' : type === 'group' ? 'groupId' : null;
      if (key) {
        for (const id of this.objectIds(address.slideId, address.layerId)) {
          const inside = this.object(address.slideId, address.layerId, id);
          if (inside.get(key) === address.objectId) {
            this.removeOne({ ...address, objectId: id }, false);
          }
        }
      }
      const groupId = this.objectAt(address).get('groupId');
      requireEntity(layer, 'objects', 'objects').delete(address.objectId);
      removeId(requireArray(layer, 'objectOrder', 'object order'), address.objectId);
      // A group left with fewer than two members goes, leaving its last one loose.
      if (tidy && typeof groupId === 'string') this.tidyGroup({ ...address, objectId: groupId });
    });
  }

  /**
   * Applies a geometry edit made while editing `language` (decision 5): fields that language
   * already overrides change there, all other fields change for both languages.
   */
  editGeometry(address: ObjectAddress, language: Language, changed: Partial<Rect>): void {
    this.transact(() => {
      const object = this.objectAt(address);
      // A group's members move and scale with it; a member moved alone reshapes its group.
      if (getString(object, 'type') === 'group') {
        this.editGroupGeometry(address, language, changed);
        return;
      }
      // A scrolling panel takes what is in it along (stage S).
      const before =
        getString(object, 'type') === 'panel' &&
        (changed.x !== undefined || changed.y !== undefined)
          ? resolveGeometry(readGeometry(object), language)
          : null;
      const geometry = requireEntity(object, 'geometry', 'object geometry');
      const own = geometry.get(language);
      const overridden = own && typeof own === 'object' ? Object.keys(own) : [];
      const base: Partial<Rect> = {};
      const override: Partial<Rect> = {};
      for (const [key, value] of Object.entries(changed) as Array<[keyof Rect, number]>) {
        if (overridden.includes(key)) override[key] = value;
        else base[key] = value;
      }
      if (Object.keys(base).length) this.setGeometry(address, base);
      if (Object.keys(override).length) this.setGeometry(address, override, language);
      const groupId = object.get('groupId');
      if (typeof groupId === 'string' && this.hasObject({ ...address, objectId: groupId })) {
        this.fitGroup({ ...address, objectId: groupId });
      }
      if (!before) return;
      const dx = (changed.x ?? before.x) - before.x;
      const dy = (changed.y ?? before.y) - before.y;
      if (!dx && !dy) return;
      for (const id of this.objectIds(address.slideId, address.layerId)) {
        const inside = this.object(address.slideId, address.layerId, id);
        if (inside.get('panelId') !== address.objectId) continue;
        const rect = resolveGeometry(readGeometry(inside), language);
        this.editGeometry({ ...address, objectId: id }, language, {
          x: rect.x + dx,
          y: rect.y + dy,
        });
      }
    });
  }

  /** The IDs of a group's members, in stacking order. */
  groupMembers(address: ObjectAddress): string[] {
    return this.objectIds(address.slideId, address.layerId).filter(
      (id) => this.object(address.slideId, address.layerId, id).get('groupId') === address.objectId,
    );
  }

  /**
   * Groups objects (Phase 5, ADR 0041): at least two on one layer, none already in a group, a
   * group, or in or being a scrolling panel. The group goes where the topmost of them was, with
   * the members right under it in their order, so the stage and the player stack them alike.
   * Returns the group's ID.
   */
  groupObjects(slideId: string, layerId: string, objectIds: readonly string[]): string {
    return this.transact(() => {
      const order = this.objectIds(slideId, layerId);
      const members = order.filter((id) => objectIds.includes(id));
      if (members.length < 2) throw new Error('A group needs at least two objects.');
      for (const id of members) {
        const object = this.object(slideId, layerId, id);
        const type = getString(object, 'type');
        if (type === 'group' || object.get('groupId')) throw new Error("Groups can't be nested.");
        if (type === 'panel' || object.get('panelId')) {
          throw new Error("Scrolling panels and what is in them can't be grouped.");
        }
      }
      const used = new Set(order.map((id) => getString(this.object(slideId, layerId, id), 'name')));
      let n = 1;
      while (used.has(`Group ${n}`)) n++;
      const top = Math.max(...members.map((id) => order.indexOf(id)));
      const groupId = this.addObject(slideId, layerId, {
        type: 'group',
        name: `Group ${n}`,
        rect: { x: 0, y: 0, width: 1, height: 1 },
      });
      for (const id of members) this.object(slideId, layerId, id).set('groupId', groupId);
      // The members, then the group, where the topmost member was.
      const layerEntity = this.layer(slideId, layerId);
      const objects = requireEntity(layerEntity, 'objects', 'objects');
      const objectOrder = requireArray<string>(layerEntity, 'objectOrder', 'object order');
      const at = top - members.length + 1;
      [...members, groupId].forEach((id, k) => {
        moveId(objectOrder, objects, id, at + k);
      });
      this.fitGroup({ slideId, layerId, objectId: groupId });
      return groupId;
    });
  }

  /** Ungroups: the members stay where they are, loose, and the group goes. */
  ungroup(address: ObjectAddress): void {
    this.transact(() => {
      for (const id of this.groupMembers(address)) {
        this.object(address.slideId, address.layerId, id).delete('groupId');
      }
      const layer = this.layer(address.slideId, address.layerId);
      requireEntity(layer, 'objects', 'objects').delete(address.objectId);
      removeId(requireArray(layer, 'objectOrder', 'object order'), address.objectId);
    });
  }

  /** A group with fewer than two members left is ungrouped. */
  private tidyGroup(address: ObjectAddress): void {
    if (
      !getEntity(
        requireEntity(this.layer(address.slideId, address.layerId), 'objects', 'objects'),
        address.objectId,
      )
    )
      return;
    if (this.groupMembers(address).length < 2) this.ungroup(address);
    else this.fitGroup(address);
  }

  /** The group's geometry, in each language, made its members' bounds. */
  fitGroup(address: ObjectAddress): void {
    const members = this.groupMembers(address).map((id) =>
      readGeometry(this.object(address.slideId, address.layerId, id)),
    );
    if (members.length === 0) return;
    const bounds = (language: Language) => {
      const rects = members.map((geometry) => resolveGeometry(geometry, language));
      const x = Math.min(...rects.map((r) => r.x));
      const y = Math.min(...rects.map((r) => r.y));
      return {
        x,
        y,
        width: Math.max(...rects.map((r) => r.x + r.width)) - x,
        height: Math.max(...rects.map((r) => r.y + r.height)) - y,
      };
    };
    const geometry = requireEntity(this.objectAt(address), 'geometry', 'object geometry');
    const en = bounds('en');
    geometry.set('base', { ...en, rotation: 0 });
    const ar = bounds('ar');
    const differs = (['x', 'y', 'width', 'height'] as const).filter((key) => ar[key] !== en[key]);
    if (differs.length) geometry.set('ar', Object.fromEntries(differs.map((k) => [k, ar[k]])));
    else geometry.delete('ar');
  }

  /**
   * A group moved or resized while editing `language`: each member moves by as much, or scales
   * from the group's top-left by as much, and the group fits around them again.
   */
  private editGroupGeometry(
    address: ObjectAddress,
    language: Language,
    changed: Partial<Rect>,
  ): void {
    const before = resolveGeometry(readGeometry(this.objectAt(address)), language);
    const after = { ...before, ...changed };
    const sx = before.width > 0 ? after.width / before.width : 1;
    const sy = before.height > 0 ? after.height / before.height : 1;
    for (const id of this.groupMembers(address)) {
      const member = { ...address, objectId: id };
      const rect = resolveGeometry(readGeometry(this.objectAt(member)), language);
      const next: Partial<Rect> = {
        x: Math.round(after.x + (rect.x - before.x) * sx),
        y: Math.round(after.y + (rect.y - before.y) * sy),
      };
      if (sx !== 1) next.width = Math.round(rect.width * sx);
      if (sy !== 1) next.height = Math.round(rect.height * sy);
      this.editMemberGeometry(member, language, next);
    }
    this.fitGroup(address);
  }

  /** A member's own edit, without fitting its group each time. */
  private editMemberGeometry(address: ObjectAddress, language: Language, changed: Partial<Rect>) {
    const object = this.objectAt(address);
    const geometry = requireEntity(object, 'geometry', 'object geometry');
    const own = geometry.get(language);
    const overridden = own && typeof own === 'object' ? Object.keys(own) : [];
    const base: Partial<Rect> = {};
    const override: Partial<Rect> = {};
    for (const [key, value] of Object.entries(changed) as Array<[keyof Rect, number]>) {
      if (overridden.includes(key)) override[key] = value;
      else base[key] = value;
    }
    if (Object.keys(base).length) this.setGeometry(address, base);
    if (Object.keys(override).length) this.setGeometry(address, override, language);
  }

  // Tables (Phase 5) --------------------------------------------------------------------------

  /** A table cell's text in one language, by its `<row ID>:<column ID>`. */
  cellFragment(address: ObjectAddress, cellId: string, language: LanguageId): Y.XmlFragment {
    const cell = requireEntity(this.objectAt(address), 'cells', 'table cells').get(cellId);
    if (!(cell instanceof Y.Map)) throw new Error('That table cell no longer exists.');
    const fragment = (cell.get('content') as Y.Map<unknown>).get(language);
    if (!(fragment instanceof Y.XmlFragment)) throw new Error('That table cell has no text.');
    return fragment;
  }

  /**
   * Added languages (ADR 0053): an added language's own copy of a table cell's words, empty, to
   * type into. A dialect has no words of its own in a table; English and Arabic always have theirs.
   */
  startCellText(address: ObjectAddress, cellId: string, language: LanguageId): void {
    if (isBaseLanguage(language)) return;
    const cell = requireEntity(this.objectAt(address), 'cells', 'table cells').get(cellId);
    if (!(cell instanceof Y.Map)) throw new Error('That table cell no longer exists.');
    const content = cell.get('content') as Y.Map<unknown>;
    if (content.get(language) instanceof Y.XmlFragment) return;
    this.transact(() => content.set(language, new Y.XmlFragment()));
  }

  setCellText(address: ObjectAddress, cellId: string, language: LanguageId, rich: RichText): void {
    this.transact(() => {
      const cell = requireEntity(this.objectAt(address), 'cells', 'table cells').get(cellId);
      if (!(cell instanceof Y.Map)) throw new Error('That table cell no longer exists.');
      setRichValue(
        cell.get('content') as Y.Map<unknown>,
        language,
        rich,
        'That table cell has no text.',
      );
    });
  }

  /**
   * Gives the table `rows` rows and `columns` columns, adding or taking away at the end. Text in
   * cells that stay is kept; a new column takes an even share of the width.
   */
  resizeTable(address: ObjectAddress, rows: number, columns: number): void {
    this.transact(() => {
      const table = this.objectAt(address);
      const rowOrder = requireArray<string>(table, 'rowOrder', 'table rows');
      const columnOrder = requireArray<string>(table, 'columnOrder', 'table columns');
      const widths = requireEntity(table, 'columnWidths', 'table widths') as Y.Map<number>;
      const cells = requireEntity(table, 'cells', 'table cells') as Y.Map<Y.Map<unknown>>;
      const wanted = {
        rows: Math.max(1, Math.min(20, rows)),
        columns: Math.max(1, Math.min(8, columns)),
      };
      while (columnOrder.length > wanted.columns) {
        const id = columnOrder.get(columnOrder.length - 1);
        columnOrder.delete(columnOrder.length - 1, 1);
        widths.delete(id);
        for (const row of rowOrder.toArray()) cells.delete(`${row}:${id}`);
      }
      while (rowOrder.length > wanted.rows) {
        const id = rowOrder.get(rowOrder.length - 1);
        rowOrder.delete(rowOrder.length - 1, 1);
        for (const column of columnOrder.toArray()) cells.delete(`${id}:${column}`);
      }
      while (columnOrder.length < wanted.columns) {
        const id = this.createId();
        columnOrder.push([id]);
        const shares = [...widths.values()];
        widths.set(id, shares.length ? shares.reduce((a, b) => a + b, 0) / shares.length : 1);
        for (const row of rowOrder.toArray()) cells.set(`${row}:${id}`, newCell());
      }
      while (rowOrder.length < wanted.rows) {
        const id = this.createId();
        rowOrder.push([id]);
        for (const column of columnOrder.toArray()) cells.set(`${id}:${column}`, newCell());
      }
    });
  }

  /** Sets a column's share of the table's width. */
  setColumnWidth(address: ObjectAddress, columnId: string, share: number): void {
    this.transact(() => {
      const widths = requireEntity(this.objectAt(address), 'columnWidths', 'table widths');
      widths.set(columnId, Math.max(0.1, share));
    });
  }

  /** Whether the first row, and the first column, are headers; and the headers' fill. */
  setTableHeader(
    address: ObjectAddress,
    header: Partial<{ row: boolean; column: boolean }>,
    headerFill?: string | null,
  ): void {
    this.transact(() => {
      const table = this.objectAt(address);
      const current = (table.get('header') ?? { row: true, column: false }) as {
        row: boolean;
        column: boolean;
      };
      table.set('header', { ...current, ...header });
      if (headerFill !== undefined) table.set('headerFill', headerFill);
    });
  }

  /** True when the object is on that layer. */
  hasObject(address: ObjectAddress): boolean {
    return !!getEntity(
      requireEntity(this.layer(address.slideId, address.layerId), 'objects', 'objects'),
      address.objectId,
    );
  }

  objectAt(address: ObjectAddress): YEntity {
    return this.object(address.slideId, address.layerId, address.objectId);
  }

  /** Shows the object's lines in every language at once, or only the shown one's (ADR 0059). */
  setEveryLanguage(address: ObjectAddress, on: boolean): void {
    this.transact(() => {
      const object = this.objectAt(address);
      if (on) object.set('everyLanguage', true);
      else object.delete('everyLanguage');
    });
  }

  // Per-language object fields ----------------------------------------------------------------

  setRichText(address: ObjectAddress, language: LanguageId, rich: RichText): void {
    this.transact(() =>
      setRichValue(
        requireEntity(this.objectAt(address), 'content', 'text content'),
        language,
        rich,
        `The course file is missing the ${language} text of this object.`,
      ),
    );
  }

  /**
   * Dialects (ADR 0053): a dialect's own copy of an object's text, to type in on the stage,
   * starting from its parent's words. Returns false when it had one already.
   */
  startVariantText(address: ObjectAddress, variant: LanguageId): boolean {
    const content = requireEntity(this.objectAt(address), 'content', 'text content');
    if (isBaseLanguage(variant) || content.get(variant) instanceof Y.XmlFragment) return false;
    // An added language starts with no words: never another language's (ADR 0053).
    const language = this.languageOfId(variant);
    this.transact(() => {
      const parent = language === variant ? undefined : content.get(language);
      const fragment = new Y.XmlFragment();
      content.set(variant, fragment);
      writeRichText(fragment, readRichText(parent instanceof Y.XmlFragment ? parent : undefined));
    });
    return true;
  }

  /** The language a dialect is of, its own id for any language (ADR 0053). */
  private languageOfId(id: LanguageId): LanguageId {
    const variant = this.variants().find((each) => each.id === id);
    return variant && variant.parent !== id ? this.languageOfId(variant.parent) : id;
  }

  /** A dialect's copy left with its parent's words, or none, goes: it uses its parent's again. */
  dropUnchangedVariantText(address: ObjectAddress, variant: LanguageId): void {
    if (isBaseLanguage(variant)) return;
    const content = getEntity(this.objectAt(address), 'content');
    const own = content?.get(variant);
    if (!(own instanceof Y.XmlFragment)) return;
    const language = this.languageOfId(variant);
    const parent = language === variant ? undefined : content?.get(language);
    const mine = JSON.stringify(readRichText(own));
    const theirs = JSON.stringify(
      readRichText(parent instanceof Y.XmlFragment ? parent : undefined),
    );
    if ((language !== variant && mine === theirs) || isEmptyValue(readRichText(own))) {
      this.transact(() => content?.delete(variant));
    }
  }

  /**
   * "Mirror layout for Arabic": every object's Arabic position becomes its English position
   * reflected across the stage, and turned the other way. A hotspot over a picture moves with
   * the picture instead, keeping its place inside it, because the picture itself is not
   * flipped (decision 26). One undo step per call.
   */
  mirrorSlideForArabic(slideId: string, stageWidth: number): void {
    this.transact(() => {
      const layerIds = [this.baseLayerId(slideId), ...this.layerIds(slideId)];
      const english = (object: YEntity): Rect => {
        const geometry = requireEntity(object, 'geometry', 'object geometry');
        return {
          ...(plain(geometry.get('base')) as Rect),
          ...(plain(geometry.get('en') ?? {}) as Partial<Rect>),
        };
      };
      const all = layerIds.flatMap((layerId) =>
        this.objectIds(slideId, layerId).map((objectId) => {
          const object = this.object(slideId, layerId, objectId);
          return { layerId, objectId, type: getString(object, 'type'), rect: english(object) };
        }),
      );
      const pictures = all.filter((item) => item.type === 'image');
      const mirroredX = (rect: Rect) => stageWidth - rect.x - rect.width;
      for (const item of all) {
        const address = { slideId, layerId: item.layerId, objectId: item.objectId };
        const { rect } = item;
        // The topmost picture the hotspot lies within.
        const under =
          item.type === 'hotspot'
            ? [...pictures]
                .reverse()
                .find(
                  ({ rect: p }) =>
                    rect.x >= p.x &&
                    rect.y >= p.y &&
                    rect.x + rect.width <= p.x + p.width &&
                    rect.y + rect.height <= p.y + p.height,
                )
            : undefined;
        const x = under ? mirroredX(under.rect) + (rect.x - under.rect.x) : mirroredX(rect);
        this.setGeometry(address, rect.rotation ? { x, rotation: -rect.rotation } : { x }, 'ar');
      }
    });
  }

  /** Without a language, changes the shared geometry; with one, that language's override. */
  setGeometry(address: ObjectAddress, rect: Partial<Rect>, language?: Language): void {
    this.transact(() => {
      const geometry = requireEntity(this.objectAt(address), 'geometry', 'object geometry');
      const key = language ?? 'base';
      const current = geometry.get(key);
      geometry.set(key, plain({ ...(typeof current === 'object' ? current : {}), ...rect }));
    });
  }

  /** The language goes back to using the shared geometry. */
  clearGeometryOverride(address: ObjectAddress, language: Language): void {
    this.transact(() =>
      requireEntity(this.objectAt(address), 'geometry', 'object geometry').delete(language),
    );
  }

  /**
   * Sets the shared file (`base`) or a language variant. Clearing a variant (`null`) makes
   * that language fall back to the shared file again.
   */
  setMedia(address: ObjectAddress, variant: 'base' | LanguageId, assetKey: string | null): void {
    this.transact(() => {
      const media = requireEntity(this.objectAt(address), 'media', 'media reference');
      if (variant === 'base') media.set('base', assetKey);
      else if (assetKey === null) media.delete(variant);
      else media.set(variant, assetKey);
    });
  }

  /** A video's poster: the shared picture (`base`) or a language's own; null clears it. */
  setPoster(address: ObjectAddress, variant: 'base' | LanguageId, assetKey: string | null): void {
    this.transact(() => {
      const object = this.objectAt(address);
      let poster = getEntity(object, 'poster');
      if (!poster) {
        poster = new Y.Map<unknown>([['base', null]]) as YEntity;
        object.set('poster', poster);
      }
      if (variant === 'base') poster.set('base', assetKey);
      else if (assetKey === null) poster.delete(variant);
      else poster.set(variant, assetKey);
    });
  }

  /**
   * A video's captions in one language, as read from a caption file: the whole list is
   * replaced. Null or an empty list removes them. Any course language: a dialect's or added
   * language's own too (stage AP).
   */
  setVideoCaptions(address: ObjectAddress, language: LanguageId, captions: Caption[] | null): void {
    this.transact(() => {
      const object = this.objectAt(address);
      if (getString(object, 'type') !== 'video') throw new Error('Only videos have caption files.');
      let stored = getEntity(object, 'captions');
      if (!stored) {
        stored = new Y.Map<unknown>() as YEntity;
        object.set('captions', stored);
      }
      if (captions?.length) stored.set(language, plain(captions));
      else stored.delete(language);
    });
  }

  /** Changes plain fields of an object; fields an object type doesn't have are refused. */
  setObjectFields(address: ObjectAddress, fields: ObjectFields): void {
    this.transact(() => {
      const object = this.objectAt(address);
      const type = getString(object, 'type');
      for (const [key, value] of Object.entries(fields)) {
        if (value === undefined) continue;
        const allowed = OBJECT_FIELDS[key as keyof ObjectFields];
        if (allowed !== 'all' && !allowed.includes(type)) {
          throw new Error(`A ${type} object has no ${key}.`);
        }
        object.set(key, plain(value));
      }
    });
  }

  /**
   * Puts an object in a scrolling panel on its layer, or takes it out with null (stage S). Its
   * place on the slide doesn't change; a panel can't go in a panel.
   */
  setPanel(address: ObjectAddress, panelId: string | null): void {
    this.transact(() => {
      const object = this.objectAt(address);
      if (panelId === null) {
        object.delete('panelId');
        return;
      }
      if (getString(object, 'type') === 'panel') throw new Error("A panel can't go in a panel.");
      const panel = this.objectAt({ ...address, objectId: panelId });
      if (getString(panel, 'type') !== 'panel') throw new Error('That object is not a panel.');
      object.set('panelId', panelId);
    });
  }

  /** Makes a picture a logo slot (the client's logo or ours), or a picture again with null. */
  setLogoSlot(address: ObjectAddress, slot: 'client' | 'ours' | null): void {
    this.transact(() => {
      const object = this.objectAt(address);
      if (slot) object.set('logo', slot);
      else object.delete('logo');
    });
  }

  /** Changes an object's box style; only the fields given change. */
  setStyle(address: ObjectAddress, patch: StyleInit): void {
    this.transact(() => {
      const object = this.objectAt(address);
      const current = object.get('style');
      if (!current || typeof current !== 'object') {
        throw new Error('This object has no style to change.');
      }
      object.set('style', mergeStyle(plain(current as BoxStyle), patch));
    });
  }

  setAltText(address: ObjectAddress, language: LanguageId, text: string): void {
    this.transact(() =>
      setLocalizedValue(
        requireEntity(this.objectAt(address), 'altText', 'alt text'),
        language,
        text,
      ),
    );
  }

  /** `null` removes the override, so the course direction for that language applies. */
  setTextDirection(
    address: ObjectAddress,
    language: Language,
    direction: DirectionOverride | null,
  ): void {
    this.transact(() => {
      const map = requireEntity(this.objectAt(address), 'textDirection', 'text direction');
      if (direction === null) map.delete(language);
      else map.set(language, direction);
    });
  }

  // Triggers ----------------------------------------------------------------------------------

  triggerIds(slideId: string, layerId: string): string[] {
    const layer = this.layer(slideId, layerId);
    return orderedIds(
      requireArray(layer, 'triggerOrder', 'trigger order'),
      requireEntity(layer, 'triggers', 'triggers'),
    );
  }

  addTrigger(slideId: string, layerId: string, init: TriggerInit): string {
    return this.transact(() => {
      const layer = this.layer(slideId, layerId);
      const id = this.createId();
      requireEntity(layer, 'triggers', 'triggers').set(
        id,
        new Y.Map<unknown>([
          ['id', id],
          ['enabled', init.enabled ?? true],
          ['event', plain(init.event)],
          ['conditions', plain(init.conditions ?? [])],
          ['actions', plain(init.actions)],
          ...(init.match === 'any' ? ([['match', 'any']] as const) : []),
        ]),
      );
      requireArray<string>(layer, 'triggerOrder', 'trigger order').push([id]);
      return id;
    });
  }

  /** Changes a trigger: its event, conditions, actions or whether it is on. */
  updateTrigger(
    slideId: string,
    layerId: string,
    triggerId: string,
    patch: Partial<Omit<TriggerInit, 'enabled'>> & { enabled?: boolean },
  ): void {
    this.transact(() => {
      const trigger = getEntity(
        requireEntity(this.layer(slideId, layerId), 'triggers', 'triggers'),
        triggerId,
      );
      if (!trigger) throw new Error('That trigger no longer exists. It may have been deleted.');
      for (const [key, value] of Object.entries(patch)) {
        if (value !== undefined) trigger.set(key, plain(value));
      }
    });
  }

  /** Moves a trigger within its layer: triggers run in list order. */
  moveTrigger(slideId: string, layerId: string, triggerId: string, toIndex: number): void {
    this.transact(() => {
      const layer = this.layer(slideId, layerId);
      moveId(
        requireArray(layer, 'triggerOrder', 'trigger order'),
        requireEntity(layer, 'triggers', 'triggers'),
        triggerId,
        toIndex,
      );
    });
  }

  /** A layer's triggers, in order. */
  private triggers(slideId: string, layerId: string): YEntity[] {
    const all = requireEntity(this.layer(slideId, layerId), 'triggers', 'triggers');
    return this.triggerIds(slideId, layerId).flatMap((id) => getEntity(all, id) ?? []);
  }

  removeTrigger(slideId: string, layerId: string, triggerId: string): void {
    this.transact(() => {
      const layer = this.layer(slideId, layerId);
      requireEntity(layer, 'triggers', 'triggers').delete(triggerId);
      removeId(requireArray(layer, 'triggerOrder', 'trigger order'), triggerId);
    });
  }

  // Quiz --------------------------------------------------------------------------------------

  question(slideId: string): YEntity {
    const question = getEntity(this.slide(slideId), 'question');
    if (!question) throw new Error('This slide is not a question slide.');
    return question;
  }

  /** The text box that asks the question; its text is the LMS description. */
  promptObjectId(slideId: string): string | null {
    const id = this.question(slideId).get('promptObjectId');
    return typeof id === 'string' ? id : null;
  }

  choiceIds(slideId: string): string[] {
    const question = this.question(slideId);
    return orderedIds(
      requireArray(question, 'choiceOrder', 'choice order'),
      requireEntity(question, 'choices', 'choices'),
    );
  }

  /** Adds an answer choice. Its reporting ID (`Q01_A`, `Q01_B`, …) is assigned automatically. */
  addChoice(slideId: string, text: Partial<LocalizedText>, reportingId?: string): string {
    return this.transact(() => {
      const question = this.question(slideId);
      const id = this.createId();
      requireEntity(question, 'choices', 'choices').set(
        id,
        new Y.Map<unknown>([
          ['id', id],
          ['reportingId', reportingId ?? nextChoiceReportingId(question)],
          ['text', localizedMap(text)],
        ]),
      );
      requireArray<string>(question, 'choiceOrder', 'choice order').push([id]);
      return id;
    });
  }

  updateQuestion(slideId: string, patch: QuestionPatch): void {
    this.transact(() => {
      const question = this.question(slideId);
      for (const [key, value] of Object.entries(patch)) question.set(key, plain(value));
    });
  }

  /** Phase 5: the places of a drag and drop question, or the other list of a matching one. */
  targetIds(slideId: string): string[] {
    const question = this.question(slideId);
    const order = question.get('targetOrder');
    const targets = question.get('targets');
    if (!(order instanceof Y.Array) || !(targets instanceof Y.Map)) return [];
    return orderedIds(order as Y.Array<string>, targets as Y.Map<unknown>);
  }

  /** Phase 5: adds a target, its reporting ID `Q01_1`, `Q01_2`, … */
  addTarget(slideId: string, text: Partial<LocalizedText>, reportingId?: string): string {
    return this.transact(() => {
      const question = this.question(slideId);
      const id = this.createId();
      const targets = requireEntity(question, 'targets', 'targets');
      const taken = new Set(
        [...targets.values()].map((target) => getString(target as YEntity, 'reportingId')),
      );
      const base = getString(question, 'reportingId').split('_')[0] ?? 'Q';
      let n = targets.size + 1;
      while (taken.has(`${base}_${n}`)) n++;
      targets.set(
        id,
        new Y.Map<unknown>([
          ['id', id],
          ['reportingId', reportingId ?? `${base}_${n}`],
          ['text', localizedMap(text)],
        ]),
      );
      requireArray<string>(question, 'targetOrder', 'target order').push([id]);
      return id;
    });
  }

  /** Phase 5: removes a target, and any item's pairing with it. */
  removeTarget(slideId: string, targetId: string): void {
    this.transact(() => {
      const question = this.question(slideId);
      requireEntity(question, 'targets', 'targets').delete(targetId);
      removeId(requireArray(question, 'targetOrder', 'target order'), targetId);
      const pairs = (question.get('pairs') ?? {}) as Record<string, string>;
      question.set(
        'pairs',
        Object.fromEntries(Object.entries(pairs).filter(([, target]) => target !== targetId)),
      );
    });
  }

  /** 30 Nov: an item's or place's icon or picture, or none (null). */
  setChoicePicture(slideId: string, choiceId: string, picture: ChoicePicture | null): void {
    this.transact(() => {
      const question = this.question(slideId);
      const entity =
        getEntity(requireEntity(question, 'choices', 'choices'), choiceId) ??
        (question.get('targets') instanceof Y.Map
          ? getEntity(requireEntity(question, 'targets', 'targets'), choiceId)
          : undefined);
      if (!entity) throw new Error('That item no longer exists.');
      if (picture) entity.set('picture', plain(picture));
      else entity.delete('picture');
    });
  }

  setTargetText(slideId: string, targetId: string, language: LanguageId, text: string): void {
    this.transact(() => {
      const target = getEntity(
        requireEntity(this.question(slideId), 'targets', 'targets'),
        targetId,
      );
      if (!target) throw new Error('That place no longer exists.');
      setLocalizedValue(requireEntity(target, 'text', 'target text'), language, text);
    });
  }

  /** Removes an answer choice; if it was the right answer, the question has none until one is picked. */
  removeChoice(slideId: string, choiceId: string): void {
    this.transact(() => {
      const question = this.question(slideId);
      // Phase 5: an item's pairing goes with it.
      const pairs = question.get('pairs') as Record<string, string> | undefined;
      if (pairs?.[choiceId]) {
        const { [choiceId]: _gone, ...rest } = pairs;
        question.set('pairs', rest);
      }
      if (getString(question, 'type') === 'trueFalse') {
        throw new Error('A true/false question keeps its two answers.');
      }
      requireEntity(question, 'choices', 'choices').delete(choiceId);
      removeId(requireArray(question, 'choiceOrder', 'choice order'), choiceId);
      if (question.get('correctChoiceId') === choiceId) question.set('correctChoiceId', null);
      const right = question.get('correctChoiceIds');
      if (Array.isArray(right) && right.includes(choiceId)) {
        question.set(
          'correctChoiceIds',
          right.filter((id) => id !== choiceId),
        );
      }
    });
  }

  /**
   * Switches a question between one right answer (multiple choice) and several (multiple
   * response, stage V), keeping its choices and as much of its right answer as fits.
   */
  setQuestionType(slideId: string, type: 'multipleChoice' | 'multipleResponse'): void {
    this.transact(() => {
      const question = this.question(slideId);
      const was = getString(question, 'type');
      if (was === type) return;
      if (was !== 'multipleChoice' && was !== 'multipleResponse') {
        throw new Error('Only multiple choice and multiple response questions can switch.');
      }
      const one = question.get('correctChoiceId');
      const several = question.get('correctChoiceIds');
      if (type === 'multipleResponse') {
        question.set('correctChoiceIds', typeof one === 'string' ? [one] : []);
      } else {
        const first = Array.isArray(several) ? several[0] : undefined;
        question.set('correctChoiceId', typeof first === 'string' ? first : null);
        question.delete('correctChoiceIds');
      }
      question.set('type', type);
    });
  }

  /**
   * Makes any slide a graded question (stage V, ADR 0026): its right answer is a set of
   * conditions on its objects and variables. Next submits the answer before going on; a slide
   * without a Next trigger gets Submit. The slide keeps everything on it.
   */
  makeGraded(slideId: string): void {
    this.transact(() => {
      const slide = this.slide(slideId);
      if (getString(slide, 'kind') !== 'content') {
        throw new Error('Only a content slide can become a graded question.');
      }
      slide.set('kind', 'question');
      this.attachQuestion(slide, slideId, 'graded');
      const base = this.baseLayerId(slideId);
      const prompt = this.objectIds(slideId, base).find(
        (id) => this.object(slideId, base, id).get('type') === 'text',
      );
      if (prompt) this.question(slideId).set('promptObjectId', prompt);
      let next = false;
      for (const trigger of this.triggers(slideId, base)) {
        const event = trigger.get('event') as TriggerEvent | undefined;
        if (
          event?.type === 'click' &&
          event.target.kind === 'player' &&
          event.target.button === 'next'
        ) {
          const actions = (trigger.get('actions') as Action[] | undefined) ?? [];
          trigger.set('actions', plain<Action[]>([{ type: 'submitAnswer' }, ...actions]));
          next = true;
        }
      }
      if (!next) this.addTrigger(slideId, base, plain(DEFAULT_TRIGGERS.question));
    });
  }

  /**
   * Stage AD (ADR 0044): a content slide becomes a question slide in place, for Make a question
   * and an outline's question. It keeps its ID, script, recordings and objects; Next's own
   * trigger gives way to Submit's, as a new question slide has.
   */
  convertToQuestion(slideId: string, type: Exclude<QuestionType, 'graded'>): void {
    this.transact(() => {
      const slide = this.slide(slideId);
      if (getString(slide, 'kind') !== 'content' || this.bankOf(slideId)) {
        throw new Error('Only a content slide can become a question.');
      }
      slide.set('kind', 'question');
      this.attachQuestion(slide, slideId, type);
      const base = this.baseLayerId(slideId);
      for (const trigger of [...this.triggers(slideId, base)]) {
        const event = trigger.get('event') as TriggerEvent | undefined;
        if (
          event?.type === 'click' &&
          event.target.kind === 'player' &&
          event.target.button === 'next'
        ) {
          this.removeTrigger(slideId, base, getString(trigger, 'id'));
        }
      }
      this.addTrigger(slideId, base, plain(DEFAULT_TRIGGERS.question));
    });
  }

  /**
   * Session 3 (ADR 0048): a question slide back to a content slide, for an outline the author
   * approved. Its question, its question box, its choices and its feedback layers go, and
   * Submit's trigger gives way to Next's; its other objects, its script and its recordings
   * stay. Result slides that listed it stop scoring it, unless `keepInResults`, for a question
   * made again at once as another type. A graded slide keeps everything but its grading.
   */
  convertToContent(slideId: string, options: { keepInResults?: boolean } = {}): void {
    this.transact(() => {
      const slide = this.slide(slideId);
      const question = getEntity(slide, 'question');
      if (getString(slide, 'kind') !== 'question' || !question) {
        throw new Error('This slide is not a question.');
      }
      if (getString(question, 'type') === 'graded') this.stopGrading(slideId);
      else {
        const feedback = question.get('feedback') as
          | { correctLayerId?: string | null; incorrectLayerId?: string | null }
          | undefined;
        const prompt = question.get('promptObjectId');
        const base = this.baseLayerId(slideId);
        for (const layerId of [feedback?.correctLayerId, feedback?.incorrectLayerId]) {
          if (layerId && this.layerIds(slideId).includes(layerId))
            this.removeLayer(slideId, layerId);
        }
        for (const objectId of this.objectIds(slideId, base)) {
          const type = this.object(slideId, base, objectId).get('type');
          if (objectId === prompt || type === 'choiceList') {
            this.removeObject({ slideId, layerId: base, objectId });
          }
        }
        slide.delete('question');
        slide.set('kind', 'content');
        let next = false;
        for (const trigger of [...this.triggers(slideId, base)]) {
          const actions = (trigger.get('actions') as Action[] | undefined) ?? [];
          const event = trigger.get('event') as TriggerEvent | undefined;
          if (actions.some((action) => action.type === 'submitAnswer')) {
            const rest = actions.filter((action) => action.type !== 'submitAnswer');
            if (rest.length) trigger.set('actions', plain(rest));
            else {
              this.removeTrigger(slideId, base, getString(trigger, 'id'));
              continue;
            }
          }
          if (
            event?.type === 'click' &&
            event.target.kind === 'player' &&
            event.target.button === 'next'
          ) {
            next = true;
          }
        }
        if (!next) this.addTrigger(slideId, base, plain(DEFAULT_TRIGGERS.content));
      }
      if (options.keepInResults) return;
      for (const resultId of this.slideIds()) {
        const result = this.slide(resultId).get('result') as ResultSettings | undefined;
        if (result?.questions?.includes(slideId)) {
          this.setResultQuestions(
            resultId,
            result.questions.filter((id) => id !== slideId),
          );
        }
      }
    });
  }

  /** A graded slide back to a plain one: no question, and its triggers no longer submit. */
  stopGrading(slideId: string): void {
    this.transact(() => {
      const slide = this.slide(slideId);
      const question = getEntity(slide, 'question');
      if (!question || getString(question, 'type') !== 'graded') {
        throw new Error('This slide is not a graded question.');
      }
      slide.delete('question');
      slide.set('kind', 'content');
      const base = this.baseLayerId(slideId);
      for (const trigger of [...this.triggers(slideId, base)]) {
        const actions = ((trigger.get('actions') as Action[] | undefined) ?? []).filter(
          (action) => action.type !== 'submitAnswer',
        );
        if (actions.length) trigger.set('actions', plain(actions));
        else this.removeTrigger(slideId, base, getString(trigger, 'id'));
      }
    });
  }

  /**
   * The question slides a result slide scores (stage V), in course order; null goes back to
   * the default: the questions since the result slide before it.
   */
  setResultQuestions(slideId: string, questionSlideIds: string[] | null): void {
    this.transact(() => {
      const slide = this.slide(slideId);
      const result = slide.get('result');
      if (getString(slide, 'kind') !== 'result' || !result || typeof result !== 'object') {
        throw new Error('This slide is not a result slide.');
      }
      const { questions: _old, ...rest } = result as ResultSettings;
      slide.set(
        'result',
        plain(questionSlideIds ? { ...rest, questions: questionSlideIds } : rest),
      );
    });
  }

  moveChoice(slideId: string, choiceId: string, index: number): void {
    this.transact(() => {
      const question = this.question(slideId);
      moveId(
        requireArray(question, 'choiceOrder', 'choice order'),
        requireEntity(question, 'choices', 'choices'),
        choiceId,
        index,
      );
    });
  }

  /** A choice's text in one language; empty means it still needs writing or translating. */
  setChoiceText(slideId: string, choiceId: string, language: LanguageId, text: string): void {
    this.transact(() => {
      // Phase 5: a place or match is written to as a choice is, by the translation table and find.
      const targets = this.question(slideId).get('targets');
      if (targets instanceof Y.Map && targets.has(choiceId)) {
        this.setTargetText(slideId, choiceId, language, text);
        return;
      }
      const choice = requireEntity(
        requireEntity(this.question(slideId), 'choices', 'choices'),
        choiceId,
        'choice',
      );
      setLocalizedValue(requireEntity(choice, 'text', 'choice text'), language, text);
    });
  }

  /**
   * The question's ASCII ID for the LMS. Choice IDs made from the old one (`Q01_A`) follow it,
   * so they keep matching. Refuses an ID that is not ASCII or that another question uses. An
   * ID the author sets is never labelled automatically afterwards.
   */
  setQuestionReportingId(slideId: string, reportingId: string): void {
    this.transact(() => {
      const question = this.question(slideId);
      const old = getString(question, 'reportingId');
      if (old === reportingId) return;
      const problem = reportingIdProblem(reportingId, this.questionReportingIds(slideId));
      if (problem) throw new Error(REPORTING_ID_MESSAGES[problem]);
      question.set('reportingId', reportingId);
      question.delete('autoLabel');
      renameChoices(question, old, reportingId);
    });
  }

  /** The question keeps the ID it has: it gets no label from its text (the sample's `Q01`). */
  keepQuestionReportingId(slideId: string): void {
    this.transact(() => this.question(slideId).delete('autoLabel'));
  }

  /**
   * Gives a new question's ID its label from the English question text, once (decision 33):
   * `Q01` becomes `Q01_receive_email_technical` when the author first leaves the question text
   * box (`objectId`) with English in it. Later edits leave the ID alone, as do IDs the author
   * set and questions made before labels existed. Choice IDs keep `Q01_A`. Returns whether the
   * ID changed; anything else (another box, a deleted slide) is ignored.
   */
  labelQuestionReportingId(slideId: string, objectId: string): boolean {
    const slide = this.roots.slides.get(slideId);
    const question = slide ? getEntity(slide, 'question') : undefined;
    if (!slide || !question || question.get('autoLabel') !== true) return false;
    if (question.get('promptObjectId') !== objectId) return false;
    const layers = requireEntity(slide, 'layers', 'layers');
    const box = [getEntity(slide, 'base'), ...layers.values()]
      .map((layer) => (layer ? getEntity(layer as YEntity, 'objects') : undefined))
      .map((objects) => (objects ? getEntity(objects, objectId) : undefined))
      .find(Boolean);
    const fragment = box ? getEntity(box, 'content')?.get('en') : undefined;
    const label = reportingLabel(
      fragment instanceof Y.XmlFragment ? plainText(readRichText(fragment)) : '',
    );
    if (label === '') return false;
    const reportingId = `${choicePrefix(getString(question, 'reportingId'))}_${label}`;
    if (reportingIdProblem(reportingId, this.questionReportingIds(slideId))) return false;
    this.transact(() => {
      question.set('reportingId', reportingId);
      question.delete('autoLabel');
    });
    return true;
  }

  /** Reporting IDs of every question but the one on `exceptSlideId`. */
  questionReportingIds(exceptSlideId?: string): string[] {
    const ids: string[] = [];
    for (const [id, slide] of this.roots.slides.entries()) {
      const question = id === exceptSlideId ? undefined : getEntity(slide, 'question');
      if (question) ids.push(getString(question, 'reportingId'));
    }
    return ids;
  }

  /** A choice's ASCII ID for the LMS. True/false keep `true` and `false`, as SCORM requires. */
  setChoiceReportingId(slideId: string, choiceId: string, reportingId: string): void {
    this.transact(() => {
      const question = this.question(slideId);
      if (getString(question, 'type') === 'trueFalse') {
        throw new Error('True/false answers are reported as true and false.');
      }
      const choices = requireEntity(question, 'choices', 'choices');
      const choice = requireEntity(choices, choiceId, 'choice');
      const taken = [...choices.entries()]
        .filter(([id]) => id !== choiceId)
        .map(([, other]) => getString(other as YEntity, 'reportingId'));
      const problem = reportingIdProblem(reportingId, taken);
      if (problem) throw new Error(REPORTING_ID_MESSAGES[problem]);
      choice.set('reportingId', reportingId);
    });
  }

  setResultLayers(slideId: string, result: ResultSettings): void {
    this.transact(() => {
      const slide = this.slide(slideId);
      if (getString(slide, 'kind') !== 'result')
        throw new Error('This slide is not a result slide.');
      slide.set('result', plain(result));
    });
  }

  private attachQuestion(slide: YEntity, slideId: string, type: QuestionType): void {
    const question = new Y.Map<unknown>();
    slide.set('question', question);
    question.set('reportingId', this.nextQuestionReportingId());
    // The ID gets its label from the English question text later, once (decision 33).
    question.set('autoLabel', true);
    question.set('type', type);
    question.set('promptObjectId', null);
    question.set('choices', new Y.Map());
    question.set('choiceOrder', new Y.Array());
    question.set('correctChoiceId', null);
    question.set('shuffle', false);
    question.set('showResultOnChoices', true);
    question.set('points', 1);
    question.set('feedback', { correctLayerId: null, incorrectLayerId: null });
    if (type === 'multipleResponse') question.set('correctChoiceIds', []);
    if (type === 'graded') question.set('correctWhen', { conditions: [], match: 'all' });
    // Phase 5: the new kinds' own parts.
    if (type === 'dragDrop' || type === 'matching') {
      question.set('targets', new Y.Map());
      question.set('targetOrder', new Y.Array());
      question.set('pairs', {});
    }
    if (type === 'matching') question.set('matchBy', 'drag');
    // A sequence is shuffled at the start of each attempt (decision 34).
    if (type === 'sequence') question.set('shuffle', true);
    if (type === 'textEntry') {
      question.set('answers', { en: [], ar: [] });
      question.set('exact', false);
    }
    if (type === 'numeric') question.set('numeric', { from: 0, to: 0 });
    if (type === 'trueFalse') {
      for (const choice of TRUE_FALSE_CHOICES) {
        this.addChoice(slideId, choice.text, choice.reportingId);
      }
    }
  }

  /** `Q01`, `Q02`, …: one more than the highest number in use, labelled or not. */
  private nextQuestionReportingId(): string {
    let highest = 0;
    for (const slide of this.roots.slides.values()) {
      const question = getEntity(slide, 'question');
      const match = question ? /^Q(\d+)(?:_|$)/.exec(getString(question, 'reportingId')) : null;
      if (match?.[1]) highest = Math.max(highest, Number(match[1]));
    }
    return `Q${String(highest + 1).padStart(2, '0')}`;
  }
}

/** A table cell: its text in each language. */
function newCell(): Y.Map<unknown> {
  return new Y.Map<unknown>([
    ['content', new Y.Map(LANGUAGES.map((language) => [language, new Y.XmlFragment()]))],
  ]);
}

function contentFragment(object: YEntity, language: Language): Y.XmlFragment {
  const fragment = requireEntity(object, 'content', 'text content').get(language);
  if (!(fragment instanceof Y.XmlFragment)) {
    throw new Error(`The course file is missing the ${language} text of this object.`);
  }
  return fragment;
}

const SEGMENT_CODE_RULE = 'A segment code uses only letters, digits, _ and -, up to 32 characters.';

function codeListed(code: string): string {
  return `${code} was in the recording list sent to the studio, which names its files by it, so its code stays.`;
}

/** A part's words in both languages, for telling whether they changed. */
function wordsOf(text: Partial<Record<Language, RichText>> | undefined): string {
  return LANGUAGES.map((language) =>
    plainText(text?.[language] ?? [])
      .replace(/\s+/g, ' ')
      .trim(),
  ).join('\n---\n');
}

/**
 * Stage AD: pairing a slide again keeps each code the recording list named with its own words.
 * A part whose words a listed part had takes that code; a listed code whose words changed is
 * not given to other words, so a studio file never lands on text it wasn't recorded for.
 */
export function keepListedCodes(
  existing: readonly Segment[],
  given: readonly SegmentInit[],
): SegmentInit[] {
  const listed = existing.filter((segment) => segment.listed);
  if (listed.length === 0) return [...given];
  const listedCodes = new Set(listed.map((segment) => segment.code));
  const byWords = new Map<string, string>();
  for (const segment of listed) {
    const words = wordsOf(segment.text);
    if (!byWords.has(words)) byWords.set(words, segment.code);
  }
  const used = new Set<string>();
  // Listed words first, so a listed code goes to its own words wherever they now are.
  const claimed = given.map((init) => {
    const code = byWords.get(wordsOf(init.text));
    if (code && !used.has(code)) {
      used.add(code);
      return code;
    }
    return null;
  });
  return given.map((init, index) => {
    const { code: _old, ...rest } = init;
    const own = claimed[index];
    if (own) return { ...rest, code: own };
    if (init.code && !listedCodes.has(init.code) && !used.has(init.code)) {
      used.add(init.code);
      return { ...rest, code: init.code };
    }
    return rest;
  });
}

function codeTaken(code: string): string {
  return `Another part of the script already uses the code ${code}.`;
}

function getNumberOr(entity: YEntity, key: string, fallback: number): number {
  const value = entity.get(key);
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function segmentFragment(segment: YEntity, language: Language): Y.XmlFragment {
  const fragment = requireEntity(segment, 'text', 'script text').get(language);
  if (!(fragment instanceof Y.XmlFragment)) {
    throw new Error(`The course file is missing the ${language} script text.`);
  }
  return fragment;
}

function mergeStyle(base: BoxStyle, init: StyleInit | undefined): BoxStyle {
  return plain({ ...base, ...init, text: { ...base.text, ...init?.text } });
}

/**
 * After a question's ID changes from `old` to `fresh`, its choices that still follow the old
 * prefix take the new one (`Q01_C` becomes `PHISH-01_C`); choices the author named stay.
 */
function renameChoices(question: YEntity, old: string, fresh: string): void {
  const from = `${choicePrefix(old)}_`;
  const to = `${choicePrefix(fresh)}_`;
  if (from === to) return;
  for (const choice of requireEntity(question, 'choices', 'choices').values()) {
    const entity = choice as YEntity;
    const current = getString(entity, 'reportingId');
    if (current.startsWith(from)) entity.set('reportingId', `${to}${current.slice(from.length)}`);
  }
}

/** A, B, …, Z, AA, AB, …: the first letter code not used by another choice of the question. */
function nextChoiceReportingId(question: YEntity): string {
  const prefix = choicePrefix(getString(question, 'reportingId'));
  const used = new Set(
    [...requireEntity(question, 'choices', 'choices').values()].map((choice) =>
      getString(choice as YEntity, 'reportingId'),
    ),
  );
  for (let index = 0; ; index++) {
    const candidate = `${prefix}_${letterCode(index)}`;
    if (!used.has(candidate)) return candidate;
  }
}

/** Letters, digits, `_`, `-` and `.`: safe as an LMS identifier in SCORM 1.2 and 2004. */
const REPORTING_ID = /^[A-Za-z0-9_.-]+$/;
export const REPORTING_ID_MAX = 64;

export type ReportingIdProblem = 'empty' | 'characters' | 'long' | 'taken';

/** What is wrong with a reporting ID, or null. `taken` lists the IDs it must differ from. */
export function reportingIdProblem(
  id: string,
  taken: readonly string[],
): ReportingIdProblem | null {
  if (id === '') return 'empty';
  if (!REPORTING_ID.test(id)) return 'characters';
  if (id.length > REPORTING_ID_MAX) return 'long';
  if (taken.includes(id)) return 'taken';
  return null;
}

const REPORTING_ID_MESSAGES: Record<ReportingIdProblem, string> = {
  empty: 'A reporting ID can’t be empty.',
  characters: 'A reporting ID uses only letters A to Z, digits, _, - and dots.',
  long: `A reporting ID has at most ${REPORTING_ID_MAX} characters.`,
  taken: 'Another question or choice already uses this reporting ID.',
};

function letterCode(index: number): string {
  let code = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    code = String.fromCharCode(65 + ((n - 1) % 26)) + code;
  }
  return code;
}
