import { type CourseObject, EMPHASIS_EFFECTS, type EmphasisEffect } from '@haoua/course-format';
import { defaultEmphasis, EMPHASIS_LIMITS, type ObjectAddress } from '@haoua/schema';
import { useId } from 'react';
import { ColourRoleField } from '../components/ColourRoleField';
import { FieldGroup, NumberField } from '../components/ui/fields';
import { NativeSelect } from '../components/ui/native-select';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';

const EFFECT_NAMES: Record<EmphasisEffect, Parameters<typeof t>[0]> = {
  pulse: 'emphasis.pulse',
  grow: 'emphasis.grow',
  spin: 'emphasis.spin',
  colourPulse: 'emphasis.colourPulse',
  teeter: 'emphasis.teeter',
};

/**
 * An object's emphasis (stage AA, ADR 0032): which effect, when it plays (a time after the
 * object appears, or only when a trigger plays it), how long, how many times, and a colour
 * pulse's colour, a colour role so a client's colours reach it.
 */
export function EmphasisFields({
  object,
  address,
}: {
  object: CourseObject;
  address: ObjectAddress;
}) {
  const { course, commit } = useEditor();
  const effectId = useId();
  const whenId = useId();
  // As stored, so a colour role shows as the role.
  const stored = course.storedEmphasis(address);
  const emphasis = stored ?? null;
  const set = (next: typeof emphasis) =>
    commit(() => course.setObjectFields(address, { emphasis: next }));
  void object;

  return (
    <FieldGroup title={t('emphasis.title')}>
      <label htmlFor={effectId} className="grid gap-1 text-xs">
        <span className="text-muted-foreground">{t('emphasis.effect')}</span>
        <NativeSelect
          id={effectId}
          value={emphasis?.effect ?? ''}
          onChange={(event) => {
            const effect = event.target.value as EmphasisEffect | '';
            set(
              effect
                ? {
                    ...defaultEmphasis(effect),
                    ...(emphasis ? { atMs: emphasis.atMs } : {}),
                  }
                : null,
            );
          }}
        >
          <option value="">{t('emphasis.none')}</option>
          {EMPHASIS_EFFECTS.map((effect) => (
            <option key={effect} value={effect}>
              {t(EFFECT_NAMES[effect])}
            </option>
          ))}
        </NativeSelect>
      </label>
      {emphasis && (
        <>
          <label htmlFor={whenId} className="grid gap-1 text-xs">
            <span className="text-muted-foreground">{t('emphasis.when')}</span>
            <NativeSelect
              id={whenId}
              value={emphasis.atMs === null ? 'trigger' : 'timeline'}
              onChange={(event) =>
                set({ ...emphasis, atMs: event.target.value === 'trigger' ? null : 1000 })
              }
            >
              <option value="timeline">{t('emphasis.whenTimeline')}</option>
              <option value="trigger">{t('emphasis.whenTrigger')}</option>
            </NativeSelect>
          </label>
          <div className="grid grid-cols-2 gap-2">
            {emphasis.atMs !== null && (
              <NumberField
                label={t('emphasis.after')}
                unit="s"
                min={0}
                max={600}
                value={emphasis.atMs / 1000}
                onCommit={(value) =>
                  set({ ...emphasis, atMs: Math.round(Math.max(0, value ?? 0) * 1000) })
                }
              />
            )}
            <NumberField
              label={t('emphasis.duration')}
              unit="s"
              min={EMPHASIS_LIMITS.minDurationMs / 1000}
              max={EMPHASIS_LIMITS.maxDurationMs / 1000}
              value={emphasis.durationMs / 1000}
              onCommit={(value) =>
                value !== null && set({ ...emphasis, durationMs: Math.round(value * 1000) })
              }
            />
            <NumberField
              label={t('emphasis.repeat')}
              min={1}
              max={EMPHASIS_LIMITS.maxRepeat}
              value={emphasis.repeat}
              onCommit={(value) => value !== null && set({ ...emphasis, repeat: value })}
            />
          </div>
          {emphasis.effect === 'colourPulse' && (
            <ColourRoleField
              label={t('emphasis.colour')}
              value={emphasis.colour ?? 'role:accent'}
              palette={course.palette()}
              onCommit={(colour) => colour && set({ ...emphasis, colour })}
            />
          )}
          <p className="text-muted-foreground text-xs">
            {emphasis.effect === 'colourPulse' ? t('emphasis.helpColour') : t('emphasis.help')}
          </p>
        </>
      )}
    </FieldGroup>
  );
}
