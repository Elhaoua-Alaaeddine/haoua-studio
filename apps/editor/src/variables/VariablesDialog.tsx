import type { Variable, VariableType, VariableValue } from '@haoua/course-format';
import { BracesIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../components/ui/dialog';
import { NativeSelect } from '../components/ui/native-select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { CompanyDetails } from './CompanyDetails';

const TYPES: Array<[VariableType, Parameters<typeof t>[0]]> = [
  ['boolean', 'variables.typeBoolean'],
  ['number', 'variables.typeNumber'],
  ['text', 'variables.typeText'],
];

/**
 * The course's variables: name, type and the value each has when the course starts. Built-in
 * variables are listed too, read-only. Triggers and text refer to variables by ID, so a
 * rename shows everywhere at once. Company details have a tab of their own (stage J2).
 */
export function VariablesDialog() {
  const { current, course, commit } = useEditor();
  const [focusId, setFocusId] = useState<string | null>(null);

  const add = () => {
    let number = current.variables.length + 1;
    const names = new Set(current.variables.map((v) => v.name.toLowerCase()));
    while (names.has(t('variables.newName', { number }).toLowerCase())) number++;
    const id = commit(() =>
      course.addVariable({ name: t('variables.newName', { number }), type: 'boolean' }),
    );
    setFocusId(id);
  };

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost" title={t('variables.hint')}>
          <BracesIcon aria-hidden="true" />
          <span className="max-[1440px]:sr-only">{t('variables.open')}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('variables.title')}</DialogTitle>
          <DialogDescription>{t('variables.description')}</DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="variables" className="grid gap-3">
          <TabsList>
            <TabsTrigger value="variables">{t('variables.tab')}</TabsTrigger>
            <TabsTrigger value="details">{t('details.tab')}</TabsTrigger>
          </TabsList>
          <TabsContent value="details">
            <CompanyDetails />
          </TabsContent>
          <TabsContent value="variables" className="grid gap-3">
            {current.variables.length === 0 ? (
              <p className="text-muted-foreground text-sm">{t('variables.empty')}</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-start text-muted-foreground text-xs">
                    <th className="pb-1 text-start font-medium">{t('variables.name')}</th>
                    <th className="pb-1 text-start font-medium">{t('variables.type')}</th>
                    <th className="pb-1 text-start font-medium">{t('variables.startValue')}</th>
                    <th>
                      <span className="sr-only">{t('variables.actions')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {current.variables.map((variable) => (
                    <VariableRow
                      key={variable.id}
                      variable={variable}
                      autoFocus={focusId === variable.id}
                    />
                  ))}
                </tbody>
              </table>
            )}
            <Button size="sm" variant="outline" className="justify-self-start" onClick={add}>
              <PlusIcon aria-hidden="true" />
              {t('variables.add')}
            </Button>
            <section className="grid gap-1 border-t pt-3 text-sm">
              <h3 className="font-medium text-xs text-muted-foreground uppercase tracking-wide">
                {t('variables.builtIn')}
              </h3>
              <p>{t('variables.builtInScore')}</p>
              <p>{t('variables.builtInProgress')}</p>
              <p>{t('variables.builtInLanguage')}</p>
            </section>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

function VariableRow({ variable, autoFocus }: { variable: Variable; autoFocus: boolean }) {
  const { course, commit } = useEditor();
  const [name, setName] = useState(variable.name);
  const [problem, setProblem] = useState<string | null>(null);
  const errorId = useId();
  useEffect(() => setName(variable.name), [variable.name]);

  const rename = () => {
    if (name === variable.name) return;
    try {
      commit(() => course.renameVariable(variable.id, name));
      setProblem(null);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <tr className="align-top">
      <td className="py-1 pe-2">
        <input
          // biome-ignore lint/a11y/noAutofocus: a just-added variable is named straight away
          autoFocus={autoFocus}
          aria-label={t('variables.nameOf', { name: variable.name })}
          aria-invalid={!!problem}
          aria-describedby={problem ? errorId : undefined}
          dir="auto"
          value={name}
          onChange={(event) => setName(event.target.value)}
          onBlur={rename}
          onKeyDown={(event) => {
            if (event.key === 'Enter') rename();
            if (event.key === 'Escape') {
              setName(variable.name);
              setProblem(null);
            }
          }}
          className="h-8 w-full rounded-md border border-input bg-background px-2 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive"
        />
        {problem && (
          <p id={errorId} role="alert" className="mt-1 text-destructive text-xs">
            {problem}
          </p>
        )}
      </td>
      <td className="py-1 pe-2">
        <NativeSelect
          aria-label={t('variables.typeOf', { name: variable.name })}
          value={variable.type}
          onChange={(event) =>
            commit(() => course.setVariableType(variable.id, event.target.value as VariableType))
          }
        >
          {TYPES.map(([type, label]) => (
            <option key={type} value={type}>
              {t(label)}
            </option>
          ))}
        </NativeSelect>
      </td>
      <td className="py-1 pe-2">
        <StartValue
          variable={variable}
          onChange={(value) => commit(() => course.setVariableDefault(variable.id, value))}
        />
      </td>
      <td className="py-1">
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={t('variables.delete', { name: variable.name })}
          title={t('variables.deleteHint')}
          onClick={() => commit(() => course.removeVariable(variable.id))}
        >
          <Trash2Icon aria-hidden="true" />
        </Button>
      </td>
    </tr>
  );
}

function StartValue({
  variable,
  onChange,
}: {
  variable: Variable;
  onChange(value: VariableValue): void;
}) {
  const label = t('variables.startValueOf', { name: variable.name });
  if (variable.type === 'boolean') {
    return (
      <NativeSelect
        aria-label={label}
        value={String(variable.defaultValue)}
        onChange={(event) => onChange(event.target.value === 'true')}
      >
        <option value="false">{t('triggers.false')}</option>
        <option value="true">{t('triggers.true')}</option>
      </NativeSelect>
    );
  }
  return (
    <input
      key={String(variable.defaultValue)}
      aria-label={label}
      dir="auto"
      inputMode={variable.type === 'number' ? 'numeric' : 'text'}
      defaultValue={String(variable.defaultValue)}
      onBlur={(event) => {
        const text = event.target.value;
        const value = variable.type === 'number' ? Number(text.replace(',', '.')) || 0 : text;
        if (value !== variable.defaultValue) onChange(value);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
      }}
      className="h-8 w-full rounded-md border border-input bg-background px-2 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
    />
  );
}
