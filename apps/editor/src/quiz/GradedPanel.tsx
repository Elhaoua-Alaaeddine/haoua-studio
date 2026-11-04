import {
  BUILT_IN_VARIABLES,
  type Condition,
  type Question,
  type Slide,
} from '@haoua/course-format';
import { Button } from '../components/ui/button';
import { FieldGroup, NumberField } from '../components/ui/fields';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { describeCondition, namesFor } from '../triggers/describe';
import { ConditionsEditor } from '../triggers/TriggerEditor';
import { ReportingIdField, SelectField } from './quiz-fields';

/**
 * A graded slide (stage V, ADR 0026): a slide of any design, such as checkboxes or buttons,
 * scored as a question. Its right answer is a set of conditions on its objects' states and the
 * course's variables; Next (or Submit) grades it, and the LMS gets it as an interaction whose
 * choices are the conditions.
 */
export function GradedPanel({ slide, question }: { slide: Slide; question: Question }) {
  const { course, current, commit, language } = useEditor();
  const right = question.correctWhen ?? { conditions: [], match: 'all' as const };
  const textBoxes = slide.base.objects.filter((object) => object.type === 'text');
  const update = (patch: Parameters<typeof course.updateQuestion>[1]) =>
    commit(() => course.updateQuestion(slide.id, patch));
  const names = namesFor(current, slide, slide.base.id, language);
  // A new condition tests the slide's first object, as a checkbox would be: is it selected?
  const first = slide.base.objects.find((object) => !object.decorative);
  const newCondition = (): Condition =>
    first
      ? { kind: 'state', objectId: first.id, is: true, state: 'selected' }
      : { variableId: BUILT_IN_VARIABLES.score, operator: 'greaterOrEqual', value: 80 };

  return (
    <div data-question-panel="" data-graded="">
      <FieldGroup title={t('graded.title')}>
        <p className="text-muted-foreground text-xs">{t('graded.help')}</p>
        <SelectField
          label={t('quiz.promptBox')}
          value={course.promptObjectId(slide.id) ?? ''}
          onChange={(value) => update({ promptObjectId: value || null })}
          options={[
            ['', t('quiz.noPromptBox')],
            ...textBoxes.map((object): [string, string] => [object.id, object.name]),
          ]}
        />
        <p className="text-muted-foreground text-xs">{t('graded.promptHelp')}</p>
      </FieldGroup>

      <FieldGroup title={t('graded.rightAnswer')}>
        <ConditionsEditor
          course={current}
          slide={slide}
          legend={t('graded.rightWhen')}
          conditions={right.conditions}
          match={right.match}
          onChange={(patch) => update({ correctWhen: { ...right, ...patch } })}
          newCondition={newCondition}
        />
        {right.conditions.length === 0 && (
          <p role="status" className="text-sm text-warning">
            {t('graded.addCondition')}
          </p>
        )}
        <p className="text-muted-foreground text-xs">{t('graded.statesHelp')}</p>
      </FieldGroup>

      <FieldGroup title={t('quiz.options')}>
        <NumberField
          label={t('quiz.points')}
          value={question.points}
          min={0}
          max={100}
          onCommit={(points) => update({ points: points ?? 1 })}
        />
      </FieldGroup>

      <FieldGroup title={t('quiz.feedback')}>
        {(['correctLayerId', 'incorrectLayerId'] as const).map((which) => (
          <SelectField
            key={which}
            label={t(which === 'correctLayerId' ? 'quiz.whenRight' : 'quiz.whenWrong')}
            value={question.feedback[which] ?? ''}
            onChange={(value) =>
              update({ feedback: { ...question.feedback, [which]: value || null } })
            }
            options={[
              ['', t('quiz.noLayer')],
              ...slide.layers.map((layer): [string, string] => [layer.id, layer.name]),
            ]}
          />
        ))}
      </FieldGroup>

      <details className="border-t px-3 py-3">
        <summary className="cursor-pointer font-medium text-muted-foreground text-xs uppercase tracking-wide">
          {t('quiz.reportingIds')}
        </summary>
        <div className="mt-2 grid gap-2">
          <p className="text-muted-foreground text-xs">{t('graded.reportingHelp')}</p>
          <ReportingIdField
            label={t('quiz.questionId')}
            value={question.reportingId}
            taken={course.questionReportingIds(slide.id)}
            onCommit={(id) => course.setQuestionReportingId(slide.id, id)}
          />
          <ul className="grid gap-1 text-xs" data-condition-ids="">
            {right.conditions.map((condition, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: conditions have no IDs
              <li key={index}>
                <code dir="ltr">{`${question.reportingId}_${index + 1}`}</code>{' '}
                {describeCondition(condition, names)}
              </li>
            ))}
          </ul>
        </div>
      </details>

      <div className="grid gap-1 border-t px-3 py-3">
        <Button
          size="sm"
          variant="outline"
          className="justify-self-start"
          onClick={() => commit(() => course.stopGrading(slide.id))}
        >
          {t('graded.stop')}
        </Button>
        <p className="text-muted-foreground text-xs">{t('graded.stopHelp')}</p>
      </div>
    </div>
  );
}
