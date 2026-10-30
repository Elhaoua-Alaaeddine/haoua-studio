import type { IconObject, IllustrationObject, Motion, MotionPreset } from '@haoua/course-format';
import {
  defaultMotion,
  ICON_MOTIONS,
  loopsByDefault,
  type ObjectAddress,
  PART_MOTIONS,
} from '@haoua/schema';
import { useId, useState } from 'react';
import { ColourRoleField } from '../components/ColourRoleField';
import { Button } from '../components/ui/button';
import { CheckboxField, FieldGroup, NumberField } from '../components/ui/fields';
import { NativeSelect } from '../components/ui/native-select';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { IconPicker } from '../icons/IconPicker';
import { glyphFor, iconTitle, loadGlyphs } from '../icons/icons';

/**
 * An icon's own properties (stage M, ADR 0019): which icon, outline or filled, its colour (a
 * colour role, so a client's colours reach it) and how it moves while it shows.
 */
export function IconFields({ object, address }: { object: IconObject; address: ObjectAddress }) {
  const { course, commit } = useEditor();
  const [picking, setPicking] = useState<'glyph' | 'swapTo' | null>(null);
  const weightId = useId();
  const setFields = (fields: Parameters<typeof course.setObjectFields>[1]) =>
    commit(() => course.setObjectFields(address, fields));

  const changeWeight = async (weight: IconObject['glyph']['weight']) => {
    const glyphs = await loadGlyphs(weight);
    const glyph = glyphFor(object.glyph.name, weight, glyphs);
    const swapTo = object.swapTo && glyphFor(object.swapTo.name, weight, glyphs);
    if (glyph) setFields({ glyph, ...(swapTo ? { swapTo } : {}) });
  };

  return (
    <>
      <FieldGroup title={t('props.typeIcon')}>
        <div className="flex items-center justify-between gap-2 text-sm">
          <span>{iconTitle(object.glyph.name)}</span>
          <Button size="sm" variant="outline" onClick={() => setPicking('glyph')}>
            {t('icons.change')}
          </Button>
        </div>
        <label htmlFor={weightId} className="grid gap-1 text-xs">
          <span className="text-muted-foreground">{t('icons.weight')}</span>
          <NativeSelect
            id={weightId}
            value={object.glyph.weight}
            onChange={(event) =>
              void changeWeight(event.target.value === 'fill' ? 'fill' : 'regular')
            }
          >
            <option value="regular">{t('icons.outline')}</option>
            <option value="fill">{t('icons.filled')}</option>
          </NativeSelect>
        </label>
        <ColourRoleField
          label={t('icons.colour')}
          value={course.storedColour(address) ?? object.colour}
          palette={course.palette()}
          onCommit={(colour) => colour && setFields({ colour })}
        />
      </FieldGroup>
      <FieldGroup title={t('motion.title')}>
        <MotionRow
          label={t('motion.title')}
          presets={ICON_MOTIONS}
          motion={object.motion}
          onChange={(motion) =>
            motion?.preset === 'swap' && !object.swapTo
              ? setPicking('swapTo')
              : setFields({ motion })
          }
        />
        {object.motion?.preset === 'swap' && (
          <div className="flex items-center justify-between gap-2 text-sm">
            <span>
              {t('motion.swapTo', {
                icon: object.swapTo ? iconTitle(object.swapTo.name) : t('props.none'),
              })}
            </span>
            <Button size="sm" variant="outline" onClick={() => setPicking('swapTo')}>
              {t('icons.change')}
            </Button>
          </div>
        )}
        <p className="text-muted-foreground text-xs">{t('motion.help')}</p>
      </FieldGroup>
      {picking && (
        <IconPicker
          title={t(picking === 'glyph' ? 'icons.changeTitle' : 'icons.swapTitle')}
          weight={object.glyph.weight}
          onPick={(glyph) => {
            setPicking(null);
            if (picking === 'glyph') setFields({ glyph });
            else
              setFields({
                swapTo: glyph,
                motion: object.motion?.preset === 'swap' ? object.motion : defaultMotion('swap'),
              });
          }}
          onClose={() => setPicking(null)}
        />
      )}
    </>
  );
}

/**
 * An illustration's parts (stage M): each named part can move on its own. A placeholder says
 * so: it is a stand-in, not finished artwork.
 */
export function IllustrationFields({
  object,
  address,
}: {
  object: IllustrationObject;
  address: ObjectAddress;
}) {
  const { course, commit } = useEditor();
  return (
    <FieldGroup title={t('motion.parts')}>
      {object.illustration.placeholder && (
        <p className="rounded-sm bg-amber-100 px-2 py-1 text-amber-900 text-xs">
          {t('illustrations.placeholderNote')}
        </p>
      )}
      {object.parts.length === 0 && (
        <p className="text-muted-foreground text-xs">{t('motion.noParts')}</p>
      )}
      {object.parts.map((part) => (
        <MotionRow
          key={part.name}
          label={t('motion.part', { part: part.name })}
          presets={PART_MOTIONS}
          motion={part.motion}
          onChange={(motion) => commit(() => course.setPartMotion(address, part.name, motion))}
        />
      ))}
      <p className="text-muted-foreground text-xs">{t('motion.help')}</p>
    </FieldGroup>
  );
}

function MotionRow({
  label,
  presets,
  motion,
  onChange,
}: {
  label: string;
  presets: readonly MotionPreset[];
  motion: Motion | null;
  onChange(motion: Motion | null): void;
}) {
  const presetId = useId();
  return (
    <fieldset className="grid gap-2 rounded-md border p-2">
      <legend className="px-1 font-medium text-xs">{label}</legend>
      <label htmlFor={presetId} className="grid gap-1 text-xs">
        <span className="text-muted-foreground">{t('motion.preset')}</span>
        <NativeSelect
          id={presetId}
          value={motion?.preset ?? 'none'}
          onChange={(event) => {
            const preset = event.target.value;
            onChange(preset === 'none' ? null : defaultMotion(preset as MotionPreset));
          }}
        >
          <option value="none">{t('motion.none')}</option>
          {presets.map((preset) => (
            <option key={preset} value={preset}>
              {t(`motion.preset.${preset}`)}
            </option>
          ))}
        </NativeSelect>
      </label>
      {motion && (
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            label={t(loopsByDefault(motion.preset) ? 'motion.cycle' : 'motion.duration')}
            value={motion.durationMs / 1000}
            min={0.1}
            max={60}
            unit="s"
            onCommit={(value) =>
              value !== null && onChange({ ...motion, durationMs: Math.round(value * 1000) })
            }
          />
          <NumberField
            label={t('motion.delay')}
            value={motion.delayMs / 1000}
            min={0}
            max={60}
            unit="s"
            onCommit={(value) =>
              value !== null && onChange({ ...motion, delayMs: Math.round(value * 1000) })
            }
          />
        </div>
      )}
      {motion && loopsByDefault(motion.preset) && (
        <CheckboxField
          label={t('motion.loop')}
          checked={motion.loop}
          onChange={(loop) => onChange({ ...motion, loop })}
        />
      )}
    </fieldset>
  );
}
