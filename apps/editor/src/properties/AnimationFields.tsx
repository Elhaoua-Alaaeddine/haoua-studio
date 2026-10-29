import type {
  AnimationDirection,
  AnimationEffect,
  AnimationSpec,
  CourseObject,
} from '@haoua/course-format';
import {
  ANIMATION_PRESETS,
  type AnimationPreset,
  type ObjectAddress,
  withPreset,
} from '@haoua/schema';
import { useId } from 'react';
import { CheckboxField, FieldGroup, NumberField } from '../components/ui/fields';
import { NativeSelect } from '../components/ui/native-select';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';

const EFFECTS: AnimationEffect[] = ['fade', 'fly', 'float'];
const DIRECTIONS: AnimationDirection[] = ['start', 'end', 'top', 'bottom'];
const PRESETS = Object.keys(ANIMATION_PRESETS) as AnimationPreset[];

/**
 * An object's entrance and exit (stage L, ADR 0018): an effect, where it comes from or goes
 * to (the start side mirrors in Arabic), how long it takes, and for text, point by point.
 * Presets set one in a click. The timeline shows them at the ends of the object's bar.
 */
export function AnimationFields({
  object,
  address,
}: {
  object: CourseObject;
  address: ObjectAddress;
}) {
  const { course, commit } = useEditor();
  const presetId = useId();
  const set = (animations: AnimationSpec[]) =>
    commit(() => course.setAnimations(address, animations));
  const change = (kind: AnimationSpec['kind'], next: AnimationSpec | null) =>
    set([...object.animations.filter((spec) => spec.kind !== kind), ...(next ? [next] : [])]);
  const hasText = 'content' in object;

  return (
    <FieldGroup title={t('animation.title')}>
      <label htmlFor={presetId} className="grid gap-1 text-xs">
        <span className="text-muted-foreground">{t('animation.preset')}</span>
        <NativeSelect
          id={presetId}
          value=""
          onChange={(event) => {
            const preset = event.target.value as AnimationPreset;
            if (preset) set(withPreset(object.animations, preset));
          }}
        >
          <option value="">{t('animation.choosePreset')}</option>
          {PRESETS.filter((preset) => hasText || preset !== 'pointsOneByOne').map((preset) => (
            <option key={preset} value={preset}>
              {t(`animation.preset.${preset}`)}
            </option>
          ))}
        </NativeSelect>
      </label>
      {(['entrance', 'exit'] as const).map((kind) => (
        <AnimationRow
          key={kind}
          kind={kind}
          spec={object.animations.find((spec) => spec.kind === kind) ?? null}
          hasText={hasText}
          onChange={(next) => change(kind, next)}
        />
      ))}
    </FieldGroup>
  );
}

function AnimationRow({
  kind,
  spec,
  hasText,
  onChange,
}: {
  kind: AnimationSpec['kind'];
  spec: AnimationSpec | null;
  hasText: boolean;
  onChange(spec: AnimationSpec | null): void;
}) {
  const effectId = useId();
  const directionId = useId();
  const label = t(kind === 'entrance' ? 'animation.entrance' : 'animation.exit');
  return (
    <fieldset className="grid gap-2 rounded-md border p-2">
      <legend className="px-1 text-xs font-medium">{label}</legend>
      <label htmlFor={effectId} className="grid gap-1 text-xs">
        <span className="text-muted-foreground">{t('animation.effect')}</span>
        <NativeSelect
          id={effectId}
          value={spec?.effect ?? 'none'}
          onChange={(event) => {
            const effect = event.target.value;
            if (effect === 'none') onChange(null);
            else
              onChange({
                kind,
                effect: effect as AnimationEffect,
                direction: spec?.direction ?? (effect === 'fly' ? 'start' : 'bottom'),
                durationMs: spec?.durationMs ?? 500,
                ...(spec?.byParagraph ? { byParagraph: spec.byParagraph } : {}),
              });
          }}
        >
          <option value="none">{t('animation.none')}</option>
          {EFFECTS.map((effect) => (
            <option key={effect} value={effect}>
              {t(`timeline.effect.${effect}`)}
            </option>
          ))}
        </NativeSelect>
      </label>
      {spec && spec.effect !== 'fade' && (
        <label htmlFor={directionId} className="grid gap-1 text-xs">
          <span className="text-muted-foreground">
            {t(kind === 'entrance' ? 'animation.from' : 'animation.to')}
          </span>
          <NativeSelect
            id={directionId}
            value={spec.direction}
            onChange={(event) =>
              onChange({ ...spec, direction: event.target.value as AnimationDirection })
            }
          >
            {DIRECTIONS.map((direction) => (
              <option key={direction} value={direction}>
                {t(`animation.direction.${direction}`)}
              </option>
            ))}
          </NativeSelect>
        </label>
      )}
      {spec && (
        <NumberField
          label={t('animation.duration')}
          value={spec.durationMs / 1000}
          min={0.1}
          max={10}
          unit="s"
          onCommit={(value) =>
            value !== null && onChange({ ...spec, durationMs: Math.round(value * 1000) })
          }
        />
      )}
      {spec && kind === 'entrance' && hasText && (
        <>
          <CheckboxField
            label={t('animation.byParagraph')}
            checked={!!spec.byParagraph}
            onChange={(on) => {
              const { byParagraph: _byParagraph, ...rest } = spec;
              onChange(on ? { ...rest, byParagraph: { stepMs: 700 } } : rest);
            }}
          />
          {spec.byParagraph && (
            <NumberField
              label={t('animation.step')}
              value={spec.byParagraph.stepMs / 1000}
              min={0}
              max={10}
              unit="s"
              onCommit={(value) =>
                value !== null &&
                onChange({ ...spec, byParagraph: { stepMs: Math.round(value * 1000) } })
              }
            />
          )}
        </>
      )}
    </fieldset>
  );
}
