import { newPseudonymSecret, pseudonym } from '@haoua/lms';
import { type LrsSettings, lrsProblems } from '@haoua/schema';
import { useId, useState } from 'react';
import { CopyButton } from '../components/CopyButton';
import { CheckboxField, TextField } from '../components/ui/fields';
import { InfoTip, WithTip } from '../components/ui/info-tip';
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
  const problems = value ? lrsProblems(value) : [];
  const set = (patch: Partial<LrsSettings>) => onChange({ ...lrs, ...patch });
  return (
    <fieldset aria-label={t('lrs.title')} className="grid gap-2">
      <legend className="mb-1 flex items-center gap-1 font-medium text-sm">
        {t('lrs.title')}
        <InfoTip about={t('lrs.title')} text={t('lrs.help')} />
      </legend>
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
      <CheckboxField
        label={t('lrs.pseudonyms')}
        tip={t('lrs.pseudonymsHelp')}
        checked={lrs.pseudonyms}
        onChange={(pseudonyms) =>
          set({ pseudonyms, pseudonymSecret: lrs.pseudonymSecret || newPseudonymSecret() })
        }
      />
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
  const [ids, setIds] = useState('');
  const learners = [
    ...new Set(
      ids
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean),
    ),
  ].map((id) => ({ id, pseudonym: pseudonym(secret, id) }));
  const table = learners.map((learner) => `${learner.id},${learner.pseudonym}`).join('\n');
  return (
    <div className="grid gap-1 rounded-md border p-2">
      <WithTip about={t('lrs.findTitle')} tip={t('lrs.findHelp')}>
        <label htmlFor={inputId} className="text-sm">
          {t('lrs.findTitle')}
        </label>
      </WithTip>
      <textarea
        id={inputId}
        dir="ltr"
        rows={3}
        value={ids}
        onChange={(event) => {
          setIds(event.target.value);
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
            <CopyButton
              type="button"
              variant="outline"
              size="sm"
              text={table}
              title={t('lrs.findCopyHint')}
            >
              {t('lrs.findCopy')}
            </CopyButton>
          </div>
        </>
      )}
    </div>
  );
}
