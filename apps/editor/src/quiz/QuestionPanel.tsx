import { LANGUAGES, type Question, rightChoiceIds, type Slide } from '@haoua/course-format';
import { reportingIdProblem } from '@haoua/schema';
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '../components/ui/button';
import { CheckboxField, FieldGroup, NumberField, TextField } from '../components/ui/fields';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { LANGUAGE_NAMES } from '../translation/gaps';
import { problemText, SelectField } from './quiz-fields';

/** Storyline allows up to ten; more would not fit the slide. */
const MAX_CHOICES = 10;

/** The letter a choice shows in the panel, by its place in the list: A, B, C, … */
function letter(index: number): string {
  return String.fromCharCode(65 + index);
}

/**
 * The question of a question slide, as a form (Storyline's Form View): which text box asks it,
 * the answer choices in both languages and which one is right, the options, the feedback
 * layers, and the reporting IDs the LMS sees.
 */
export function QuestionPanel({ slide, question }: { slide: Slide; question: Question }) {
  const { course, commit } = useEditor();
  const trueFalse = question.type === 'trueFalse';
  const several = question.type === 'multipleResponse';
  const textBoxes = slide.base.objects.filter((object) => object.type === 'text');
  const update = (patch: Parameters<typeof course.updateQuestion>[1]) =>
    commit(() => course.updateQuestion(slide.id, patch));
  const shuffleHelp = useId();
  const marksHelp = useId();

  return (
    <div data-question-panel="">
      <FieldGroup
        title={t(
          trueFalse
            ? 'quiz.trueFalseQuestion'
            : several
              ? 'quiz.multipleResponseQuestion'
              : 'quiz.multipleChoiceQuestion',
        )}
      >
        <SelectField
          label={t('quiz.promptBox')}
          value={course.promptObjectId(slide.id) ?? ''}
          onChange={(value) => update({ promptObjectId: value || null })}
          options={[
            ['', t('quiz.noPromptBox')],
            ...textBoxes.map((object): [string, string] => [object.id, object.name]),
          ]}
        />
        <p className="text-muted-foreground text-xs">{t('quiz.promptHelp')}</p>
        {!trueFalse && (
          <>
            <SelectField
              label={t('quiz.answers')}
              value={question.type}
              onChange={(value) =>
                commit(() =>
                  course.setQuestionType(slide.id, value as 'multipleChoice' | 'multipleResponse'),
                )
              }
              options={[
                ['multipleChoice', t('quiz.oneRight')],
                ['multipleResponse', t('quiz.severalRight')],
              ]}
            />
            {several && <p className="text-muted-foreground text-xs">{t('quiz.severalHelp')}</p>}
          </>
        )}
      </FieldGroup>

      <FieldGroup title={t('quiz.choices')}>
        {question.choices.map((choice, index) => (
          <ChoiceRow
            key={choice.id}
            slideId={slide.id}
            question={question}
            index={index}
            fixed={trueFalse}
          />
        ))}
        {!trueFalse && (
          <Button
            size="sm"
            variant="outline"
            className="justify-self-start"
            disabled={question.choices.length >= MAX_CHOICES}
            onClick={() => commit(() => course.addChoice(slide.id, {}))}
          >
            <PlusIcon aria-hidden="true" />
            {t('quiz.addChoice')}
          </Button>
        )}
        {rightChoiceIds(question).length === 0 && (
          <p role="status" className="text-sm text-warning">
            {t(several ? 'quiz.pickRightAnswers' : 'quiz.pickRightAnswer')}
          </p>
        )}
      </FieldGroup>

      <FieldGroup title={t('quiz.options')}>
        {!trueFalse && (
          <>
            <CheckboxField
              label={t('quiz.shuffle')}
              checked={question.shuffle}
              describedBy={shuffleHelp}
              onChange={(shuffle) => update({ shuffle })}
            />
            <p id={shuffleHelp} className="text-muted-foreground text-xs">
              {t('quiz.shuffleHelp')}
            </p>
          </>
        )}
        <CheckboxField
          label={t('quiz.showResultOnChoices')}
          checked={question.showResultOnChoices}
          describedBy={marksHelp}
          onChange={(showResultOnChoices) => update({ showResultOnChoices })}
        />
        <p id={marksHelp} className="text-muted-foreground text-xs">
          {t('quiz.showResultOnChoicesHelp')}
        </p>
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
        <p className="text-muted-foreground text-xs">{t('quiz.feedbackHelp')}</p>
      </FieldGroup>

      <ReportingIds slideId={slide.id} question={question} />
    </div>
  );
}

function ChoiceRow({
  slideId,
  question,
  index,
  fixed,
}: {
  slideId: string;
  question: Question;
  index: number;
  fixed: boolean;
}) {
  const { course, commit } = useEditor();
  const choice = question.choices[index];
  if (!choice) return null;
  const name = t('quiz.choiceName', { letter: letter(index) });
  const right = rightChoiceIds(question);
  const several = question.type === 'multipleResponse';
  const last = question.choices.length - 1;
  return (
    <fieldset
      aria-label={name}
      className="grid min-w-0 gap-1.5 rounded-md border p-2"
      data-choice={choice.reportingId}
    >
      <div className="flex min-h-8 items-center gap-2">
        <span className="whitespace-nowrap font-medium text-sm">{name}</span>
        {!fixed && (
          <span className="ms-auto flex">
            <Button
              size="icon-sm"
              variant="ghost"
              disabled={index === 0}
              aria-label={t('quiz.moveChoiceUp', { name })}
              title={t('quiz.moveChoiceUp', { name })}
              onClick={() => commit(() => course.moveChoice(slideId, choice.id, index - 1))}
            >
              <ArrowUpIcon aria-hidden="true" />
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              disabled={index === last}
              aria-label={t('quiz.moveChoiceDown', { name })}
              title={t('quiz.moveChoiceDown', { name })}
              onClick={() => commit(() => course.moveChoice(slideId, choice.id, index + 1))}
            >
              <ArrowDownIcon aria-hidden="true" />
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              disabled={question.choices.length <= 2}
              aria-label={t('quiz.removeChoice', { name })}
              title={t('quiz.removeChoice', { name })}
              onClick={() => commit(() => course.removeChoice(slideId, choice.id))}
            >
              <Trash2Icon aria-hidden="true" />
            </Button>
          </span>
        )}
      </div>
      <label className="flex items-center gap-1.5 whitespace-nowrap text-sm">
        <input
          type={several ? 'checkbox' : 'radio'}
          name={several ? undefined : `right-answer-${slideId}`}
          className="size-4 accent-primary"
          checked={right.includes(choice.id)}
          onChange={(event) =>
            commit(() =>
              course.updateQuestion(
                slideId,
                several
                  ? {
                      // In the choices' order, so reports always list them the same way.
                      correctChoiceIds: question.choices
                        .map((c) => c.id)
                        .filter((id) =>
                          id === choice.id ? event.target.checked : right.includes(id),
                        ),
                    }
                  : { correctChoiceId: choice.id },
              ),
            )
          }
        />
        {t('quiz.rightAnswer')}
      </label>
      {LANGUAGES.map((language) => (
        <TextField
          key={language}
          label={t('quiz.choiceText', { language: t(LANGUAGE_NAMES[language]) })}
          value={choice.text[language]}
          lang={language}
          dir={language === 'ar' ? 'rtl' : 'ltr'}
          // Choices are often whole sentences; one line would hide most of them.
          multiline
          onCommit={(text) =>
            commit(() =>
              // One line in the choice list: line breaks typed here become spaces.
              course.setChoiceText(slideId, choice.id, language, text.replace(/\s*\n\s*/g, ' ')),
            )
          }
        />
      ))}
    </fieldset>
  );
}

/** Under Advanced, as in Storyline: most authors never change them. */
function ReportingIds({ slideId, question }: { slideId: string; question: Question }) {
  const { course } = useEditor();
  const fixed = question.type === 'trueFalse';
  return (
    <details className="border-t px-3 py-3">
      <summary className="cursor-pointer font-medium text-muted-foreground text-xs uppercase tracking-wide">
        {t('quiz.reportingIds')}
      </summary>
      <div className="mt-2 grid gap-2">
        <p className="text-muted-foreground text-xs">{t('quiz.reportingIdsHelp')}</p>
        <ReportingIdField
          label={t('quiz.questionId')}
          value={question.reportingId}
          taken={course.questionReportingIds(slideId)}
          onCommit={(id) => course.setQuestionReportingId(slideId, id)}
        />
        {question.choices.map((choice, index) => (
          <ReportingIdField
            key={choice.id}
            label={t('quiz.choiceId', { letter: letter(index) })}
            value={choice.reportingId}
            disabled={fixed}
            taken={question.choices.filter((c) => c.id !== choice.id).map((c) => c.reportingId)}
            onCommit={(id) => course.setChoiceReportingId(slideId, choice.id, id)}
          />
        ))}
      </div>
    </details>
  );
}

function ReportingIdField(props: {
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
