import {
  COLOUR_ROLES,
  type ColourRole,
  type Palette,
  parseRole,
  resolveColour,
  roleColour,
} from '@haoua/course-format';
import { useId } from 'react';
import { t } from '../i18n';
import { cn } from '../lib/utils';
import { CheckboxField, NumberField } from './ui/fields';
import { InfoTip } from './ui/info-tip';

export const ROLE_NAMES: Record<ColourRole, Parameters<typeof t>[0]> = {
  primary: 'colours.primary',
  secondary: 'colours.secondary',
  accent: 'colours.accent',
  textAccent: 'colours.textAccent',
  bodyText: 'colours.bodyText',
  background: 'colours.background',
};

interface ColourRoleFieldProps {
  label: string;
  /** As stored: `#RRGGBB`, a role (`role:primary+20`), or null for none. */
  value: string | null;
  palette: Palette;
  onCommit(value: string | null): void;
  /** Offers "none" (no fill, no border). */
  noneLabel?: string | undefined;
  /** What doesn't fit in the label, behind an ⓘ. */
  tip?: string | undefined;
}

/**
 * A colour that can follow the course's colour roles (ADR 0015): the six roles first, as
 * swatches, so a client's colours reach it; then any colour from Windows' picker. A role can
 * be made lighter or darker.
 */
export function ColourRoleField({
  label,
  value,
  palette,
  onCommit,
  noneLabel,
  tip,
}: ColourRoleFieldProps) {
  const id = useId();
  const role = parseRole(value);
  const shown = resolveColour(value, palette);
  return (
    <fieldset aria-label={label} className="grid gap-1">
      <legend className="mb-1 flex items-center gap-1 text-muted-foreground text-xs">
        {label}
        {tip && <InfoTip about={label} text={tip} />}
      </legend>
      <div className="flex flex-wrap items-center gap-1">
        {COLOUR_ROLES.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={role?.role === option}
            aria-label={t('colours.useRole', {
              role: t(ROLE_NAMES[option]),
              colour: palette[option],
            })}
            title={t('colours.useRole', { role: t(ROLE_NAMES[option]), colour: palette[option] })}
            onClick={() => onCommit(roleColour(option, role?.role === option ? role.tint : 0))}
            className={cn(
              'size-6 rounded-full border outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
              role?.role === option && 'ring-2 ring-primary ring-offset-1',
            )}
            style={{ background: palette[option] }}
          />
        ))}
        <input
          id={id}
          type="color"
          aria-label={t('colours.other', { label })}
          title={t('colours.otherHint')}
          value={(shown ?? '#ffffff').toLowerCase()}
          disabled={value === null}
          onChange={(event) => onCommit(event.target.value.toUpperCase())}
          className={cn(
            'ms-1 h-7 w-9 cursor-pointer rounded-md border bg-background p-0.5 disabled:opacity-40',
            value !== null && !role && 'ring-2 ring-primary ring-offset-1',
          )}
        />
        {noneLabel && (
          <CheckboxField
            label={noneLabel}
            checked={value === null}
            onChange={(none) => onCommit(none ? null : roleColour('primary'))}
          />
        )}
      </div>
      {role && (
        <NumberField
          label={t('colours.tint')}
          unit="%"
          min={-100}
          max={100}
          value={role.tint}
          onCommit={(tint) => onCommit(roleColour(role.role, tint ?? 0))}
        />
      )}
    </fieldset>
  );
}
