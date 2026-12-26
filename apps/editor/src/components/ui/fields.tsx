import { parseNumber } from '@haoua/course-format';
import { type ComponentProps, type KeyboardEvent, useEffect, useId, useState } from 'react';
import { cn } from '../../lib/utils';
import { InfoTip, WithTip } from './info-tip';
import { fieldDirection } from './input';

const FIELD =
  'h-8 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50';

interface NumberFieldProps {
  label: string;
  value: number | null;
  /** Called with the new value once the author is done (Enter, leaving the field, arrows). */
  onCommit(value: number | null): void;
  min?: number | undefined;
  max?: number | undefined;
  /** Shown after the number, such as "px" or "°". */
  unit?: string | undefined;
  /** Allow an empty field, meaning "automatic". */
  optional?: boolean | undefined;
  placeholder?: string | undefined;
  disabled?: boolean | undefined;
  describedBy?: string | undefined;
  /** What doesn't fit in the label, behind an ⓘ beside it. */
  tip?: string | undefined;
}

/**
 * A number the author types: it changes the course on Enter or when leaving the field, so
 * typing "120" is one change, not three. Up and Down arrows step by 1, with Shift by 10.
 * Escape puts the old value back.
 */
export function NumberField(props: NumberFieldProps) {
  const { value, onCommit, min, max } = props;
  const id = useId();
  const [draft, setDraft] = useState(value === null ? '' : String(value));
  useEffect(() => setDraft(value === null ? '' : String(value)), [value]);

  const clamp = (n: number) =>
    Math.min(max ?? Number.POSITIVE_INFINITY, Math.max(min ?? -Infinity, n));
  const commit = (text: string) => {
    const trimmed = text.trim();
    if (trimmed === '' && props.optional) {
      if (value !== null) onCommit(null);
      return;
    }
    // Arabic-Indic digits typed with the Arabic keyboard count too.
    const parsed = parseNumber(trimmed);
    if (parsed === null) {
      setDraft(value === null ? '' : String(value));
      return;
    }
    const next = clamp(Math.round(parsed));
    setDraft(String(next));
    if (next !== value) onCommit(next);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') commit(draft);
    else if (event.key === 'Escape') setDraft(value === null ? '' : String(value));
    else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      const step = (event.shiftKey ? 10 : 1) * (event.key === 'ArrowUp' ? 1 : -1);
      commit(String((value ?? 0) + step));
    }
  };

  return (
    <div className="grid gap-1">
      <WithTip about={props.label} tip={props.tip}>
        <label htmlFor={id} className="text-muted-foreground text-xs">
          {props.label}
        </label>
      </WithTip>
      <div className="flex items-center gap-1">
        <input
          id={id}
          inputMode="numeric"
          dir="ltr"
          className={cn(FIELD, 'tabular-nums')}
          value={draft}
          placeholder={props.placeholder}
          disabled={props.disabled}
          aria-describedby={props.describedBy}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => commit(draft)}
          onKeyDown={onKeyDown}
        />
        {props.unit && <span className="text-muted-foreground text-xs">{props.unit}</span>}
      </div>
    </div>
  );
}

interface TextFieldProps {
  label: string;
  value: string;
  onCommit(value: string): void;
  dir?: 'ltr' | 'rtl' | 'auto';
  lang?: string | undefined;
  multiline?: boolean | undefined;
  disabled?: boolean | undefined;
  describedBy?: string | undefined;
  /** What the field means when empty, such as a built-in name. */
  placeholder?: string | undefined;
  /** What doesn't fit in the label, behind an ⓘ beside it. */
  tip?: string | undefined;
}

/** Text the author types, saved on leaving the field (or Enter for a single line). */
export function TextField(props: TextFieldProps) {
  const { value, onCommit } = props;
  const id = useId();
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    if (draft !== value) onCommit(draft);
  };
  const shared = {
    id,
    dir: fieldDirection(props.lang, props.dir),
    lang: props.lang,
    value: draft,
    disabled: props.disabled,
    placeholder: props.placeholder,
    'aria-describedby': props.describedBy,
    onChange: (event: { target: { value: string } }) => setDraft(event.target.value),
    onBlur: commit,
  };
  return (
    <div className="grid gap-1">
      <WithTip about={props.label} tip={props.tip}>
        <label htmlFor={id} className="text-muted-foreground text-xs">
          {props.label}
        </label>
      </WithTip>
      {props.multiline ? (
        <textarea {...shared} rows={2} className={cn(FIELD, 'h-auto resize-y py-1')} />
      ) : (
        <input
          {...shared}
          className={FIELD}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit();
            if (event.key === 'Escape') setDraft(value);
          }}
        />
      )}
    </div>
  );
}

interface ColorFieldProps {
  label: string;
  /** A #rrggbb colour, or null for none when `noneLabel` is given. */
  value: string | null;
  onCommit(value: string | null): void;
  noneLabel?: string | undefined;
}

/** A colour, from Windows' colour picker, optionally with "none". */
export function ColorField({ label, value, onCommit, noneLabel }: ColorFieldProps) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-muted-foreground text-xs">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="color"
          value={value ?? '#ffffff'}
          disabled={value === null}
          onChange={(event) => onCommit(event.target.value.toUpperCase())}
          className="h-8 w-10 cursor-pointer rounded-md border bg-background p-0.5 disabled:opacity-40"
        />
        {noneLabel && (
          <CheckboxField
            label={noneLabel}
            checked={value === null}
            onChange={(none) => onCommit(none ? null : '#FFFFFF')}
          />
        )}
      </div>
    </div>
  );
}

interface CheckboxFieldProps {
  label: string;
  checked: boolean;
  onChange(checked: boolean): void;
  disabled?: boolean | undefined;
  describedBy?: string | undefined;
  /** What doesn't fit in the label, behind an ⓘ beside it. */
  tip?: string | undefined;
}

export function CheckboxField({
  label,
  checked,
  onChange,
  disabled,
  describedBy,
  tip,
}: CheckboxFieldProps) {
  const id = useId();
  return (
    <div className="flex items-center gap-2">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.checked)}
        className="size-4 accent-primary"
      />
      <label htmlFor={id} className="text-sm">
        {label}
      </label>
      {tip && <InfoTip about={label} text={tip} className="-ms-1" />}
    </div>
  );
}

/** One of several choices, with its ⓘ. */
export function RadioField({
  name,
  label,
  checked,
  onChange,
  tip,
}: {
  name: string;
  label: string;
  checked: boolean;
  onChange(): void;
  tip?: string | undefined;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-2">
      <input
        id={id}
        type="radio"
        name={name}
        checked={checked}
        onChange={onChange}
        className="size-4 accent-primary"
      />
      <label htmlFor={id} className="text-sm">
        {label}
      </label>
      {tip && <InfoTip about={label} text={tip} className="-ms-1" />}
    </div>
  );
}

/** A titled group of fields. */
export function FieldGroup({
  title,
  tip,
  children,
  className,
  ...props
}: ComponentProps<'fieldset'> & { title: string; tip?: string | undefined }) {
  return (
    <fieldset
      className={cn('grid gap-2 border-t px-3 py-3', className)}
      // The ⓘ in the legend isn't part of the group's name.
      {...(tip ? { 'aria-label': title } : {})}
      {...props}
    >
      <legend className="float-start mb-1 flex w-full items-center gap-1 font-medium text-muted-foreground text-xs uppercase tracking-wide">
        {title}
        {tip && <InfoTip about={title} text={tip} />}
      </legend>
      {children}
    </fieldset>
  );
}
