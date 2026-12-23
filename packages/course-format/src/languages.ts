import { plainText, type RichText } from './rich-text';
import type { Course, Language, Slide, TextDirection } from './types';
import { courseLanguages, LANGUAGES } from './types';
import { courseVariants, isBaseLanguage, isEmptyValue, languageOf } from './variants';

/**
 * Added languages (ADR 0053, accepted for full languages 22 Dec 2026): any language beyond
 * English and Arabic, such as Urdu, Hindi or French, with its own words and recordings. It never
 * falls back to another language's words: what it lacks is missing, and the check before
 * publishing lists it, as it does for Arabic. Its player labels are English or Arabic, as the
 * author picks; its layout is the Arabic one when it is written right to left, else the English
 * one, and its text is sized on its own.
 *
 * In the course file its values sit in the same per-language maps as English and Arabic, under
 * its id (`ur`), only where the author gave them; its recordings are clips in its id. A course
 * without added languages is exactly as before.
 *
 * In a package, `settings.packageLanguages` lists every language the package offers, and the
 * player plays each one in the place of the layout it uses (`languageView`), so the renderer
 * keeps drawing English and Arabic layouts.
 */
export interface AddedLanguage {
  /** The key its values sit under, lower case: `ur`, `zh-hans`. Never changes. */
  id: string;
  /** Its language tag for the LMS and the page (BCP 47): `ur`, `zh-Hans`, `fil`. */
  tag: string;
  /** Its name for authors: "Urdu". */
  name: string;
  /** Right to left (Urdu, Persian, Pashto) or left to right. */
  direction: TextDirection;
  /**
   * The digits the player writes numbers in: a Unicode numbering system as browsers name it
   * (`latn`, `arab`, `arabext`, `deva`, `beng`, `mlym`, `taml`).
   */
  digits: string;
  /** The word in audio file names that means it: `URD`. */
  fileWord: string;
  /** The player's buttons and labels for it are the English or the Arabic ones. */
  labels: Language;
  /**
   * Stage AP (ADR 0054): a font Haoua ships for its text, such as Noto Nastaliq Urdu; without
   * one, its layout's course font. A font file of the author's (`fontFiles`) comes first.
   */
  font?: string;
}

/** A font file the author chose for a language's text (an asset), with the family it defines. */
export interface FontFile {
  /** The asset key of the font file. */
  asset: string;
  /** The family name its text is drawn in: `Haoua ur`. */
  family: string;
}

/** A language a package offers, as the player plays it. Only in published packages. */
export interface PackageLanguage {
  /** The key its values sit under: `en`, `ar`, `ur`. */
  id: string;
  /** Its language tag: `ur`, or a dialect's, `ar-AE`. */
  tag: string;
  /** Its name for learners, in itself: "اردو". */
  name: string;
  /** The layout it is played in: Arabic for right to left, else English. */
  slot: Language;
  direction: TextDirection;
  digits: string;
  labels: Language;
  /**
   * The font family its text is drawn in. Stage AP: letters it lacks (Latin, digits,
   * punctuation) come from its layout's course font, which the player puts after it.
   */
  font: string;
}

/** The numbering systems the course settings offer, by what learners see. */
export const DIGIT_SYSTEMS = [
  'latn',
  'arab',
  'arabext',
  'deva',
  'beng',
  'guru',
  'gujr',
  'taml',
  'telu',
  'knda',
  'mlym',
  'sinh',
  'thai',
  'mymr',
  'khmr',
  'laoo',
  'tibt',
  'ethi',
  'hanidec',
] as const;

/** A language code as authors type it (BCP 47): `ur`, `fil`, `zh-Hans`, `pt-BR`. */
export const LANGUAGE_TAG = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/i;

/** The id an added language's values sit under, from its tag: `zh-Hans` → `zh-hans`. */
export function languageIdOf(tag: string): string {
  return tag.trim().toLowerCase();
}

/** The course's added languages, in order. */
export function addedLanguages(course: {
  settings: { addedLanguages?: AddedLanguage[] };
}): AddedLanguage[] {
  return course.settings.addedLanguages ?? [];
}

/** The layout a direction plays in. */
export function slotFor(direction: TextDirection): Language {
  return direction === 'rtl' ? 'ar' : 'en';
}

// Stage AP: captions are a list too, counted by their length, not read as rich text.
const isEmptyText = (value: unknown) => isEmptyValue(value);

/**
 * The course as the player plays it in `id`, one of `packageLanguages`: the language's own
 * values in the place of the layout it uses, never another language's words. Positions stay the
 * layout's; a picture or video uses the language's own version, else the shared one, else the
 * layout's; a text size of its own replaces the shared one. English and Arabic, and a package
 * without `packageLanguages`, come back as they are.
 */
export function languageView(course: Course, id: string): Course {
  const languages = course.settings.packageLanguages;
  const language = languages?.find((each) => each.id === id);
  if (!languages || !language || (LANGUAGES as readonly string[]).includes(id)) return course;
  const slot = language.slot;
  const ids = new Set<string>([...LANGUAGES, ...languages.map((each) => each.id)]);
  const isPerLanguage = (record: Record<string, unknown>) => {
    const keys = Object.keys(record);
    return keys.length > 0 && keys.every((key) => ids.has(key) || key === 'base');
  };
  const out = JSON.parse(JSON.stringify(course)) as Course;
  // A button that chooses a language names it for learners (ADR 0057): without words of its own
  // here, it shows that language's, "English" or "العربية" in every language.
  for (const slide of out.slides) {
    const buttons = languageButtons(slide);
    for (const layer of [slide.base, ...slide.layers]) {
      for (const object of layer.objects) {
        const chosen = buttons.get(object.id);
        if (chosen === undefined || !('content' in object)) continue;
        const content = object.content as Record<string, unknown>;
        if (isEmptyText(content[id]) && !isEmptyText(content[chosen])) {
          content[id] = content[chosen];
        }
      }
    }
  }

  const walk = (value: unknown, key: string): void => {
    if (Array.isArray(value)) {
      for (const item of value) walk(item, '');
      return;
    }
    if (!value || typeof value !== 'object') return;
    const record = value as Record<string, unknown>;
    // A text size of its own, where its script needs one.
    if (typeof record.size === 'number' && record.sizes && typeof record.sizes === 'object') {
      const own = (record.sizes as Record<string, unknown>)[id];
      if (typeof own === 'number') record.size = own;
      delete record.sizes;
    }
    if (key === 'geometry') return;
    if (key === 'audio' && Array.isArray(value)) return;
    if (isPerLanguage(record)) {
      if ('base' in record) {
        // A picture's or video's versions: its own, else the shared one, else the layout's.
        const own = record[id];
        if (typeof own === 'string' && own) record[slot] = own;
        else if (typeof record.base === 'string' && record.base) delete record[slot];
      } else if (key === 'textDirection') {
        if (id in record) record[slot] = record[id];
        else delete record[slot];
      } else if (key === 'url') {
        if (typeof record[id] === 'string' && record[id]) record[slot] = record[id];
      } else {
        const own = record[id];
        const current = record[slot];
        record[slot] = !isEmptyText(own) ? own : Array.isArray(current) ? [] : '';
      }
      for (const other of Object.keys(record)) {
        if (other !== 'base' && !(LANGUAGES as readonly string[]).includes(other)) {
          delete record[other];
        }
      }
      return;
    }
    for (const [name, child] of Object.entries(record)) {
      // Text shown in every language keeps each language's lines (ADR 0059).
      if (name === 'content' && record.everyLanguage === true) continue;
      walk(child, name);
    }
  };

  for (const slide of out.slides) {
    for (const layer of [slide.base, ...slide.layers]) {
      if (!layer.audio) continue;
      // Its own recordings only, in the layout's place; never another language's.
      layer.audio = layer.audio.flatMap((clip) =>
        clip.language === id ? [{ ...clip, language: slot }] : clip.language === slot ? [] : [clip],
      );
    }
  }
  const { settings, assets, tracking, ...rest } = out;
  for (const [name, child] of Object.entries(rest)) walk(child, name);
  if (settings.logo) walk({ logo: settings.logo }, '');
  // A slide whose title is shown in every language (ADR 0059) is named, in a language without a
  // slide title of its own, by its line there.
  for (const slide of out.slides) {
    if (slide.title[slot]?.trim()) continue;
    const line = everyLanguageObjects(slide)
      .map((object) => (object.content as Record<string, RichText | undefined>)[id])
      .find((words) => !isEmptyText(words));
    if (line) slide.title[slot] = plainText(line).trim();
  }

  out.settings = {
    ...settings,
    textDirection: { ...settings.textDirection, [slot]: language.direction },
    // Its own font, then its layout's course font for letters the first lacks (stage AP).
    fonts: { ...settings.fonts, [slot]: languageFonts(course)[id] ?? settings.fonts[slot] },
    layoutFonts: settings.layoutFonts ?? settings.fonts,
    labels: { ...settings.labels, [slot]: settings.labels[language.labels] ?? {} },
    labelLanguage: { ...settings.labelLanguage, [slot]: language.labels },
    digits: { ...settings.digits, [slot]: language.digits },
    languageTags: { ...settings.languageTags, [slot]: language.tag },
  };
  out.assets = assets;
  if (tracking) out.tracking = tracking;
  return out;
}

/** The language of the labels a layout's player shows: its own, or the one the view chose. */
export function labelLanguage(
  course: { settings: { labelLanguage?: Partial<Record<Language, Language>> } },
  slot: Language,
): Language {
  return course.settings.labelLanguage?.[slot] ?? slot;
}

/**
 * The languages of the player's labels and messages in a package (user, 23 Dec 2026, ADR 0058):
 * English, Arabic or both, as the languages it offers use them, in their order. An English-only
 * copy has English; an Urdu package with Arabic labels, Arabic. While authoring, those of the
 * course's languages and its added ones.
 */
export function labelLanguages(course: Course): Language[] {
  const used = course.settings.packageLanguages?.map((each) => each.labels) ?? [
    ...courseLanguages(course),
    ...addedLanguages(course).map((each) => each.labels),
  ];
  return [...new Set(used)];
}

/** A slide whose buttons choose the learner's language (ADR 0014). */
export function isLanguageChoiceSlide(slide: Slide): boolean {
  return slide.base.triggers.some((trigger) =>
    trigger.actions.some((action) => action.type === 'changeLanguage'),
  );
}

/**
 * The fonts each language's text is drawn in, by language id, as a CSS family list: its own
 * font, then its layout's course font for the letters the first lacks (stage AP, ADR 0054).
 * English and Arabic, every language a package offers, and in a course being authored its added
 * languages and dialects. Right in a language's view too: it reads the layouts' fonts as
 * published (`layoutFonts`), not the view's.
 */
export function languageFonts(course: Course): Record<string, string> {
  const { settings } = course;
  const layouts = settings.layoutFonts ?? settings.fonts;
  const stack = (font: string, slot: Language) =>
    font === layouts[slot] ? font : `${font}, ${layouts[slot]}`;
  const fonts: Record<string, string> = { en: layouts.en, ar: layouts.ar };
  for (const language of addedLanguages(course)) {
    const slot = slotFor(language.direction);
    fonts[language.id] = stack(
      settings.fontFiles?.[language.id]?.family ?? language.font ?? layouts[slot],
      slot,
    );
  }
  for (const language of settings.packageLanguages ?? []) {
    fonts[language.id] = stack(language.font, language.slot);
  }
  for (const variant of courseVariants(course)) {
    const parent = fonts[variant.parent];
    if (parent && !fonts[variant.id]) fonts[variant.id] = parent;
  }
  return fonts;
}

/** The language tag text in language `id` is marked with: `ur`, `ar-AE`, `en`. */
function tagOf(course: Course, id: string): string {
  const offered = course.settings.packageLanguages?.find((each) => each.id === id);
  if (offered) return offered.tag;
  const variant = courseVariants(course).find((each) => each.id === id);
  if (variant) return variant.tag;
  const added = addedLanguages(course).find((each) => each.id === id);
  if (added) return added.tag;
  // In a language's view, the layout's tag is the viewed language's, not English's or Arabic's.
  return isBaseLanguage(id) && !course.settings.layoutFonts
    ? (course.settings.languageTags?.[id] ?? id)
    : id;
}

/** How a button that chooses a language draws its name: that language's tag and fonts. */
export interface LanguageButtonFont {
  tag: string;
  font: string;
}

/** The objects on a slide that choose a language when clicked, with the language each chooses. */
export function languageButtons(slide: Slide): Map<string, string> {
  const buttons = new Map<string, string>();
  for (const layer of [slide.base, ...slide.layers]) {
    for (const trigger of layer.triggers) {
      if (trigger.event.type !== 'click' || trigger.event.target.kind !== 'object') continue;
      const action = trigger.actions.find((each) => each.type === 'changeLanguage');
      if (action?.type === 'changeLanguage') {
        buttons.set(trigger.event.target.objectId, action.language);
      }
    }
  }
  return buttons;
}

/**
 * The buttons on a slide that choose a language, those of a language choice slide, each with
 * that language's tag and fonts (user, 23 Dec 2026): a language's name on its button is drawn
 * in its own font, اردو in Nastaliq and العربية in the Arabic course font, whichever language
 * the course is shown in.
 */
export function languageButtonFonts(course: Course, slide: Slide): Map<string, LanguageButtonFont> {
  const fonts = languageFonts(course);
  const buttons = new Map<string, LanguageButtonFont>();
  for (const [objectId, language] of languageButtons(slide)) {
    const font = fonts[language] ?? fonts[languageOf(course, language)];
    if (font)
      buttons.set(objectId, { tag: tagOf(course, language), font: textFonts(course, font) });
  }
  return buttons;
}

/**
 * The fonts text is drawn in (user, 23 Dec 2026, ADR 0056): `font`, the fonts of the language
 * it is shown in (its own, then its layout's course font), then every other language the
 * package offers, so a letter the first lack comes from a font the package carries: an Arabic
 * word in English text from the Arabic course font, a title written in each language ("Choose
 * your language", "اختر لغتك") each line in its own language's font. A package carries the
 * fonts of the languages it offers and no others, so in an English-only one an Arabic word has
 * no such font, and the letters check says so. Last, the course fonts of the package's label
 * languages (ADR 0058), which it carries for its labels: the Arabic course font in a Hindi
 * package with Arabic labels.
 */
export function textFonts(course: Course, font: string): string {
  const fonts = languageFonts(course);
  const layouts = course.settings.layoutFonts ?? course.settings.fonts;
  const offered = offeredIds(course);
  const families: string[] = [];
  for (const list of [
    font,
    ...offered.map((language) => fonts[language] ?? ''),
    ...labelLanguages(course).map((language) => layouts[language]),
  ]) {
    for (const family of list.split(',')) {
      const name = family.trim();
      if (name && !families.includes(name)) families.push(name);
    }
  }
  return families.join(', ');
}

/**
 * The languages a package offers, by id, in its order; while authoring, the course's languages
 * and then its added ones.
 */
function offeredIds(course: Course): string[] {
  return (
    course.settings.packageLanguages?.map((each) => each.id) ?? [
      ...courseLanguages(course),
      ...addedLanguages(course).map((each) => each.id),
    ]
  );
}

type EveryLanguageObject = Extract<Slide['base']['objects'][number], { content: unknown }> & {
  everyLanguage: true;
};

/** The objects on a slide whose text is shown in every language (ADR 0059). */
function everyLanguageObjects(slide: Slide): EveryLanguageObject[] {
  return [slide.base, ...slide.layers].flatMap((layer) =>
    layer.objects.filter(
      (object): object is EveryLanguageObject =>
        'content' in object && 'everyLanguage' in object && object.everyLanguage === true,
    ),
  );
}

/** Whether a slide has text shown in every language: a language choice slide's title. */
export function hasEveryLanguageText(slide: Slide): boolean {
  return everyLanguageObjects(slide).length > 0;
}

/** One language's lines of a text shown in every language (ADR 0059). */
export interface LanguageLine {
  id: string;
  /** Its language tag: `ur`, or a dialect's, `ar-AE`. */
  tag: string;
  dir: TextDirection;
  /** Its fonts, then the package's others. */
  font: string;
  content: RichText;
}

/**
 * The text on a slide shown in every language (user, 23 Dec 2026, ADR 0059), by object id: the
 * lines of each language the package offers, English and Arabic first, then the others in the
 * package's order, each with its tag, direction and fonts. The same whichever language is shown
 * (the editor's view of a language lists that one first), a language without words there left out until it
 * has some, and only the package's languages, so a client copy shows only its own.
 */
export function languageLines(course: Course, slide: Slide): Map<string, LanguageLine[]> {
  const lines = new Map<string, LanguageLine[]>();
  const objects = everyLanguageObjects(slide);
  if (!objects.length) return lines;
  const fonts = languageFonts(course);
  const offered = course.settings.packageLanguages;
  const added = addedLanguages(course);
  const direction = (id: string): TextDirection =>
    offered?.find((each) => each.id === id)?.direction ??
    added.find((each) => each.id === id)?.direction ??
    (id === 'ar' ? 'rtl' : 'ltr');
  const ids = offeredIds(course);
  const ordered = [
    ...LANGUAGES.filter((language) => ids.includes(language)),
    ...ids.filter((id) => !isBaseLanguage(id)),
  ];
  for (const object of objects) {
    const content = object.content as Record<string, RichText | undefined>;
    lines.set(
      object.id,
      ordered.flatMap((id) => {
        const words = content[id];
        if (!words || isEmptyText(words)) return [];
        const font = fonts[id] ?? fonts[languageOf(course, id)] ?? '';
        return [
          {
            id,
            tag: tagOf(course, id),
            dir: direction(id),
            font: textFonts(course, font),
            content: words,
          },
        ];
      }),
    );
  }
  return lines;
}

/** The line height of text, as the player's stylesheet sets it. */
export const TEXT_LINE_HEIGHT = 1.4;

/**
 * Stage AP (ADR 0054): scripts whose letters reach far above and below the line need more room
 * than text's 1.4. Nastaliq's words cascade up to 2.43 em of ink (measured on typical Urdu), and
 * Myanmar's stacked marks to 1.48 em, so their lines would touch. By the first family in `font`.
 */
const LINE_HEIGHTS: Readonly<Record<string, number>> = {
  'Noto Nastaliq Urdu': 2.4,
  'Noto Sans Myanmar': 1.6,
};

/** The line height text in `font` needs, or undefined where the usual one does. */
export function lineHeightFor(font: string): number | undefined {
  return LINE_HEIGHTS[font.split(',')[0]?.trim() ?? ''];
}
