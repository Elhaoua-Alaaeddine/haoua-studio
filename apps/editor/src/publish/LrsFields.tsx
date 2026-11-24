import { newPseudonymSecret, pseudonym } from '@haoua/lms';
import { type LrsSettings, lrsProblems } from '@haoua/schema';
import { useId, useState } from 'react';
import { Button } from '../components/ui/button';
import { TextField } from '../components/ui/fields';
import { t } from '../i18n';

const EMPTY: LrsSettings = {
  endpoint: '',
  key: '',
  secret: '',
  homePage: '',
  pseudonyms: false,
  pseudonymSecret: '',
};

/**
 * An LRS for detailed tracking (stage 4E, ADR 0039): its address, a write-only key and its
 * secret, and the LMS's address that learners are accounts on. In a client profile (one key per
 * client, so a leaked key affects only that client) and in Publish for a course without one.
 * Pseudonyms instead of learner IDs (24 Nov): the secret is made once, when they are first
 * turned on, and kept, so turning them off and on again gives the same pseudonyms.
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
      <label className="mt-1 flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-primary"
          checked={lrs.pseudonyms}
          onChange={(event) =>
            set({
              pseudonyms: event.target.checked,
              pseudonymSecret: lrs.pseudonymSecret || newPseudonymSecret(),
            })
          }
        />
        <span className="grid gap-1">
          {t('lrs.pseudonyms')}
          <span className="text-muted-foreground text-xs">{t('lrs.pseudonymsHelp')}</span>
          <span className="text-muted-foreground text-xs">{t('lrs.pseudonymsMatching')}</span>
        </span>
      </label>
      {lrs.pseudonyms && lrs.pseudonymSecret && <FindPseudonyms secret={lrs.pseudonymSecret} />}
    </fieldset>
  );
}

/**
 * Matching records back to employees: learner IDs in, their pseudonyms out, worked out here with
 * the profile's secret. Nothing is sent anywhere.
 */
function FindPseudonyms({ secret }: { secret: string }) {
  const inputId = useId();
  const helpId = useId();
  const [ids, setIds] = useState('');
  const [copied, setCopied] = useState(false);
  const learners = [
    ...new Set(
      ids
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean),
    ),
  ].map((id) => ({ id, pseudonym: pseudonym(secret, id) }));
  const copy = async () => {
    const table = learners.map((learner) => `${learner.id},${learner.pseudonym}`).join('\n');
    await navigator.clipboard.writeText(table).catch(() => undefined);
    setCopied(true);
  };
  return (
    <div className="grid gap-1 rounded-md border p-2">
      <label htmlFor={inputId} className="text-sm">
        {t('lrs.findTitle')}
      </label>
      <p id={helpId} className="text-muted-foreground text-xs">
        {t('lrs.findHelp')}
      </p>
      <textarea
        id={inputId}
        dir="ltr"
        rows={3}
        value={ids}
        aria-describedby={helpId}
        onChange={(event) => {
          setIds(event.target.value);
          setCopied(false);
        }}
        className="w-full min-w-0 resize-y rounded-md border border-input bg-background px-2 py-1 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
      />
      {learners.length > 0 && (
        <>
          <table aria-label={t('lrs.findResults')} dir="ltr" className="text-xs">
            <thead>
              <tr>
                <th className="pe-3 text-start font-medium">{t('lrs.findLearnerId')}</th>
                <th className="text-start font-medium">{t('lrs.findPseudonym')}</th>
              </tr>
            </thead>
            <tbody>
              {learners.map((learner) => (
                <tr key={learner.id}>
                  <td className="pe-3">{learner.id}</td>
                  <td className="font-mono">{learner.pseudonym}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div>
            <Button type="button" variant="outline" size="sm" onClick={copy}>
              {t('lrs.findCopy')}
            </Button>
          </div>
          {copied && (
            <p role="status" className="text-muted-foreground text-xs">
              {t('lrs.findCopied')}
            </p>
          )}
        </>
      )}
    </div>
  );
}
