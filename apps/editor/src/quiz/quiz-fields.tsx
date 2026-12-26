import { REPORTING_ID_MAX, type ReportingIdProblem, reportingIdProblem } from '@haoua/schema';
import { useId, useState } from 'react';
import { TextField } from '../components/ui/fields';
import { WithTip } from '../components/ui/info-tip';
import { NativeSelect } from '../components/ui/native-select';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';

/** A labelled dropdown of [value, text] options. */
export function SelectField(props: {
  label: string;
  value: string;
  options: Array<[string, string]>;
  onChange(value: string): void;
  tip?: string | undefined;
}) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <WithTip about={props.label} tip={props.tip}>
        <label htmlFor={id} className="text-muted-foreground text-xs">
          {props.label}
        </label>
      </WithTip>
      <NativeSelect
        id={id}
        value={props.value}
        className="w-full min-w-0"
        onChange={(event) => props.onChange(event.target.value)}
      >
        {props.options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}

/** What is wrong with a reporting ID, in words. */
export function problemText(problem: ReportingIdProblem): string {
  switch (problem) {
    case 'empty':
      return t('quiz.idEmpty');
    case 'characters':
      return t('quiz.idCharacters');
    case 'long':
      return t('quiz.idLong', { max: REPORTING_ID_MAX });
    case 'taken':
      return t('quiz.idTaken');
  }
}

/** A reporting ID, checked as it is typed in: the problem is said, the ID kept until fixed. */
export function ReportingIdField(props: {
  label: string;
  value: string;
  taken: string[];
  disabled?: boolean;
  onCommit(id: string): void;
}) {
  const { commit } = useEditor();
  const [problem, setProblem] = useState<ReturnType<typeof reportingIdProblem>>(null);
  const errorId = useId();
  return (
    <div className="grid gap-1">
      <TextField
        label={props.label}
        value={props.value}
        dir="ltr"
        disabled={props.disabled}
        describedBy={problem ? errorId : undefined}
        onCommit={(raw) => {
          const id = raw.trim();
          const found = reportingIdProblem(id, props.taken);
          setProblem(found);
          if (!found) commit(() => props.onCommit(id));
        }}
      />
      {problem && (
        <p id={errorId} role="alert" className="text-destructive text-xs">
          {problemText(problem)}
        </p>
      )}
    </div>
  );
}
