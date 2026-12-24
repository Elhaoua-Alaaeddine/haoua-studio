import {
  type BoxStyle,
  type ButtonObject,
  type Choice,
  type ChoiceListObject,
  type CourseObject,
  type ImageObject,
  type LanguageButtonFont,
  type LanguageLine,
  lineHeightFor,
  type PlayerLabel,
  type Question,
  resolveGeometry,
  resolveMedia,
  rightChoiceIds,
  type ShapeObject,
  TEXT_LINE_HEIGHT,
  type TextDirection,
  type TextObject,
  type VideoObject,
} from '@haoua/course-format';
import { icon } from '../chrome/icons';
import { renderKind } from './kinds';
import { renderRichText, type TextContext } from './rich-text';
import { renderTable } from './table';
import { glyphSvg, renderIcon, renderIllustration } from './vector';

export interface RenderContext extends TextContext {
  /** URL of an asset file, from its content-addressed key. */
  assetUrl(key: string): string;
  /** The course's text direction for the current language. */
  textDirection: TextDirection;
  /** The course font for the current language. */
  font: string;
  /** Objects some trigger reacts to when clicked; they become keyboard-operable. */
  clickable?: ReadonlySet<string>;
  /**
   * The buttons that choose a language (`languageButtonFonts`): each draws its words, the
   * language's name, in that language's fonts and under its tag (user, 23 Dec 2026).
   */
  languageButtons?: ReadonlyMap<string, LanguageButtonFont>;
  /**
   * The text shown in every language (`languageLines`, ADR 0059): each language's lines, one
   * under another, in its own fonts and under its tag, whichever language is shown.
   */
  languageLines?: ReadonlyMap<string, readonly LanguageLine[]>;
  /** The slide's question, for its choice list. */
  choices?: {
    question: Question;
    /** The choices picked: one, or several for multiple response (stage V). */
    selectedIds: readonly string[];
    /** Submitted: the answer can't change until a retry. */
    locked: boolean;
    select(choiceId: string): void;
    /** Words read out with the ✓ or ✗ mark on the submitted answer, in the current language. */
    resultLabels: { correct: string; incorrect: string };
    /** A shuffled question's choice IDs in the order to show them. */
    order?: readonly string[];
    /**
     * The editor's stage only: what to show for a choice with no text in the language shown,
     * instead of falling back to English, so the gap is visible.
     */
    emptyText?: (index: number) => string;
    /** Phase 5, the new kinds: what the learner has placed or typed, and how to change it. */
    placed?: Readonly<Record<string, string>>;
    typed?: string;
    place?(itemId: string, targetId: string | null): void;
    arrange?(order: string[]): void;
    type?(text: string): void;
    announce?(text: string): void;
    label?(key: PlayerLabel, values?: Record<string, string>): string;
  };
}

const VERTICAL_ALIGN: Record<BoxStyle['verticalAlign'], string> = {
  top: 'flex-start',
  middle: 'center',
  bottom: 'flex-end',
};

/**
 * One stage object. Position and size are inline stage coordinates (physical left/top):
 * the per-language geometry already places objects for Arabic, so they must not flip again.
 */
export function renderObject(object: CourseObject, context: RenderContext): HTMLElement {
  const element = createElement(object, context);
  element.classList.add('haoua-object', `haoua-${object.type}`);
  element.dataset.objectId = object.id;
  const rect = resolveGeometry(object.geometry, context.language);
  element.style.left = `${rect.x}px`;
  element.style.top = `${rect.y}px`;
  element.style.width = `${rect.width}px`;
  element.style.height = `${rect.height}px`;
  if (rect.rotation) element.style.transform = `rotate(${rect.rotation}deg)`;
  // A group is never hidden from screen readers: its members are inside it.
  if (object.decorative && object.type !== 'group') element.setAttribute('aria-hidden', 'true');
  if (object.hiddenAtStart) element.hidden = true;
  if (context.clickable?.has(object.id)) {
    element.classList.add('haoua-clickable');
    if (element.tagName !== 'BUTTON') {
      // Clickable shapes, text and images act as buttons for keyboard and screen readers.
      element.tabIndex = 0;
      element.setAttribute('role', 'button');
      element.removeAttribute('aria-hidden');
      const label = object.altText[context.language];
      if (label) element.setAttribute('aria-label', label);
    }
  }
  return element;
}

function createElement(object: CourseObject, context: RenderContext): HTMLElement {
  switch (object.type) {
    case 'group':
      // No look of its own: its members are moved inside it (Phase 5).
      return document.createElement('div');
    case 'table':
      return renderTable(object, context, setFont);
    case 'text': {
      const box = document.createElement('div');
      applyBox(box, object.style);
      box.append(textContent(object, context));
      return box;
    }
    case 'shape': {
      const box = document.createElement('div');
      applyBox(box, object.style);
      if (object.shape === 'ellipse') box.style.borderRadius = '50%';
      box.append(textContent(object, context));
      return box;
    }
    case 'button': {
      const button = document.createElement('button');
      button.type = 'button';
      applyBox(button, object.style);
      button.append(textContent(object, context));
      const label = object.altText[context.language];
      if (label) button.setAttribute('aria-label', label);
      return button;
    }
    case 'image':
      return image(object, context);
    case 'video':
      return video(object, context);
    case 'hotspot': {
      const hotspot = document.createElement('button');
      hotspot.type = 'button';
      hotspot.setAttribute('aria-label', object.altText[context.language]);
      if (object.shape === 'ellipse') hotspot.style.borderRadius = '50%';
      return hotspot;
    }
    case 'choiceList':
      return choiceList(object, context);
    case 'panel': {
      // A scroll container (stage S): the wheel, touch, keys and screen readers scroll it,
      // and its scroll bar sits at the reading side's end, on the left in Arabic.
      const panel = document.createElement('div');
      applyBox(panel, object.style);
      panel.style.padding = '0';
      panel.dir = context.textDirection;
      panel.tabIndex = 0;
      panel.setAttribute('role', 'region');
      const label = object.altText[context.language];
      if (label) panel.setAttribute('aria-label', label);
      return panel;
    }
    case 'icon':
    case 'illustration': {
      const drawing = object.type === 'icon' ? renderIcon(object) : renderIllustration(object);
      // A picture to screen readers, named by its alt text; renderObject hides decorative ones.
      drawing.setAttribute('role', 'img');
      const label = object.altText[context.language];
      if (label) drawing.setAttribute('aria-label', label);
      return drawing;
    }
  }
}

function applyBox(element: HTMLElement, style: BoxStyle): void {
  element.style.backgroundColor = style.fill ?? 'transparent';
  element.style.border =
    style.stroke && style.strokeWidth > 0 ? `${style.strokeWidth}px solid ${style.stroke}` : 'none';
  element.style.borderRadius = `${style.cornerRadius}px`;
  element.style.padding = `${style.padding}px`;
  element.style.opacity = String(style.opacity);
  element.style.justifyContent = VERTICAL_ALIGN[style.verticalAlign];
}

function textContent(object: TextObject | ShapeObject | ButtonObject, context: RenderContext) {
  const container = document.createElement('div');
  container.className = 'haoua-text-content';
  const language = context.languageButtons?.get(object.id);
  container.lang = language?.tag ?? context.language;
  container.dir = object.textDirection[context.language] ?? context.textDirection;
  setFont(container, language?.font ?? context.font);
  container.style.fontSize = `${object.style.text.size}px`;
  container.style.color = object.style.text.color;
  // Links work in text boxes and shapes the learner doesn't click; in a button, or text with
  // a click trigger, they would sit inside something clickable, so they show as plain text.
  const linksWork = object.type !== 'button' && !context.clickable?.has(object.id);
  const { newWindowLabel, ...withoutLinks } = context;
  const lines = context.languageLines?.get(object.id);
  if (lines) {
    // Each language's own lines (ADR 0059), the same in every language shown.
    for (const line of lines) {
      const part = document.createElement('div');
      part.className = 'haoua-language-line';
      part.lang = line.tag;
      part.dir = line.dir;
      setFont(part, line.font);
      // Its own line height, never a taller one the box has for the shown language's script.
      part.style.lineHeight = String(lineHeightFor(line.font) ?? TEXT_LINE_HEIGHT);
      const own = { fallbackFonts: fontStack(line.font) };
      part.append(
        renderRichText(line.content, { ...(linksWork ? context : withoutLinks), ...own }),
      );
      container.append(part);
    }
    return container;
  }
  // A text's own font falls back to the box's fonts (stage AQ).
  const around = { fallbackFonts: fontStack(language?.font ?? context.font) };
  container.append(
    renderRichText(object.content[context.language], {
      ...(linksWork ? context : withoutLinks),
      ...around,
    }),
  );
  return container;
}

/**
 * The answer choices as native radio buttons (checkboxes for multiple response) in a fieldset: arrow keys, screen readers and
 * right-to-left layout all work without extra code. The legend carries the question.
 */
function choiceList(object: ChoiceListObject, context: RenderContext): HTMLElement {
  const list = document.createElement('fieldset');
  applyBox(list, object.style);
  const choices = context.choices;
  if (!choices) return list;
  const legend = document.createElement('legend');
  legend.className = 'haoua-visually-hidden';
  legend.textContent = choices.question.prompt[context.language] || choices.question.prompt.en;
  const items = document.createElement('div');
  items.className = 'haoua-choices';
  items.lang = context.language;
  items.dir = context.textDirection;
  setFont(items, context.font);
  items.style.fontSize = `${object.style.text.size}px`;
  items.style.color = object.style.text.color;
  // Phase 5: the new kinds draw their own answer area.
  const drawn = renderKind(items, {
    question: choices.question,
    language: context.language,
    dir: context.textDirection,
    locked: choices.locked,
    ...(choices.order ? { order: choices.order } : {}),
    placed: choices.placed ?? {},
    typed: choices.typed ?? '',
    place: choices.place ?? (() => {}),
    arrange: choices.arrange ?? (() => {}),
    type: choices.type ?? (() => {}),
    announce: choices.announce ?? (() => {}),
    label: choices.label ?? ((key) => key),
    ...(choices.emptyText ? { emptyText: choices.emptyText } : {}),
    picture: (choice) => choicePicture(choice, context, object.style.text.color),
  });
  if (drawn) {
    list.append(legend, items);
    return list;
  }
  const authored = choices.question.choices;
  const right = rightChoiceIds(choices.question);
  const byId = new Map(authored.map((choice) => [choice.id, choice]));
  const shuffled = choices.order?.flatMap((id) => byId.get(id) ?? []) ?? [];
  const shown = shuffled.length === authored.length ? shuffled : authored;
  for (const choice of shown) {
    const label = document.createElement('label');
    label.className = 'haoua-choice';
    const input = document.createElement('input');
    input.type = choices.question.type === 'multipleResponse' ? 'checkbox' : 'radio';
    input.name = `haoua-${object.id}`;
    input.value = choice.id;
    input.checked = choices.selectedIds.includes(choice.id);
    input.disabled = choices.locked;
    input.addEventListener('change', () => choices.select(choice.id));
    const text = document.createElement('span');
    text.textContent = choice.text[context.language] || (choices.emptyText ? '' : choice.text.en);
    if (!text.textContent && choices.emptyText) {
      text.textContent = choices.emptyText(authored.indexOf(choice));
      text.className = 'haoua-choice-placeholder';
    }
    label.append(input, text);
    // Always there, hidden: shown after Submit when the question says so, and in review.
    label.append(resultMark(right.includes(choice.id), choices));
    items.append(label);
  }
  list.append(legend, items);
  return list;
}

/**
 * The ✓ or ✗ shown on the submitted answer (decision 28): an icon and a colour, never colour
 * alone, and words for screen readers. Hidden until syncChoices shows it on the chosen choice.
 */
function resultMark(correct: boolean, choices: NonNullable<RenderContext['choices']>): HTMLElement {
  const mark = document.createElement('span');
  mark.className = 'haoua-choice-mark';
  mark.dataset.result = correct ? 'correct' : 'incorrect';
  mark.hidden = true;
  const words = document.createElement('span');
  words.className = 'haoua-visually-hidden';
  words.textContent = correct ? choices.resultLabels.correct : choices.resultLabels.incorrect;
  mark.append(icon(correct ? 'check' : 'cross'), words);
  return mark;
}

/**
 * The CSS font list for a course font. Stage AP: `font` may name several families, comma
 * separated, such as an added language's font and then its layout's course font
 * (`Noto Sans Bengali, Raleway`), so letters the first lacks, Latin, digits or punctuation, come
 * from the course font rather than the system's.
 */
export function fontStack(font: string): string {
  const families = font
    .split(',')
    .map((family) => family.trim())
    .filter(Boolean)
    .map((family) => `"${family}"`);
  return [...families, '"Segoe UI"', 'Tahoma', 'sans-serif'].join(', ');
}

export { lineHeightFor };

/** Sets an element's font, and the line height that font needs where it needs more. */
export function setFont(element: HTMLElement, font: string): void {
  element.style.fontFamily = fontStack(font);
  const height = lineHeightFor(font);
  if (height !== undefined) element.style.lineHeight = String(height);
}

/**
 * A video (stage Y, ADR 0030): the browser's own element without its controls. The bar's
 * play/pause, seekbar, volume and CC work it, and the player shows its captions in the caption
 * strip, so it has no caption track of its own.
 */
function video(object: VideoObject, context: RenderContext): HTMLElement {
  const element = document.createElement('video');
  element.playsInline = true;
  element.preload = 'metadata';
  element.muted = object.muted;
  element.disablePictureInPicture = true;
  element.style.objectFit = object.fit;
  element.style.backgroundColor = '#000000';
  const key = resolveMedia(object.media, context.language);
  if (key) element.src = context.assetUrl(key);
  const poster = resolveMedia(object.poster, context.language);
  if (poster) element.setAttribute('poster', context.assetUrl(poster));
  const label = object.altText[context.language];
  if (label) element.setAttribute('aria-label', label);
  return element;
}

function image(object: ImageObject, context: RenderContext): HTMLElement {
  const frame = document.createElement('div');
  const key = resolveMedia(object.media, context.language);
  if (!key) return frame;
  const img = document.createElement('img');
  img.src = context.assetUrl(key);
  img.alt = object.decorative ? '' : object.altText[context.language];
  img.draggable = false;
  if (object.crop) {
    // Scale the picture so the cropped part fills the frame.
    const { x, y, width, height } = object.crop;
    img.style.position = 'absolute';
    img.style.width = `${100 / width}%`;
    img.style.height = `${100 / height}%`;
    img.style.left = `${(-x / width) * 100}%`;
    img.style.top = `${(-y / height) * 100}%`;
  } else {
    img.style.objectFit = object.fit;
  }
  frame.append(img);
  return frame;
}

/** 30 Nov: a drag and drop item's or place's icon (in the text's colour) or picture. */
function choicePicture(choice: Choice, context: RenderContext, colour: string): HTMLElement | null {
  const picture = choice.picture;
  if (!picture) return null;
  if (picture.kind === 'icon') {
    const frame = document.createElement('span');
    frame.style.color = colour;
    frame.append(glyphSvg(picture.glyph));
    return frame;
  }
  const key = resolveMedia(picture.media, context.language);
  if (!key) return null;
  const image = document.createElement('img');
  image.alt = '';
  image.src = context.assetUrl(key);
  return image;
}
