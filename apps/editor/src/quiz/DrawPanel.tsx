import { bankQuestions, drawSize, type QuestionDraw, type Slide } from '@haoua/course-format';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import { Button } from '../components/ui/button';
import { CheckboxField, FieldGroup, NumberField } from '../components/ui/fields';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { SelectField } from './quiz-fields';

/**
 * A draw slide (Phase 5, ADR 0041): from which banks it draws, how many from each (or all),
 * and whether the questions it draws are shuffled. Learners get the drawn questions in its
 * place, a new draw for each attempt.
 */
export function DrawPanel({ slide, draw }: { slide: Slide; draw: QuestionDraw }) {
  const { course, current, commit, language } = useEditor();
  const banks = current.banks ?? [];
  const name = (bankId: string) => {
    const bank = banks.find((candidate) => candidate.id === bankId);
    return bank ? bank.title[language] || bank.title.en || bank.title.ar : t('draw.missingBank');
  };
  const set = (next: Partial<QuestionDraw>) =>
    commit(() => course.setDraw(slide.id, { ...draw, ...next }));
  const setPart = (index: number, part: Partial<QuestionDraw['from'][number]>) =>
    set({ from: draw.from.map((old, i) => (i === index ? { ...old, ...part } : old)) });
  const unused = banks.filter((bank) => !draw.from.some((part) => part.bankId === bank.id));
  return (
    <div data-draw-panel="">
      <FieldGroup title={t('draw.title')}>
        <p className="text-sm">
          {t(drawSize(current, draw) === 1 ? 'draw.summary.one' : 'draw.summary.other', {
            count: drawSize(current, draw),
          })}
        </p>
        {banks.length === 0 && <p className="text-muted-foreground text-xs">{t('draw.noBanks')}</p>}
        {draw.from.map((part, index) => {
          const has = bankQuestions(current, part.bankId).length;
          return (
            <div key={part.bankId} className="grid gap-2 rounded-md border p-2">
              <SelectField
                label={t('draw.bank')}
                value={part.bankId}
                onChange={(bankId) => setPart(index, { bankId })}
                options={[
                  [part.bankId, name(part.bankId)],
                  ...unused.map((bank): [string, string] => [bank.id, name(bank.id)]),
                ]}
              />
              <CheckboxField
                label={t('draw.all', { count: has })}
                checked={part.count === null}
                onChange={(all) => setPart(index, { count: all ? null : Math.min(has, 5) || 1 })}
              />
              {part.count !== null && (
                <NumberField
                  label={t('draw.count', { count: has })}
                  min={1}
                  max={Math.max(1, has)}
                  value={part.count}
                  onCommit={(count) => setPart(index, { count: count ?? 1 })}
                />
              )}
              <Button
                size="sm"
                variant="ghost"
                className="justify-self-start"
                onClick={() => set({ from: draw.from.filter((_, i) => i !== index) })}
              >
                <Trash2Icon aria-hidden="true" />
                {t('draw.removeBank')}
              </Button>
            </div>
          );
        })}
        {unused[0] && (
          <Button
            size="sm"
            variant="outline"
            className="justify-self-start"
            onClick={() =>
              set({
                from: [
                  ...draw.from,
                  {
                    bankId: unused[0]?.id ?? '',
                    count: Math.min(5, bankQuestions(current, unused[0]?.id ?? '').length) || 1,
                  },
                ],
              })
            }
          >
            <PlusIcon aria-hidden="true" />
            {t('draw.addBank')}
          </Button>
        )}
        <CheckboxField
          label={t('draw.shuffle')}
          checked={draw.shuffle}
          onChange={(shuffle) => set({ shuffle })}
        />
        <p className="text-muted-foreground text-xs">{t('draw.help')}</p>
      </FieldGroup>
    </div>
  );
}
