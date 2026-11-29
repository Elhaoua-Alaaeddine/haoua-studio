import { type CourseObject, resolveGeometry } from '@haoua/course-format';
import {
  AlignCenterHorizontalIcon,
  AlignCenterVerticalIcon,
  AlignEndHorizontalIcon,
  AlignEndVerticalIcon,
  AlignHorizontalDistributeCenterIcon,
  AlignStartHorizontalIcon,
  AlignStartVerticalIcon,
  AlignVerticalDistributeCenterIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { FieldGroup } from '../components/ui/fields';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import {
  type Alignment,
  alignBoxes,
  type Box,
  type Distribution,
  distributeBoxes,
} from '../stage/align';

/**
 * Align and distribute (Phase 5, ADR 0041) for the selected objects, in the language being
 * edited: "Start" is the left in English and the right in Arabic. One object aligns to the
 * slide; two or more to their own bounds. Distribute needs three.
 */
export function AlignFields({ selected }: { selected: readonly CourseObject[] }) {
  const { course, current, slideId, layerId, language, commit } = useEditor();
  if (!slideId || selected.length === 0) return null;
  const rightToLeft = current.settings.textDirection[language] === 'rtl';
  const boxes = (): Map<string, Box> =>
    new Map(selected.map((object) => [object.id, resolveGeometry(object.geometry, language)]));
  const apply = (moves: Map<string, { x?: number; y?: number }>) =>
    commit(() =>
      course.transact(() => {
        for (const [objectId, changed] of moves) {
          course.editGeometry({ slideId, layerId, objectId }, language, changed);
        }
      }),
    );
  const align = (how: Alignment) =>
    apply(alignBoxes(boxes(), how, current.settings.stage, rightToLeft));
  const distribute = (how: Distribution) => apply(distributeBoxes(boxes(), how));

  const button = (label: string, onClick: () => void, icon: ReactNode, disabled = false) => (
    <button
      key={label}
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex size-8 items-center justify-center rounded-md border outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-40 [&_svg]:size-4"
    >
      {icon}
    </button>
  );
  const few = selected.length < 3;
  return (
    <FieldGroup title={t(selected.length > 1 ? 'align.titleMany' : 'align.titleOne')}>
      <fieldset className="flex flex-wrap gap-1">
        <legend className="sr-only">{t('align.title')}</legend>
        {button(
          t('align.start'),
          () => align('start'),
          <AlignStartVerticalIcon aria-hidden="true" />,
        )}
        {button(
          t('align.center'),
          () => align('center'),
          <AlignCenterVerticalIcon aria-hidden="true" />,
        )}
        {button(t('align.end'), () => align('end'), <AlignEndVerticalIcon aria-hidden="true" />)}
        {button(
          t('align.top'),
          () => align('top'),
          <AlignStartHorizontalIcon aria-hidden="true" />,
        )}
        {button(
          t('align.middle'),
          () => align('middle'),
          <AlignCenterHorizontalIcon aria-hidden="true" />,
        )}
        {button(
          t('align.bottom'),
          () => align('bottom'),
          <AlignEndHorizontalIcon aria-hidden="true" />,
        )}
        {button(
          t('align.across'),
          () => distribute('across'),
          <AlignHorizontalDistributeCenterIcon aria-hidden="true" />,
          few,
        )}
        {button(
          t('align.down'),
          () => distribute('down'),
          <AlignVerticalDistributeCenterIcon aria-hidden="true" />,
          few,
        )}
      </fieldset>
      <p className="text-muted-foreground text-xs">
        {t(selected.length > 1 ? 'align.helpMany' : 'align.helpOne')}
      </p>
    </FieldGroup>
  );
}
