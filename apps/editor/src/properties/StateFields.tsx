import {
  type CourseObject,
  OBJECT_STATES,
  type ObjectStateName,
  roleColour,
  type StateLook,
} from '@haoua/course-format';
import type { ObjectAddress } from '@haoua/schema';
import { useEffect, useId, useState } from 'react';
import { ColourRoleField } from '../components/ColourRoleField';
import { CheckboxField, FieldGroup, NumberField } from '../components/ui/fields';
import { NativeSelect } from '../components/ui/native-select';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';

const STATE_LABELS: Record<ObjectStateName, Parameters<typeof t>[0]> = {
  hover: 'states.hover',
  pressed: 'states.pressed',
  selected: 'states.selected',
  visited: 'states.visited',
  disabled: 'states.disabled',
};

type Mode = 'automatic' | 'off' | 'own';

/**
 * An object's states (stage Q, ADR 0021): how it looks when the learner points at it, presses
 * it, after selecting or visiting it, and when a trigger disables it. Buttons have automatic
 * looks made from their own colour; any state can have its own colours, in the course's colour
 * roles, or be turned off. The state being edited shows on the stage; the picker starts on
 * Normal, so selecting an object shows it as it is.
 */
export function StateFields({ object, address }: { object: CourseObject; address: ObjectAddress }) {
  const { setStatePreview } = useEditor();
  const [state, setState] = useState<ObjectStateName | 'normal'>('normal');
  const stateId = useId();

  // The stage shows the state being edited while this group is on screen.
  useEffect(() => {
    setStatePreview(state === 'normal' ? null : { objectId: object.id, state });
    return () => setStatePreview(null);
  }, [object.id, state, setStatePreview]);

  return (
    <FieldGroup title={t('states.title')}>
      <label htmlFor={stateId} className="grid gap-1 text-xs">
        <span className="text-muted-foreground">{t('states.state')}</span>
        <NativeSelect
          id={stateId}
          value={state}
          onChange={(e) => setState(e.target.value as ObjectStateName | 'normal')}
        >
          <option value="normal">{t('states.normal')}</option>
          {OBJECT_STATES.map((name) => (
            <option key={name} value={name}>
              {t(STATE_LABELS[name])}
            </option>
          ))}
        </NativeSelect>
      </label>
      {state !== 'normal' && <StateLookFields object={object} address={address} state={state} />}
      <p className="text-muted-foreground text-xs">{t(`states.help.${state}`)}</p>
    </FieldGroup>
  );
}

/** One state's look: automatic, no change, or its own colours. */
function StateLookFields({
  object,
  address,
  state,
}: {
  object: CourseObject;
  address: ObjectAddress;
  state: ObjectStateName;
}) {
  const { course, commit, current } = useEditor();
  const modeId = useId();
  // Re-read with the course.
  void current;
  const own = course.storedStates(address)[state];
  const automatic = object.type === 'button';
  const mode: Mode = own === null ? 'off' : own ? 'own' : automatic ? 'automatic' : 'off';
  const look: StateLook = own ?? {};
  const set = (next: StateLook | null | undefined) =>
    commit(() => course.setObjectState(address, state, next));
  // A field left at "same as normal" comes out of the look.
  const change = (patch: { [K in keyof StateLook]?: StateLook[K] | undefined }) => {
    const next: Record<string, unknown> = { ...look, ...patch };
    for (const key of Object.keys(next)) if (next[key] === undefined) delete next[key];
    set(next as StateLook);
  };

  return (
    <>
      <label htmlFor={modeId} className="grid gap-1 text-xs">
        <span className="text-muted-foreground">{t('states.look')}</span>
        <NativeSelect
          id={modeId}
          value={mode}
          onChange={(e) => {
            const next = e.target.value as Mode;
            if (next === 'automatic') set(undefined);
            else if (next === 'off') set(automatic ? null : undefined);
            else set(state === 'visited' ? { tick: true } : { fill: roleColour('accent') });
          }}
        >
          {automatic && <option value="automatic">{t('states.automatic')}</option>}
          <option value="off">{t('states.off')}</option>
          <option value="own">{t('states.own')}</option>
        </NativeSelect>
      </label>
      {mode === 'own' && (
        <div className="grid gap-2">
          <ColourRoleField
            label={t('props.fill')}
            value={look.fill ?? null}
            palette={course.palette()}
            noneLabel={t('states.sameAsNormal')}
            onCommit={(fill) => change(fill === null ? { fill: undefined } : { fill })}
          />
          <ColourRoleField
            label={t('props.border')}
            value={look.stroke ?? null}
            palette={course.palette()}
            noneLabel={t('states.sameAsNormal')}
            onCommit={(stroke) => change(stroke === null ? { stroke: undefined } : { stroke })}
          />
          <ColourRoleField
            label={t('props.textColor')}
            value={look.text ?? null}
            palette={course.palette()}
            noneLabel={t('states.sameAsNormal')}
            onCommit={(text) => change(text === null ? { text: undefined } : { text })}
          />
          <NumberField
            label={t('props.opacity')}
            unit="%"
            min={0}
            max={100}
            optional
            placeholder={t('states.sameAsNormal')}
            value={look.opacity === undefined ? null : Math.round(look.opacity * 100)}
            onCommit={(value) => change({ opacity: value === null ? undefined : value / 100 })}
          />
          {state === 'visited' && (
            <CheckboxField
              label={t('states.tick')}
              checked={look.tick === true}
              onChange={(tick) => change({ tick: tick || undefined })}
            />
          )}
        </div>
      )}
    </>
  );
}
