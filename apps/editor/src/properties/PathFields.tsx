import type { CourseObject, MotionPath, PathEasing } from '@haoua/course-format';
import { addMotionPath, type ObjectAddress, removeMotionPath } from '@haoua/schema';
import { Trash2Icon } from 'lucide-react';
import { useId } from 'react';
import { Button } from '../components/ui/button';
import { CheckboxField, FieldGroup, NumberField, TextField } from '../components/ui/fields';
import { NativeSelect } from '../components/ui/native-select';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';

const EASINGS: PathEasing[] = ['inOut', 'none', 'in', 'out'];

/**
 * An object's motion paths (stage R, ADR 0022): lines and arcs it moves along, drawn on the
 * stage with handles for their end and curve. Adding one also adds the trigger that starts it
 * when the timeline starts, as Storyline does; the Triggers tab can start it at a cue point or
 * on a click instead.
 */
export function PathFields({ object, address }: { object: CourseObject; address: ObjectAddress }) {
  const { course, commit } = useEditor();
  const paths = object.paths ?? [];
  const add = (shape: MotionPath['shape']) => commit(() => addMotionPath(course, address, shape));
  return (
    <FieldGroup title={t('paths.title')} tip={t('paths.help')}>
      {paths.map((path, index) => (
        <PathRow key={path.id} path={path} address={address} number={index + 1} />
      ))}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => add('line')}>
          {t('paths.addLine')}
        </Button>
        <Button size="sm" variant="outline" onClick={() => add('arc')}>
          {t('paths.addArc')}
        </Button>
      </div>
    </FieldGroup>
  );
}

function PathRow({
  path,
  address,
  number,
}: {
  path: MotionPath;
  address: ObjectAddress;
  number: number;
}) {
  const { course, commit } = useEditor();
  const shapeId = useId();
  const easingId = useId();
  const set = (patch: Partial<Omit<MotionPath, 'id'>>) =>
    commit(() => course.setMotionPath(address, path.id, patch));
  return (
    <fieldset className="grid gap-2 rounded-md border p-2" data-path-id={path.id}>
      <legend className="px-1 font-medium text-xs">
        {path.name || t('paths.untitled', { number })}
      </legend>
      <TextField label={t('paths.name')} value={path.name} onCommit={(name) => set({ name })} />
      <label htmlFor={shapeId} className="grid gap-1 text-xs">
        <span className="text-muted-foreground">{t('paths.shape')}</span>
        <NativeSelect
          id={shapeId}
          value={path.shape}
          onChange={(event) => {
            const shape = event.target.value as MotionPath['shape'];
            set({ shape, bend: shape === 'arc' ? path.bend || 100 : 0 });
          }}
        >
          <option value="line">{t('paths.line')}</option>
          <option value="arc">{t('paths.arc')}</option>
        </NativeSelect>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <NumberField
          label={t('paths.across')}
          tip={t('paths.acrossHelp')}
          unit="px"
          min={-4000}
          max={4000}
          value={Math.round(path.dx)}
          onCommit={(dx) => dx !== null && set({ dx })}
        />
        <NumberField
          label={t('paths.down')}
          unit="px"
          min={-4000}
          max={4000}
          value={Math.round(path.dy)}
          onCommit={(dy) => dy !== null && set({ dy })}
        />
        {path.shape === 'arc' && (
          <NumberField
            label={t('paths.bend')}
            unit="px"
            min={-2000}
            max={2000}
            value={Math.round(path.bend)}
            onCommit={(bend) => bend !== null && set({ bend })}
          />
        )}
        <NumberField
          label={t('paths.duration')}
          unit="s"
          min={0.1}
          max={60}
          value={path.durationMs / 1000}
          onCommit={(value) => value !== null && set({ durationMs: Math.round(value * 1000) })}
        />
      </div>
      <label htmlFor={easingId} className="grid gap-1 text-xs">
        <span className="text-muted-foreground">{t('paths.easing')}</span>
        <NativeSelect
          id={easingId}
          value={path.easing}
          onChange={(event) => set({ easing: event.target.value as PathEasing })}
        >
          {EASINGS.map((easing) => (
            <option key={easing} value={easing}>
              {t(`paths.easing.${easing}`)}
            </option>
          ))}
        </NativeSelect>
      </label>
      <CheckboxField
        label={t('paths.mirror')}
        tip={t('paths.mirrorHelp')}
        checked={path.mirror}
        onChange={(mirror) => set({ mirror })}
      />
      <Button
        size="sm"
        variant="ghost"
        className="justify-self-start"
        onClick={() => commit(() => removeMotionPath(course, address, path.id))}
      >
        <Trash2Icon aria-hidden="true" />
        {t('paths.delete', { name: path.name || t('paths.untitled', { number }) })}
      </Button>
    </fieldset>
  );
}
