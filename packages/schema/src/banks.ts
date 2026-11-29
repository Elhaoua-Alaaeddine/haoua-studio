import type { QuestionBank, QuestionDraw } from '@haoua/course-format';
import * as Y from 'yjs';
import { readLocalized } from './localized';
import { orderedIds } from './order';
import { type CourseRoots, getEntity, type YEntity } from './roots';

// Question banks (Phase 5, ADR 0041): read from the document for the export.

/** The bank a slide entity is in, if that bank still exists. */
export function bankIdOf(roots: CourseRoots, slide: YEntity | undefined): string | null {
  const bankId = slide?.get('bankId');
  return typeof bankId === 'string' && roots.banks.has(bankId) ? bankId : null;
}

/** The course's own slides in order, then each bank's, bank by bank: the export's order. */
export function slideEntities(roots: CourseRoots): YEntity[] {
  const own = orderedIds(roots.slideOrder, roots.slides)
    .map((id) => roots.slides.get(id) as YEntity)
    .filter((slide) => !bankIdOf(roots, slide));
  const banked = orderedIds(roots.bankOrder, roots.banks).flatMap((bankId) => {
    const order = roots.banks.get(bankId)?.get('slideOrder');
    const listed = order instanceof Y.Array ? (order.toArray() as string[]) : [];
    const inBank = (id: string) => bankIdOf(roots, roots.slides.get(id)) === bankId;
    const ids = [
      ...listed.filter((id, i) => listed.indexOf(id) === i && inBank(id)),
      ...[...roots.slides.keys()].filter((id) => inBank(id) && !listed.includes(id)).sort(),
    ];
    return ids.map((id) => roots.slides.get(id) as YEntity);
  });
  return [...own, ...banked];
}

export function readBanks(roots: CourseRoots): QuestionBank[] {
  return orderedIds(roots.bankOrder, roots.banks).map((id) => {
    const bank = roots.banks.get(id) as YEntity;
    return { id, title: readLocalized(getEntity(bank, 'title')) };
  });
}

/** A draw slide's draw, tidied: whole counts of at least 1, or null for all. */
export function readDraw(value: unknown): QuestionDraw | null {
  if (!value || typeof value !== 'object') return null;
  const draw = value as Partial<QuestionDraw>;
  const from = (Array.isArray(draw.from) ? draw.from : []).flatMap((part) =>
    part && typeof part.bankId === 'string'
      ? [
          {
            bankId: part.bankId,
            count:
              typeof part.count === 'number' && Number.isFinite(part.count)
                ? Math.max(1, Math.round(part.count))
                : null,
          },
        ]
      : [],
  );
  return { from, shuffle: draw.shuffle === true };
}

/** The bank ID to export for a slide, as a spread. */
export function bankField(roots: CourseRoots, slide: YEntity): { bankId?: string } {
  const bankId = bankIdOf(roots, slide);
  return bankId ? { bankId } : {};
}
