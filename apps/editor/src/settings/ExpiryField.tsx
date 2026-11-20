import { readDate } from '@haoua/schema';
import { useId } from 'react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { t } from '../i18n';

/**
 * The last day a course can be taken (stage U, ADR 0025), for a course or a client profile.
 * The help says plainly that it is the learner's device clock that counts, as in Storyline.
 */
export function ExpiryField({
  value,
  help,
  onChange,
}: {
  value: string | undefined;
  help: string;
  onChange(date: string | null): void;
}) {
  const id = useId();
  const helpId = useId();
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-muted-foreground text-xs">
        {t('expiry.label')}
      </label>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          type="date"
          className="w-44"
          value={value ?? ''}
          aria-describedby={helpId}
          onChange={(event) => {
            const date = readDate(event.target.value);
            if (date || event.target.value === '') onChange(date);
          }}
        />
        {/* Windows shows the date in its own order (mm/dd/yyyy on a US system): spelled out, it
            can't be misread (stage AC). */}
        {value && <span data-long-date>{longDate(value)}</span>}
        {value && (
          <Button size="sm" variant="ghost" type="button" onClick={() => onChange(null)}>
            {t('expiry.clear')}
          </Button>
        )}
      </div>
      <p id={helpId} className="text-muted-foreground text-xs">
        {help}
      </p>
    </div>
  );
}

/** "2026-11-20" as "20 November 2026". */
export function longDate(value: string): string {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
