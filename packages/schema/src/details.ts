import {
  type Block,
  baseOf,
  type Course,
  type CourseObject,
  type Inline,
  LANGUAGES,
  type Language,
  type LocalizedText,
  type RichText,
} from '@haoua/course-format';
import * as Y from 'yjs';
import type { Migration } from './migrations';
import { orderedIds } from './order';
import { getEntity, getRoots, getString, type YEntity } from './roots';

/**
 * Company details (stage J2, ADR 0015): the client's name, policy names, the IT support email,
 * as a text per language. Read-only for learners and triggers, inserted into text like a
 * variable, and written in plain fields (the course title, slide titles, answers) as
 * `{ClientName}`. They resolve on export, so course.json and the player never see them.
 */
export interface Detail {
  id: string;
  /** `ClientName`: what `{ClientName}` refers to. */
  name: string;
  value: LocalizedText;
}

/** A placeholder as scripts and plain fields write it. */
export const PLACEHOLDER = /\{([A-Za-z][A-Za-z0-9_]{0,63})\}/g;

/** Names `{Name}` can use: a letter, then letters, digits or `_`, up to 64. */
export function isDetailName(name: string): boolean {
  return /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(name);
}

export function readDetails(doc: Y.Doc): Detail[] {
  const { details, detailOrder } = getRoots(doc);
  return orderedIds(detailOrder, details).flatMap((id) => {
    const detail = details.get(id);
    if (!(detail instanceof Y.Map)) return [];
    const value = getEntity(detail as YEntity, 'value');
    return [
      {
        id,
        name: getString(detail as YEntity, 'name'),
        value: {
          en: typeof value?.get('en') === 'string' ? (value.get('en') as string) : '',
          ar: typeof value?.get('ar') === 'string' ? (value.get('ar') as string) : '',
        },
      },
    ];
  });
}

const ARABIC = /[؀-ۿ]/;

/**
 * A detail's value as learners read it in `language`. In Arabic, a value with no Arabic
 * letters (an email, a name in Latin letters) is isolated left to right, so it stays one unit.
 * Empty stays as `{Name}`, which the pre-publish check refuses.
 */
export function detailText(detail: Detail, language: Language): string {
  const value = detail.value[language].trim();
  if (!value) return `{${detail.name}}`;
  return language === 'ar' && !ARABIC.test(value) ? `\u2066${value}\u2069` : value;
}

/**
 * `{Name}` in a link's address (Phase 5): the detail's value as it is, without the marks that
 * keep a Latin value in place inside Arabic text, which would break the address.
 */
export function resolveAddress(
  href: string,
  details: readonly Detail[],
  language: Language,
): string {
  return href.replace(PLACEHOLDER, (whole, name: string) => {
    const value = details.find((candidate) => candidate.name === name)?.value[language].trim();
    return value ? value : whole;
  });
}

/** `{Name}` in plain text, for each detail of that name. Unknown names stay as typed. */
export function resolvePlaceholders(
  text: string,
  details: readonly Detail[],
  language: Language,
): string {
  return text.replace(PLACEHOLDER, (whole, name: string) => {
    const detail = details.find((candidate) => candidate.name === name);
    return detail ? detailText(detail, language) : whole;
  });
}

function resolveInlines(
  inlines: readonly Inline[],
  details: readonly Detail[],
  language: Language,
): Inline[] {
  const out: Inline[] = [];
  for (const inline of inlines) {
    if (inline.type === 'variable') {
      const detail = details.find((candidate) => candidate.id === inline.variableId);
      out.push(detail ? { type: 'text', text: detailText(detail, language) } : inline);
    } else if (inline.type === 'text') {
      const link = inline.marks?.link;
      out.push({
        ...inline,
        text: resolvePlaceholders(inline.text, details, language),
        ...(link && inline.marks
          ? {
              marks: {
                ...inline.marks,
                link: { href: resolveAddress(link.href, details, language) },
              },
            }
          : {}),
      });
    } else {
      out.push(inline);
    }
  }
  return out;
}

export function resolveRich(
  rich: RichText,
  details: readonly Detail[],
  language: Language,
): RichText {
  return rich.map(
    (block): Block =>
      block.type === 'paragraph'
        ? { ...block, content: resolveInlines(block.content, details, language) }
        : { ...block, items: block.items.map((item) => resolveRich(item, details, language)) },
  );
}

/** Every language's text with the details written out; a dialect's in its language's (ADR 0053). */
function localized(text: LocalizedText, details: readonly Detail[]): LocalizedText {
  return Object.fromEntries(
    Object.entries(text).map(([language, value]) => [
      language,
      resolvePlaceholders(value, details, baseOf(language)),
    ]),
  ) as LocalizedText;
}

function localizedRich(
  content: Record<Language, RichText>,
  details: readonly Detail[],
): Record<Language, RichText> {
  return Object.fromEntries(
    Object.entries(content).map(([language, rich]) => [
      language,
      resolveRich(rich as RichText, details, baseOf(language)),
    ]),
  ) as Record<Language, RichText>;
}

/** The course with every company detail written out, as learners see it. */
export function resolveDetails(course: Course, details: readonly Detail[]): Course {
  if (details.length === 0) return course;
  const object = (item: CourseObject): CourseObject => {
    const resolved = { ...item, altText: localized(item.altText, details) } as CourseObject & {
      content?: Record<Language, RichText>;
    };
    if (resolved.content) {
      resolved.content = localizedRich(resolved.content, details);
    }
    // Phase 5: company details in table cells.
    if (resolved.type === 'table') {
      resolved.rows = resolved.rows.map((row) => ({
        ...row,
        cells: row.cells.map((cell) => ({
          ...cell,
          content: localizedRich(cell.content, details),
        })),
      }));
    }
    return resolved;
  };
  const labels = Object.fromEntries(
    LANGUAGES.map((language) => [
      language,
      Object.fromEntries(
        Object.entries(course.settings.labels[language] ?? {}).map(([key, text]) => [
          key,
          resolvePlaceholders(text, details, language),
        ]),
      ),
    ]),
  ) as Course['settings']['labels'];
  return {
    ...course,
    title: localized(course.title, details),
    settings: { ...course.settings, labels },
    slides: course.slides.map((slide) => ({
      ...slide,
      title: localized(slide.title, details),
      base: { ...slide.base, objects: slide.base.objects.map(object) },
      layers: slide.layers.map((layer) => ({ ...layer, objects: layer.objects.map(object) })),
      ...(slide.question
        ? {
            question: {
              ...slide.question,
              prompt: localized(slide.question.prompt, details),
              choices: slide.question.choices.map((choice) => ({
                ...choice,
                text: localized(choice.text, details),
              })),
            },
          }
        : {}),
    })),
  };
}

/**
 * `{Name}` typed in rich text (an imported script, a paste) becomes a reference to the
 * detail of that name, as if inserted from the menu (user, 26 Oct). Runs when a project opens
 * and when details are added; text keeps its formatting around the reference. Returns how
 * many were turned into references.
 */
export function convertPlaceholders(doc: Y.Doc, origin: unknown): number {
  const byName = new Map(readDetails(doc).map((detail) => [detail.name, detail.id]));
  if (byName.size === 0) return 0;
  let converted = 0;
  const visit = (parent: Y.XmlElement | Y.XmlFragment) => {
    for (let index = parent.length - 1; index >= 0; index--) {
      const child = parent.get(index);
      if (child instanceof Y.XmlElement) visit(child);
      else if (child instanceof Y.XmlText) converted += convertText(parent, index, child, byName);
    }
  };
  doc.transact(() => {
    for (const fragment of richFragments(doc)) visit(fragment);
  }, origin);
  return converted;
}

type DeltaOp = { insert: unknown; attributes?: Record<string, unknown> };

function convertText(
  parent: Y.XmlElement | Y.XmlFragment,
  index: number,
  text: Y.XmlText,
  byName: Map<string, string>,
): number {
  // y-prosemirror keeps only strings in text runs; inline nodes are elements beside them.
  const runs = () => text.toDelta() as DeltaOp[];
  const source = runs()
    .map((op) => (typeof op.insert === 'string' ? op.insert : ''))
    .join('');
  const matches = [...source.matchAll(PLACEHOLDER)].filter((match) => byName.has(match[1] ?? ''));
  // From the last match back: each cut leaves the earlier offsets as they were.
  for (const match of matches.reverse()) {
    const start = match.index ?? 0;
    const tail = sliceDelta(runs(), start + match[0].length);
    text.delete(start, text.length - start);
    const variable = new Y.XmlElement('variable');
    variable.setAttribute('variableId', byName.get(match[1] ?? '') as string);
    const nodes: Array<Y.XmlElement | Y.XmlText> = [variable];
    if (tail.length) {
      const rest = new Y.XmlText();
      rest.applyDelta(tail);
      nodes.push(rest);
    }
    parent.insert(index + 1, nodes);
  }
  return matches.length;
}

/** The delta from character `from` on. */
function sliceDelta(delta: readonly DeltaOp[], from: number): DeltaOp[] {
  const out: DeltaOp[] = [];
  let at = 0;
  for (const op of delta) {
    if (typeof op.insert !== 'string') continue;
    const end = at + op.insert.length;
    if (end > from) {
      const piece = op.insert.slice(Math.max(0, from - at));
      out.push(op.attributes ? { insert: piece, attributes: op.attributes } : { insert: piece });
    }
    at = end;
  }
  return out;
}

/** Every rich-text fragment: each object's content and each script segment, per language. */
function richFragments(doc: Y.Doc): Y.XmlFragment[] {
  const { slides, segments } = getRoots(doc);
  const out: Y.XmlFragment[] = [];
  const perLanguage = (map: YEntity | undefined) => {
    for (const language of LANGUAGES) {
      const fragment = map?.get(language);
      if (fragment instanceof Y.XmlFragment) out.push(fragment);
    }
  };
  for (const slide of slides.values()) {
    const layers = [getEntity(slide, 'base'), ...(getEntity(slide, 'layers')?.values() ?? [])];
    for (const layer of layers) {
      for (const object of getEntity(layer as YEntity, 'objects')?.values() ?? []) {
        perLanguage(getEntity(object as YEntity, 'content'));
      }
    }
  }
  for (const segment of segments.values()) perLanguage(getEntity(segment, 'text'));
  return out;
}

/**
 * Schema 4 (stage J2): company details in two new top-level types, client profiles in the
 * settings, logo slots on pictures and the player's accent colour role. Nothing older changes;
 * the version stops older apps from editing a course that has them.
 */
export const CLIENT_PROFILES_MIGRATION: Migration = {
  to: 4,
  description: 'Courses can have company details and a client profile',
  migrate() {},
};
