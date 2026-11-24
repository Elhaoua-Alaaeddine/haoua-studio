import { type LrsSettings, lrsProblems } from '@haoua/schema';
import { useId } from 'react';
import { TextField } from '../components/ui/fields';
import { t } from '../i18n';

const EMPTY: LrsSettings = { endpoint: '', key: '', secret: '', homePage: '' };

/**
 * An LRS for detailed tracking (stage 4E, ADR 0039): its address, a write-only key and its
 * secret, and the LMS's address that learners are accounts on. In a client profile (one key per
 * client, so a leaked key affects only that client) and in Publish for a course without one.
 */
export function LrsFields({
  value,
  onChange,
}: {
  value: LrsSettings | undefined;
  onChange(lrs: LrsSettings): void;
}) {
  const lrs = value ?? EMPTY;
  const helpId = useId();
  const problems = value ? lrsProblems(value) : [];
  const set = (patch: Partial<LrsSettings>) => onChange({ ...lrs, ...patch });
  return (
    <fieldset className="grid gap-2" aria-describedby={helpId}>
      <legend className="mb-1 text-sm">{t('lrs.title')}</legend>
      <p id={helpId} className="text-muted-foreground text-xs">
        {t('lrs.help')}
      </p>
      <TextField
        label={t('lrs.endpoint')}
        dir="ltr"
        value={lrs.endpoint}
        onCommit={(endpoint) => set({ endpoint })}
      />
      <TextField label={t('lrs.key')} dir="ltr" value={lrs.key} onCommit={(key) => set({ key })} />
      <TextField
        label={t('lrs.secret')}
        dir="ltr"
        value={lrs.secret}
        onCommit={(secret) => set({ secret })}
      />
      <TextField
        label={t('lrs.homePage')}
        dir="ltr"
        value={lrs.homePage}
        onCommit={(homePage) => set({ homePage })}
      />
      {problems.length > 0 && (
        <ul role="alert" className="list-disc ps-5 text-destructive text-xs">
          {problems.map((field) => (
            <li key={field}>{t(`lrs.problem.${field}`)}</li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
