import {
  type Block,
  followableHref,
  type Inline,
  type Language,
  type Numerals,
  type RichText,
  type TextMarks,
  type VariableType,
  type VariableValue,
} from '@haoua/course-format';
import { formatVariable, numberingFor } from './format';

export interface TextContext {
  language: Language;
  numerals: Numerals;
  /** Added languages (ADR 0053): the digits of the language played in `language`'s place. */
  digits?: string;
  /** Added languages: the language of the player's words for it, English or Arabic. */
  labelLanguage?: Language;
  variable(id: string): { type: VariableType; value: VariableValue } | undefined;
  /**
   * Phase 5: words read out after a link, "(opens in a new window)" in the learner's language.
   * Without it (a button, or text the learner clicks), links show as plain text: a link inside
   * something clickable can't work.
   */
  newWindowLabel?: string;
  /** The editor's stage: links look like links but can't be followed. */
  linksInert?: boolean;
  /**
   * Stage AQ: the font stack of the text around, for letters a text's own font (`marks.font`)
   * lacks. Without it, the browser's sans-serif.
   */
  fallbackFonts?: string;
}

/**
 * Renders the rich-text AST as real DOM text, so shaping, bidi, selection, zoom and screen
 * readers work natively. Each variable is a <bdi> that `updateVariables` can refresh.
 */
export function renderRichText(rich: RichText, context: TextContext): DocumentFragment {
  const fragment = document.createDocumentFragment();
  for (const block of rich) fragment.append(renderBlock(block, context));
  return fragment;
}

function renderBlock(block: Block, context: TextContext): HTMLElement {
  if (block.type === 'paragraph') {
    const paragraph = document.createElement('p');
    paragraph.className = 'haoua-p';
    if (block.align) paragraph.style.textAlign = block.align;
    if (block.dir) paragraph.dir = block.dir;
    if (block.content.length === 0) paragraph.append(document.createElement('br'));
    // Neighbouring runs with the same link are one link.
    let open: { href: string; element: HTMLAnchorElement } | undefined;
    for (const inline of block.content) {
      const href = linkOf(inline, context);
      if (href === null) {
        open = undefined;
        paragraph.append(renderInline(inline, context));
        continue;
      }
      const current: { href: string; element: HTMLAnchorElement } =
        open && open.href === href
          ? open
          : { href, element: anchor(href, context.newWindowLabel ?? '', !!context.linksInert) };
      if (current !== open) paragraph.append(current.element);
      open = current;
      current.element.insertBefore(renderInline(inline, context), current.element.lastChild);
    }
    return paragraph;
  }
  const list = document.createElement(block.type === 'orderedList' ? 'ol' : 'ul');
  list.className = 'haoua-list';
  for (const item of block.items) {
    const listItem = document.createElement('li');
    for (const child of item) listItem.append(renderBlock(child, context));
    list.append(listItem);
  }
  return list;
}

/** Where a run's link goes, when it has one the player opens and links can work here. */
function linkOf(inline: Inline, context: TextContext): string | null {
  if (inline.type !== 'text' || !inline.marks?.link || context.newWindowLabel === undefined) {
    return null;
  }
  return followableHref(inline.marks.link.href);
}

/**
 * A link opens in a new window, never inside the LMS's frame, and says so to screen readers.
 * It keeps the text's own colour, underlined (WCAG 1.4.1: not by colour alone).
 */
function anchor(href: string, newWindowLabel: string, inert: boolean): HTMLAnchorElement {
  const element = document.createElement('a');
  element.className = 'haoua-link';
  if (!inert) {
    element.href = href;
    element.target = '_blank';
    element.rel = 'noopener noreferrer';
    // WebKit leaves links out of Tab by default (Safari's setting) but not buttons: this keeps
    // a link reachable with Tab like every other control in the course.
    element.tabIndex = 0;
  }
  const words = document.createElement('span');
  words.className = 'haoua-visually-hidden';
  words.textContent = ` ${newWindowLabel}`;
  element.append(words);
  return element;
}

function renderInline(inline: Inline, context: TextContext): Node {
  switch (inline.type) {
    case 'lineBreak':
      return document.createElement('br');
    case 'variable': {
      const isolate = document.createElement('bdi');
      isolate.className = 'haoua-var';
      isolate.dataset.variableId = inline.variableId;
      if (inline.format) isolate.dataset.format = inline.format;
      if (context.variable(inline.variableId)?.type === 'number') {
        // Numbers get a fixed direction instead of auto, because browsers' Intl data adds
        // different invisible marks: Arabic-Indic digits read ٨٠٪ (sign at the reading end),
        // Western digits read 80% in both languages.
        isolate.dir = numberingFor(context.language, context.numerals) === 'arab' ? 'rtl' : 'ltr';
      }
      isolate.textContent = variableText(isolate, context);
      return isolate;
    }
    case 'text':
      return inline.marks
        ? styledRun(inline.text, inline.marks, context.fallbackFonts)
        : textWithTokens(inline.text);
  }
}

/**
 * Email addresses and web links, which phishing courses quote constantly. Trailing sentence
 * punctuation stays outside, with the surrounding text.
 */
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/.source;
const WEB_LINK = /(?:https?:\/\/|www\.)[^\s<>"«»]*[^\s<>"«».,;:!?)\]}]/.source;
const LINK_LIKE = new RegExp(`${EMAIL}|${WEB_LINK}`, 'g');

/**
 * Plain text, with each email address or link kept as one left-to-right unit: it moves to
 * the next line whole instead of breaking at a hyphen, and stays readable inside Arabic.
 */
function textWithTokens(text: string): Node {
  const fragment = document.createDocumentFragment();
  let last = 0;
  for (const match of text.matchAll(LINK_LIKE)) {
    const start = match.index ?? 0;
    if (start > last) fragment.append(text.slice(last, start));
    const token = document.createElement('span');
    token.className = 'haoua-token';
    token.dir = 'ltr';
    token.textContent = match[0];
    fragment.append(token);
    last = start + match[0].length;
  }
  if (last === 0) return document.createTextNode(text);
  if (last < text.length) fragment.append(text.slice(last));
  return fragment;
}

function styledRun(text: string, marks: TextMarks, fallback?: string): HTMLElement {
  const span = document.createElement('span');
  span.append(textWithTokens(text));
  if (marks.bold) span.style.fontWeight = '700';
  if (marks.italic) span.style.fontStyle = 'italic';
  if (marks.underline) span.style.textDecoration = 'underline';
  if (marks.color) span.style.color = marks.color;
  if (marks.size !== undefined) span.style.fontSize = `${marks.size}px`;
  if (marks.font) span.style.fontFamily = `"${marks.font}", ${fallback ?? 'sans-serif'}`;
  return span;
}

function variableText(isolate: HTMLElement, context: TextContext): string {
  const variable = context.variable(isolate.dataset.variableId ?? '');
  const format = isolate.dataset.format === 'percent' ? 'percent' : undefined;
  return formatVariable(
    variable?.value,
    variable?.type,
    format,
    context.language,
    context.numerals,
    {
      ...(context.digits ? { digits: context.digits } : {}),
      ...(context.labelLanguage ? { words: context.labelLanguage } : {}),
    },
  );
}

/** Refreshes every variable shown under `root` after a value changes. */
export function updateVariables(root: ParentNode, context: TextContext): void {
  for (const isolate of root.querySelectorAll<HTMLElement>('bdi.haoua-var')) {
    const text = variableText(isolate, context);
    if (isolate.textContent !== text) isolate.textContent = text;
  }
}
