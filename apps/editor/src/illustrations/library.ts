import type { IllustrationObject, IllustrationPart } from '@haoua/course-format';
import type { StringKey } from '../i18n';
import ideaSvg from './placeholders/placeholder-idea.svg?raw';
import processSvg from './placeholders/placeholder-process.svg?raw';
import { parseIllustration } from './svg-drawing';

/**
 * The illustration library (stage M, ADR 0019). Until the designer delivers the first twelve
 * (docs/guides/illustration-spec.md), it holds only our own placeholders: simple stand-ins to
 * build and test with, marked as such everywhere and never offered as finished artwork.
 */
export interface LibraryIllustration {
  id: string;
  title: StringKey;
  placeholder: boolean;
  svg: string;
}

export const ILLUSTRATIONS: readonly LibraryIllustration[] = [
  {
    id: 'placeholder-idea',
    title: 'illustrations.placeholderIdea',
    placeholder: true,
    svg: ideaSvg,
  },
  {
    id: 'placeholder-process',
    title: 'illustrations.placeholderProcess',
    placeholder: true,
    svg: processSvg,
  },
];

/** A library illustration as a course keeps it: its drawing and parts. */
export function illustrationContent(entry: LibraryIllustration): {
  illustration: IllustrationObject['illustration'];
  parts: IllustrationPart[];
} {
  const { drawing, parts } = parseIllustration(entry.svg);
  return { illustration: { id: entry.id, placeholder: entry.placeholder, drawing }, parts };
}
