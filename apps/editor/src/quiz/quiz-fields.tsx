import { REPORTING_ID_MAX, type ReportingIdProblem } from '@haoua/schema';
import { useId } from 'react';
import { NativeSelect } from '../components/ui/native-select';
import { t } from '../i18n';

/** A labelled dropdown of [value, text] options. */
export function SelectField(props: {
  label: string;
  value: string;
  options: Array<[string, string]>;
  onChange(value: string): void;
}) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-muted-foreground text-xs">
        {props.label}
      </label>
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
