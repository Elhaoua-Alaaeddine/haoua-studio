import {
  ANIMATION_EFFECTS,
  type AnimationDirection,
  type AnimationEffect,
  type AnimationSpec,
  type CourseObject,
  DIRECTED_EFFECTS,
  plainText,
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

const DIRECTIONS: AnimationDirection[] = ['start', 'end', 'top', 'bottom'];
/** A split opens sideways (`start`) or up and down (`top`), the same in both languages. */
const SPLITS = ['start', 'top'] as const;

/** Where an effect starts from when it is picked. */
function directionFor(effect: AnimationEffect, before: AnimationDirection | undefined) {
  if (effect === 'split') return before === 'top' || before === 'bottom' ? 'top' : 'start';
  if (before && DIRECTED_EFFECTS.includes(effect)) return before;
  if (effect === 'fly' || effect === 'wipe') return 'start';
  return effect === 'bounce' ? 'top' : 'bottom';
}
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
  const { course, commit, slideId, current } = useEditor();
  const presetId = useId();
  const startsId = useId();
  // Re-read with the course: the slide's script, and whether it has recordings.
  void current;
  const segments = slideId ? course.segments(slideId) : [];
  const tied = object.startsWith;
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
      {segments.length > 0 && (
        <div className="grid gap-2">
          <label htmlFor={startsId} className="grid gap-1 text-xs">
            <span className="text-muted-foreground">{t('timing.startsWith')}</span>
            <NativeSelect
              id={startsId}
              value={tied?.segment ?? ''}
              onChange={(event) => {
                const segment = event.target.value;
                commit(() =>
                  course.setStartsWith(address, segment ? { segment, offsetMs: 0 } : null),
                );
              }}
            >
              <option value="">{t('timing.ownTime')}</option>
              {segments.map((segment) => (
                <option key={segment.id} value={segment.code}>
                  {t('timing.segment', {
                    code: segment.code,
                    text: plainText(segment.text.en || segment.text.ar).slice(0, 40),
                  })}
                </option>
              ))}
            </NativeSelect>
          </label>
          {tied && (
            <NumberField
              label={t('timing.offset')}
              value={tied.offsetMs / 1000}
              min={-60}
              max={60}
              unit="s"
              onCommit={(value) =>
                value !== null &&
                commit(() =>
                  course.setStartsWith(address, {
                    segment: tied.segment,
                    offsetMs: Math.round(value * 1000),
                  }),
                )
              }
            />
          )}
          <p className="text-muted-foreground text-xs">{t('timing.help')}</p>
        </div>
      )}
      {(['entrance', 'exit'] as const).map((kind) => (
        <AnimationRow
          key={kind}
          kind={kind}
          spec={object.animations.find((spec) => spec.kind === kind) ?? null}
          hasText={hasText}
          hasScript={segments.length > 0}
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
  hasScript,
  onChange,
}: {
  kind: AnimationSpec['kind'];
  spec: AnimationSpec | null;
  hasText: boolean;
  hasScript: boolean;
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
                // A direction carries over only from an effect that had one.
                direction: directionFor(
                  effect as AnimationEffect,
                  spec && (DIRECTED_EFFECTS.includes(spec.effect) || spec.effect === 'split')
                    ? spec.direction
                    : undefined,
                ),
                durationMs: spec?.durationMs ?? 500,
                ...(spec?.byParagraph ? { byParagraph: spec.byParagraph } : {}),
              });
          }}
        >
          <option value="none">{t('animation.none')}</option>
          {ANIMATION_EFFECTS.map((effect) => (
            <option key={effect} value={effect}>
              {t(`timeline.effect.${effect}`)}
            </option>
          ))}
        </NativeSelect>
      </label>
      {spec && DIRECTED_EFFECTS.includes(spec.effect) && (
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
      {spec?.effect === 'split' && (
        <label htmlFor={directionId} className="grid gap-1 text-xs">
          <span className="text-muted-foreground">{t('animation.splitWay')}</span>
          <NativeSelect
            id={directionId}
            value={spec.direction === 'top' || spec.direction === 'bottom' ? 'top' : 'start'}
            onChange={(event) =>
              onChange({ ...spec, direction: event.target.value as AnimationDirection })
            }
          >
            {SPLITS.map((direction) => (
              <option key={direction} value={direction}>
                {t(`animation.split.${direction}`)}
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
          {spec.byParagraph && hasScript && (
            <CheckboxField
              label={t('timing.bySegment')}
              checked={!!spec.byParagraph.bySegment}
              onChange={(on) => {
                const { bySegment: _bySegment, ...parts } = spec.byParagraph ?? { stepMs: 700 };
                onChange({ ...spec, byParagraph: on ? { ...parts, bySegment: true } : parts });
              }}
            />
          )}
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
